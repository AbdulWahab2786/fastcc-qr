import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/ai/gemini";
import { runWorkflowPatchAgent } from "@/lib/ai/workflow-agent";
import { loadWorkspaceMemory } from "@/lib/ai/workspace-memory";
import { checkAiRateLimit } from "@/lib/billing/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { isUuid } from "@/types/qr";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const user = await requireAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to patch your QR workflow." },
      { status: 401 },
    );
  }

  const rate = checkAiRateLimit(user.id);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: `Too many AI requests. Wait ${rate.retryAfterSec}s before trying again.`,
        code: "RATE_LIMITED",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      },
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

  const qrId = typeof body.qrId === "string" ? body.qrId.trim() : "";
  const instruction =
    typeof body.instruction === "string" ? body.instruction.trim() : "";

  if (!qrId || !instruction) {
    return NextResponse.json(
      { error: "Both qrId and instruction are required." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const lookupColumn = isUuid(qrId) ? "id" : "short_code";
  const { data: existingQr, error: fetchError } = await supabase
    .from("qr_codes")
    .select("*")
    .eq(lookupColumn, qrId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: fetchError.message },
      { status: 500 },
    );
  }

  if (!existingQr) {
    return NextResponse.json({ error: "QR code not found." }, { status: 404 });
  }

  if (existingQr.user_id !== user.id) {
    return NextResponse.json(
      { error: "Only the QR owner can patch this workflow." },
      { status: 403 },
    );
  }

  const { data: existingSteps } = await supabase
    .from("sop_steps")
    .select("step_order, title, instruction, is_critical, timestamp_sec, translations_json")
    .eq("qr_code_id", existingQr.id)
    .order("step_order", { ascending: true });

  const memoryContext = await loadWorkspaceMemory(supabase, user.id);

  let patchResult;
  try {
    patchResult = await runWorkflowPatchAgent({
      existingQr: {
        id: existingQr.id,
        title: existingQr.title,
        description: existingQr.description,
        category: existingQr.category,
        type: existingQr.type,
        config_json: existingQr.config_json,
        sop_steps: existingSteps ?? [],
      },
      instruction,
      memoryContext,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to patch workflow.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  // Update qr_codes in-place without changing short_code
  const { data: updatedQr, error: updateError } = await supabase
    .from("qr_codes")
    .update({
      title: patchResult.payload.title || existingQr.title,
      description:
        patchResult.payload.description !== undefined
          ? patchResult.payload.description || null
          : existingQr.description,
      category: patchResult.payload.category || existingQr.category,
      config_json: patchResult.configJson,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existingQr.id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (updateError || !updatedQr) {
    return NextResponse.json(
      { error: updateError?.message || "Failed to update QR config_json." },
      { status: 500 },
    );
  }

  if (patchResult.stepsModified && patchResult.steps.length > 0) {
    await supabase.from("sop_steps").delete().eq("qr_code_id", existingQr.id);
    const stepRows = patchResult.steps.map((step) => ({
      qr_code_id: existingQr.id,
      step_order: step.step_number,
      title: step.title,
      instruction: step.description,
      is_critical: false,
      timestamp_sec: step.timestamp_sec,
      translations_json: step.translations_json as unknown as Json,
    }));
    await supabase.from("sop_steps").insert(stepRows);
  }

  return NextResponse.json({
    qr: updatedQr,
    blocks_used: patchResult.blocks_used,
    agent_trace: patchResult.agent_trace,
    patch_summary: patchResult.patch_summary,
    ...(patchResult.warnings.length > 0
      ? { warnings: patchResult.warnings }
      : {}),
  });
}
