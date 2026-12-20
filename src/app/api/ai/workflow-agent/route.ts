import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  enforceAiRequestGuard,
  parseLanguagesField,
  persistAiQrRecord,
  requireAuthenticatedUser,
} from "@/lib/ai/gemini";
import {
  runWorkflowAgent,
  type WorkflowAttachment,
} from "@/lib/ai/workflow-agent";
import {
  loadWorkspaceMemory,
  upsertWorkspaceMemory,
} from "@/lib/ai/workspace-memory";
import { isPaidPlan } from "@/lib/billing/constants";
import { incrementUserAiSopsUsed } from "@/lib/billing/plans";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ["image/", "application/pdf", "text/"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedSupabase = SupabaseClient<any>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
}

interface ParsedRequestInput {
  prompt: string;
  requestedLanguages?: string[];
  attachment?: WorkflowAttachment | null;
  createProducts: boolean;
}

async function parseRequestInput(
  request: Request,
): Promise<{ ok: true; data: ParsedRequestInput } | { ok: false; error: string; status: number }> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return { ok: false, error: "Invalid multipart/form-data body.", status: 400 };
    }

    const rawPrompt = formData.get("prompt");
    const prompt = typeof rawPrompt === "string" ? rawPrompt.trim() : "";
    const langEntries = formData.getAll("languages");
    const requestedLanguages =
      langEntries.length > 0 ? parseLanguagesField(langEntries) : undefined;
    const createProductsRaw = formData.get("create_products");
    const createProducts =
      typeof createProductsRaw === "string"
        ? createProductsRaw.toLowerCase() !== "false"
        : true;

    const fileEntry = formData.get("file") ?? formData.get("attachment");
    let attachment: WorkflowAttachment | null = null;
    if (fileEntry instanceof File && fileEntry.size > 0) {
      if (fileEntry.size > MAX_ATTACHMENT_BYTES) {
        return {
          ok: false,
          error: "Attachment exceeds 15 MB limit.",
          status: 400,
        };
      }
      const mimeType = fileEntry.type || "application/octet-stream";
      if (!isAllowedMime(mimeType)) {
        return {
          ok: false,
          error: "Unsupported attachment type. Upload an image, PDF, or text file.",
          status: 400,
        };
      }
      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      attachment = {
        mimeType,
        dataBase64: buffer.toString("base64"),
        fileName: fileEntry.name,
      };
    }

    if (!prompt && !attachment) {
      return {
        ok: false,
        error: "Provide a workflow prompt or an attached image/PDF/checklist.",
        status: 400,
      };
    }

    return {
      ok: true,
      data: {
        prompt: prompt || "Digitize the attached document into an operational QR workflow.",
        requestedLanguages,
        attachment,
        createProducts,
      },
    };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, error: "Invalid JSON request body.", status: 400 };
  }

  if (!isRecord(body)) {
    return { ok: false, error: "Request body must be a JSON object.", status: 400 };
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const requestedLanguages = Array.isArray(body.languages)
    ? body.languages
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .map((l) => l.trim())
    : undefined;
  const createProducts = body.create_products !== false;

  let attachment: WorkflowAttachment | null = null;
  if (isRecord(body.attachment)) {
    const mimeType =
      typeof body.attachment.mimeType === "string"
        ? body.attachment.mimeType.trim()
        : "";
    const dataBase64 =
      typeof body.attachment.dataBase64 === "string"
        ? body.attachment.dataBase64.trim()
        : "";
    if (mimeType && dataBase64) {
      if (!isAllowedMime(mimeType)) {
        return {
          ok: false,
          error: "Unsupported attachment MIME type.",
          status: 400,
        };
      }
      attachment = {
        mimeType,
        dataBase64,
        fileName:
          typeof body.attachment.fileName === "string"
            ? body.attachment.fileName
            : undefined,
      };
    }
  }

  if (!prompt && !attachment) {
    return {
      ok: false,
      error: "Provide a workflow prompt or an attachment.",
      status: 400,
    };
  }

  return {
    ok: true,
    data: {
      prompt: prompt || "Digitize the attached document into an operational QR workflow.",
      requestedLanguages,
      attachment,
      createProducts,
    },
  };
}

export async function POST(request: Request) {
  const parsedInput = await parseRequestInput(request);
  if (!parsedInput.ok) {
    return NextResponse.json(
      { error: parsedInput.error },
      { status: parsedInput.status },
    );
  }

  const user = await requireAuthenticatedUser();
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;
  let showWatermark = true;

  if (user) {
    const guard = await enforceAiRequestGuard(user.id);
    if (!guard.allowed) {
      return NextResponse.json(
        {
          error: guard.error,
          code: guard.code,
          upgradeRequired: guard.upgradeRequired,
        },
        {
          status: guard.status,
          headers: guard.retryAfterSec
            ? { "Retry-After": String(guard.retryAfterSec) }
            : undefined,
        },
      );
    }
    supabase = guard.supabase;
    showWatermark = !isPaidPlan(guard.planStatus.effectivePlan);
  }

  const memoryContext = await loadWorkspaceMemory(
    supabase,
    user?.id ?? null,
  );

  let agentResult;
  try {
    agentResult = await runWorkflowAgent({
      prompt: parsedInput.data.prompt,
      attachment: parsedInput.data.attachment,
      requestedLanguages: parsedInput.data.requestedLanguages,
      memoryContext,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI workflow agent failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const persisted = await persistAiQrRecord({
    type: agentResult.payload.qr_type,
    category: agentResult.payload.category,
    title: agentResult.payload.title,
    description: agentResult.payload.description || null,
    configJson: agentResult.configJson,
    steps: agentResult.steps,
    showWatermark,
  });

  // Update workspace_ops_memory asynchronously/best-effort for authenticated users
  if (user && supabase) {
    await upsertWorkspaceMemory(
      supabase,
      user.id,
      agentResult.memory_patch,
      memoryContext.memory,
    );
  }

  // Insert extracted ipqc_products when requested, authenticated, and DB is live
  const createdProducts: Record<string, unknown>[] = [];
  let finalConfigJson: Json = agentResult.configJson;

  if (
    parsedInput.data.createProducts &&
    user &&
    supabase &&
    !persisted.isLocalFallback &&
    agentResult.extracted_products.length > 0
  ) {
    try {
      const client = supabase as unknown as UntypedSupabase;
      const rowsToInsert = agentResult.extracted_products.map((p) => ({
        user_id: user.id,
        name: p.product_name,
        part_no: p.part_no || null,
        specs_json: {
          ...(p.material_grade ? { material_grade: p.material_grade } : {}),
          ...(p.colour_masterbatch
            ? { colour_masterbatch: p.colour_masterbatch }
            : {}),
          ...(p.std_weight_g ? { std_weight_g: p.std_weight_g } : {}),
          ...(p.weight_tolerance ? { weight_tolerance: p.weight_tolerance } : {}),
          ...(p.cavity_nos ? { cavity_nos: p.cavity_nos } : {}),
          ...(p.drawing_revision ? { drawing_revision: p.drawing_revision } : {}),
        },
        dimensions_json: p.dimensions ?? [],
        fitment_json: p.fitments ?? [],
        master_sample_ref:
          agentResult.payload.photo_proof?.master_sample_ref ?? null,
      }));

      const { data: insertedProducts, error: prodErr } = await client
        .from("ipqc_products")
        .insert(rowsToInsert)
        .select("*");

      if (!prodErr && Array.isArray(insertedProducts) && insertedProducts.length > 0) {
        for (const row of insertedProducts) {
          if (isRecord(row)) createdProducts.push(row);
        }

        const firstId =
          isRecord(insertedProducts[0]) && typeof insertedProducts[0].id === "string"
            ? insertedProducts[0].id
            : null;

        if (firstId && isRecord(finalConfigJson)) {
          const updatedConfig: Record<string, Json> = {
            ...(finalConfigJson as Record<string, Json>),
            ipqc: {
              machine_mode: true,
              active_product_id: firstId,
            },
          };
          const { error: updateErr } = await supabase
            .from("qr_codes")
            .update({ config_json: updatedConfig })
            .eq("id", persisted.id)
            .eq("user_id", user.id);

          if (!updateErr) {
            finalConfigJson = updatedConfig;
          }
        }
      }
    } catch {
      // Graceful fallback if ipqc_products migration isn't applied yet
    }
  }

  if (user && supabase) {
    await incrementUserAiSopsUsed(supabase, user.id);
  }

  return NextResponse.json({
    qr: {
      id: persisted.id,
      short_code: persisted.short_code,
      title: agentResult.payload.title,
      description: agentResult.payload.description,
      category: agentResult.payload.category,
      type: agentResult.payload.qr_type,
      config_json: finalConfigJson,
      show_watermark: persisted.show_watermark,
      isLocalFallback: persisted.isLocalFallback,
      ...(persisted.notice ? { notice: persisted.notice } : {}),
    },
    blocks_used: agentResult.blocks_used,
    agent_trace: agentResult.agent_trace,
    created_products: createdProducts,
    ...(agentResult.warnings.length > 0
      ? { warnings: agentResult.warnings }
      : {}),
  });
}
