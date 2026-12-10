import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/ai/gemini";
import { getQrLimit, isPaidPlan } from "@/lib/billing/constants";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { buildSopConfigJson } from "@/lib/industry-templates";
import { normalizeInspectionSchedule } from "@/lib/inspection-schedule";
import {
  normalizeQrDotStyle,
  normalizeQrLabelTheme,
  normalizeQrThemeColor,
} from "@/lib/qr-label-themes";
import { generateShortCode } from "@/lib/qr-utils";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { QrCodeInsert, QrCodeRow, SopStepInsert } from "@/types/qr";
import type { CommitAgentDraftPayload } from "@/types/qr-agent";

const BATCH_CHUNK_SIZE = 20;
const MAX_COMMIT_BATCH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeCommitDrafts(raw: unknown): CommitAgentDraftPayload[] {
  if (!Array.isArray(raw)) return [];
  const results: CommitAgentDraftPayload[] = [];

  for (const item of raw.slice(0, MAX_COMMIT_BATCH)) {
    if (!isRecord(item)) continue;
    const title =
      typeof item.title === "string" ? item.title.trim().slice(0, 180) : "";
    if (!title) continue;

    const steps = Array.isArray(item.steps)
      ? item.steps
          .filter(isRecord)
          .slice(0, 20)
          .map((s, idx) => ({
            stepNumber: idx + 1,
            title:
              typeof s.title === "string" && s.title.trim()
                ? s.title.trim().slice(0, 180)
                : `Step ${idx + 1}`,
            instruction:
              typeof s.instruction === "string"
                ? s.instruction.trim().slice(0, 1000)
                : "",
            isCritical: Boolean(s.isCritical),
            translationsJson: isRecord(s.translationsJson)
              ? (s.translationsJson as CommitAgentDraftPayload["steps"][number]["translationsJson"])
              : {},
          }))
      : [];

    const checklist = Array.isArray(item.checklist)
      ? item.checklist
          .filter(isRecord)
          .slice(0, 20)
          .map((c) => ({
            label:
              typeof c.label === "string" ? c.label.trim().slice(0, 180) : "",
            required: Boolean(c.required),
          }))
          .filter((c) => c.label.length > 0)
      : [];

    results.push({
      draftId: typeof item.draftId === "string" ? item.draftId : "",
      title,
      description:
        typeof item.description === "string"
          ? item.description.trim().slice(0, 800)
          : "",
      category:
        typeof item.category === "string" && item.category.trim()
          ? item.category.trim().slice(0, 60)
          : "sop",
      folder:
        typeof item.folder === "string"
          ? item.folder.trim().slice(0, 80)
          : "",
      inspectionSchedule: normalizeInspectionSchedule(item.inspectionSchedule),
      managerWhatsapp:
        typeof item.managerWhatsapp === "string"
          ? item.managerWhatsapp.trim().slice(0, 32)
          : "",
      labelTheme: normalizeQrLabelTheme(item.labelTheme),
      themeColor: normalizeQrThemeColor(item.themeColor),
      dotStyle: normalizeQrDotStyle(item.dotStyle),
      steps,
      checklist,
    });
  }

  return results;
}

export async function POST(request: Request) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to publish approved QR codes." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const drafts = sanitizeCommitDrafts(body.drafts);
  if (drafts.length === 0) {
    return NextResponse.json(
      { error: "No valid approved QR drafts provided to publish." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const [planStatus, { count: existingCount, error: countError }] =
    await Promise.all([
      getUserPlanStatus(supabase, user.id),
      supabase
        .from("qr_codes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id),
    ]);

  if (countError) {
    return NextResponse.json(
      { error: countError.message },
      { status: 500 },
    );
  }

  const plan = planStatus.effectivePlan;
  const qrLimit = getQrLimit(plan);
  const currentTotal = existingCount ?? 0;

  if (qrLimit !== null && currentTotal + drafts.length > qrLimit) {
    const remainingSlots = Math.max(0, qrLimit - currentTotal);
    return NextResponse.json(
      {
        error: `Free plan allows up to ${qrLimit} QR codes (${remainingSlots} slot${remainingSlots === 1 ? "" : "s"} remaining). Approve at most ${remainingSlots} QR${remainingSlots === 1 ? "" : "s"} or upgrade to Pro for unlimited QR codes.`,
        code: "QR_LIMIT_REACHED",
        upgradeRequired: true,
        remainingSlots,
      },
      { status: 402 },
    );
  }

  const showWatermark = !isPaidPlan(plan);
  const usedCodes = new Set<string>();
  const createdQrs: QrCodeRow[] = [];

  for (let start = 0; start < drafts.length; start += BATCH_CHUNK_SIZE) {
    const chunk = drafts.slice(start, start + BATCH_CHUNK_SIZE);
    const draftByShortCode = new Map<string, CommitAgentDraftPayload>();
    const qrPayloads: QrCodeInsert[] = [];

    for (const draft of chunk) {
      let shortCode = generateShortCode(8);
      while (usedCodes.has(shortCode)) {
        shortCode = generateShortCode(8);
      }
      usedCodes.add(shortCode);
      draftByShortCode.set(shortCode, draft);

      const configJson = buildSopConfigJson({
        summary: draft.description || undefined,
        checklist: draft.checklist,
        managerWhatsapp: draft.managerWhatsapp || undefined,
        folder: draft.folder || undefined,
        inspectionSchedule: draft.inspectionSchedule,
        labelTheme: draft.labelTheme,
        themeColor: draft.themeColor,
        dotStyle: draft.dotStyle,
      });

      qrPayloads.push({
        short_code: shortCode,
        user_id: user.id,
        title: draft.title,
        description:
          draft.description ||
          (draft.steps.length > 0
            ? `${draft.steps.length} SOP ${draft.steps.length === 1 ? "step" : "steps"}`
            : null),
        category: draft.category,
        type: draft.steps.length > 0 ? "sop" : "standard",
        config_json: configJson,
        show_watermark: showWatermark,
      });
    }

    const { data: insertedRows, error: insertError } = await supabase
      .from("qr_codes")
      .insert(qrPayloads)
      .select();

    if (insertError || !insertedRows) {
      return NextResponse.json(
        {
          error: insertError?.message ?? "Failed to insert QR batch.",
          partialCreatedCount: createdQrs.length,
          created: createdQrs,
        },
        { status: 500 },
      );
    }

    const stepPayloads: SopStepInsert[] = [];
    for (const qr of insertedRows) {
      const src = draftByShortCode.get(qr.short_code);
      if (!src || src.steps.length === 0) continue;
      src.steps.forEach((step, idx) => {
        stepPayloads.push({
          qr_code_id: qr.id,
          step_order: idx + 1,
          title: step.title,
          instruction: step.instruction,
          is_critical: step.isCritical,
          translations_json:
            Object.keys(step.translationsJson).length > 0
              ? (step.translationsJson as unknown as Json)
              : ({} as Json),
        });
      });
    }

    if (stepPayloads.length > 0) {
      const { error: stepsError } = await supabase
        .from("sop_steps")
        .insert(stepPayloads);
      if (stepsError) {
        return NextResponse.json(
          {
            error: `QRs saved, but SOP steps insert failed: ${stepsError.message}`,
            partialCreatedCount: createdQrs.length + insertedRows.length,
            created: [...createdQrs, ...insertedRows],
          },
          { status: 500 },
        );
      }
    }

    createdQrs.push(...insertedRows);
  }

  return NextResponse.json(
    {
      created: createdQrs,
      count: createdQrs.length,
    },
    { status: 201 },
  );
}
