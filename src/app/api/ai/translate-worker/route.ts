import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { GEMINI_MODEL, getGeminiClient, parseGeminiJson } from "@/lib/ai/gemini";
import { checkAgentChatRateLimit } from "@/lib/billing/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  getVerifiedStaffGrant,
  WORKER_SESSION_COOKIE_NAME,
} from "@/lib/worker-session";

type TargetRegionalLang = "hi" | "te" | "mr" | "ta";

const LANGUAGE_NAMES: Record<TargetRegionalLang, string> = {
  hi: "Hindi (simple, natural shop-floor Hindi in Devanagari script)",
  te: "Telugu (simple, natural shop-floor Telugu in Telugu script)",
  mr: "Marathi (simple, natural shop-floor Marathi in Devanagari script)",
  ta: "Tamil (simple, natural shop-floor Tamil in Tamil script)",
};

const MAX_ITEMS = 40;
const MAX_TEXT_LENGTH = 600;
const MAX_TOTAL_CHARS = 12000;
const MAX_BODY_BYTES = 32768;

function getClientIp(hdrs: Headers): string {
  const vercelIp = hdrs.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;
  const cfIp = hdrs.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}

const TRANSLATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["title", "items"],
};

function isTargetRegionalLang(value: unknown): value is TargetRegionalLang {
  return value === "hi" || value === "te" || value === "mr" || value === "ta";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const TRANSLATION_TIMEOUT_MS = 5500;
const FALLBACK_TRANSLATION_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
] as const;

async function generateWithTimeout(
  ai: ReturnType<typeof getGeminiClient>,
  model: string,
  prompt: string,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.models.generateContent({
        model,
        contents: [prompt],
        config: {
          responseMimeType: "application/json",
          responseSchema: TRANSLATION_SCHEMA,
        },
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Translation timed out for ${model}`)),
          TRANSLATION_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: "Translation payload exceeds maximum allowed size." },
        { status: 413 },
      );
    }
  }

  let rawBodyText: string;
  try {
    rawBodyText = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body." },
      { status: 400 },
    );
  }

  if (Buffer.byteLength(rawBodyText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Translation payload exceeds maximum allowed size." },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBodyText);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const qrCodeId =
    typeof body.qrCodeId === "string" ? body.qrCodeId.trim() : "";

  let rateLimitKey: string | null = null;
  if (hasSupabaseEnv()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      rateLimitKey = `translate:user:${user.id}`;
    } else {
      if (!qrCodeId) {
        return NextResponse.json(
          { error: "Authentication or a valid qrCodeId is required." },
          { status: 401 },
        );
      }

      const admin = createAdminClient();
      const db = admin ?? supabase;
      const { data: qrRow, error: qrError } = await db
        .from("qr_codes")
        .select("id, user_id")
        .eq("id", qrCodeId)
        .maybeSingle();

      if (qrError || !qrRow) {
        return NextResponse.json(
          { error: "QR code not found." },
          { status: 404 },
        );
      }

      if (qrRow.user_id) {
        let requirePin = false;
        let pinVersion = 1;

        if (admin) {
          const { data: ws } = await admin
            .from("workspace_settings")
            .select("require_staff_pin, pin_version")
            .eq("owner_id", qrRow.user_id)
            .maybeSingle();
          requirePin = ws?.require_staff_pin ?? false;
          pinVersion = ws?.pin_version ?? 1;
        } else {
          const { data: reqRows } = await db.rpc("get_qr_pin_requirement", {
            p_owner_id: qrRow.user_id,
          });
          const first = Array.isArray(reqRows) ? reqRows[0] : null;
          requirePin = first?.require_staff_pin ?? false;
          pinVersion = first?.pin_version ?? 1;
        }

        if (requirePin) {
          const cookieStore = await cookies();
          const rawCookie = cookieStore.get(WORKER_SESSION_COOKIE_NAME)?.value;
          const grant = getVerifiedStaffGrant(
            rawCookie,
            qrRow.user_id,
            pinVersion,
          );
          if (!grant) {
            return NextResponse.json(
              { error: "Staff PIN verification required.", pinRequired: true },
              { status: 401 },
            );
          }

          if (admin) {
            const { data: activeStaff } = await admin
              .from("staff_pins")
              .select("is_active")
              .eq("id", grant.staffId)
              .eq("owner_id", qrRow.user_id)
              .maybeSingle();

            if (!activeStaff || !activeStaff.is_active) {
              return NextResponse.json(
                { error: "Staff PIN access has been revoked.", pinRequired: true },
                { status: 401 },
              );
            }
          }
        }
      }

      const hdrs = await headers();
      rateLimitKey = `translate:qr:${qrCodeId}:${getClientIp(hdrs)}`;
    }
  } else {
    const hdrs = await headers();
    rateLimitKey = `translate:ip:${getClientIp(hdrs)}`;
  }

  const rateLimit = checkAgentChatRateLimit(rateLimitKey);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many translation requests. Please try again shortly.",
        retryAfterSec: rateLimit.retryAfterSec,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSec),
        },
      },
    );
  }

  const targetLang = body.targetLang;
  if (!isTargetRegionalLang(targetLang)) {
    return NextResponse.json(
      { error: "Unsupported targetLang. Expected 'hi', 'te', 'mr', or 'ta'." },
      { status: 400 },
    );
  }

  const rawTitle = typeof body.title === "string" ? body.title.trim() : "";
  const title = rawTitle.slice(0, MAX_TEXT_LENGTH);

  if (!Array.isArray(body.items)) {
    return NextResponse.json(
      { error: "Expected items to be an array of strings." },
      { status: 400 },
    );
  }

  if (body.items.length > MAX_ITEMS) {
    return NextResponse.json(
      { error: `Too many items to translate (max ${MAX_ITEMS}).` },
      { status: 400 },
    );
  }

  const items: string[] = body.items.map((item) =>
    typeof item === "string" ? item.trim().slice(0, MAX_TEXT_LENGTH) : "",
  );

  const totalChars =
    title.length + items.reduce((sum, item) => sum + item.length, 0);
  if (totalChars > MAX_TOTAL_CHARS) {
    return NextResponse.json(
      { error: `Total translation text exceeds ${MAX_TOTAL_CHARS} characters.` },
      { status: 400 },
    );
  }

  if (!title && items.every((item) => item.length === 0)) {
    return NextResponse.json({ title, items });
  }

  let ai: ReturnType<typeof getGeminiClient>;
  try {
    ai = getGeminiClient();
  } catch {
    // Graceful fallback: keep English without breaking the worker's workflow.
    return NextResponse.json({ title, items, fallback: true });
  }

  try {
    const prompt = [
      `Translate the following factory / shop-floor SOP title and items into ${LANGUAGE_NAMES[targetLang]}.`,
      "Rules:",
      "- Use clear, practical, everyday shop-floor language that frontline workers understand immediately.",
      "- Keep technical model numbers, units (mm, °C, PSI, V, A), and equipment codes intact.",
      `- Return the exact same number of strings in \`items\` (${items.length}) in the exact same order.`,
      "- If an item is empty string, keep it empty string.",
      "",
      JSON.stringify({ title, items }),
    ].join("\n");

    const candidateModels = Array.from(
      new Set([GEMINI_MODEL, ...FALLBACK_TRANSLATION_MODELS]),
    );

    let response;
    let lastError: unknown;
    for (const model of candidateModels) {
      try {
        response = await generateWithTimeout(ai, model, prompt);
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!response) {
      throw lastError ?? new Error("All translation models failed.");
    }

    const parsed = parseGeminiJson(response.text);
    const data = isRecord(parsed) ? parsed : {};

    const translatedTitle =
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim()
        : title;

    const rawTranslatedItems = Array.isArray(data.items) ? data.items : [];
    const translatedItems = items.map((original, idx) => {
      const candidate = rawTranslatedItems[idx];
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
      }
      return original;
    });

    return NextResponse.json({
      title: translatedTitle,
      items: translatedItems,
    });
  } catch {
    // Graceful fallback: silently stay in English if Gemini errors out.
    return NextResponse.json({ title, items, fallback: true });
  }
}
