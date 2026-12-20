import { Type, type Part, type Schema } from "@google/genai";
import {
  DEFAULT_AI_LANGUAGES,
  GEMINI_AGENT_MODEL,
  GEMINI_MODEL,
  getGeminiClient,
  parseGeminiJson,
} from "@/lib/ai/gemini";
import {
  buildQrConfigJsonFromWorkflow,
  isWorkflowBlockId,
  normalizeGeminiWorkflowRaw,
  toVideoSopSteps,
  validateWorkflowPayload,
  WORKFLOW_BLOCK_IDS,
  WORKFLOW_BLOCK_REGISTRY,
  WORKFLOW_PAYLOAD_GEMINI_SCHEMA,
  type ExtractedProductSpec,
  type ReportMode,
  type ValidationIssue,
  type WorkflowBlockId,
  type WorkflowConfigPayload,
} from "@/lib/ai/workflow-blocks";
import {
  formatWorkspaceMemoryForPrompt,
  type WorkspaceMemoryContext,
  type WorkspaceMemoryPatch,
} from "@/lib/ai/workspace-memory";
import type { VideoSopStep } from "@/types/ai";
import type { Json } from "@/types/database";

const MAX_REPAIR_ATTEMPTS = 3;

export interface WorkflowAttachment {
  mimeType: string;
  dataBase64: string;
  fileName?: string;
}

export interface AgentStageTrace {
  stage: "understand" | "architect_and_compose" | "verify_and_repair" | "execute";
  status: "ok" | "repaired" | "fallback";
  detail: string;
  duration_ms: number;
}

export interface AgentTrace {
  stages: AgentStageTrace[];
  repair_attempts: number;
  memory_applied: boolean;
}

export interface Stage1Understanding {
  intent_summary: string;
  detected_language: string;
  target_languages: string[];
  domain_industry: string;
  company_name?: string;
  manager_whatsapp?: string;
  report_mode: ReportMode;
  recommended_blocks: WorkflowBlockId[];
  extracted_context: string;
}

export interface WorkflowAgentInput {
  prompt: string;
  attachment?: WorkflowAttachment | null;
  requestedLanguages?: string[];
  memoryContext: WorkspaceMemoryContext;
}

export interface WorkflowAgentResult {
  payload: WorkflowConfigPayload;
  configJson: Json;
  steps: VideoSopStep[];
  blocks_used: WorkflowBlockId[];
  extracted_products: ExtractedProductSpec[];
  memory_patch: WorkspaceMemoryPatch;
  agent_trace: AgentTrace;
  warnings: ValidationIssue[];
}

export interface WorkflowPatchInput {
  existingQr: {
    id: string;
    title: string;
    description: string | null;
    category: string;
    type: string;
    config_json: Json;
    sop_steps: Array<{
      step_order: number;
      title: string;
      instruction: string;
      is_critical: boolean;
      timestamp_sec: number | null;
      translations_json: Json;
    }>;
  };
  instruction: string;
  memoryContext: WorkspaceMemoryContext;
}

export interface WorkflowPatchResult {
  payload: WorkflowConfigPayload;
  configJson: Json;
  steps: VideoSopStep[];
  stepsModified: boolean;
  blocks_used: WorkflowBlockId[];
  patch_summary: string;
  agent_trace: AgentTrace;
  warnings: ValidationIssue[];
}

const STAGE1_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    intent_summary: { type: Type.STRING },
    detected_language: { type: Type.STRING },
    target_languages: { type: Type.ARRAY, items: { type: Type.STRING } },
    domain_industry: { type: Type.STRING },
    company_name: { type: Type.STRING },
    manager_whatsapp: { type: Type.STRING },
    report_mode: { type: Type.STRING, enum: ["internal", "buyer", "dual"] },
    recommended_blocks: {
      type: Type.ARRAY,
      items: { type: Type.STRING, enum: [...WORKFLOW_BLOCK_IDS] },
    },
    extracted_context: { type: Type.STRING },
  },
  required: [
    "intent_summary",
    "detected_language",
    "target_languages",
    "domain_industry",
    "report_mode",
    "recommended_blocks",
    "extracted_context",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildBlockCatalogPrompt(): string {
  return WORKFLOW_BLOCK_IDS.map((id) => {
    const def = WORKFLOW_BLOCK_REGISTRY[id];
    return `- ${def.id} (${def.name}): ${def.purpose} Use when: ${def.whenToUse}\n  Schema: ${def.schemaHint}`;
  }).join("\n");
}

function buildUserParts(
  textPrompt: string,
  attachment?: WorkflowAttachment | null,
): Part[] {
  const parts: Part[] = [{ text: textPrompt }];
  if (attachment && attachment.dataBase64 && attachment.mimeType) {
    parts.push({
      inlineData: {
        mimeType: attachment.mimeType,
        data: attachment.dataBase64,
      },
    });
  }
  return parts;
}

async function generateJsonWithFallback(params: {
  systemInstruction: string;
  parts: Part[];
  schema: Schema;
  preferPro?: boolean;
}): Promise<unknown> {
  const ai = getGeminiClient();
  const models = params.preferPro
    ? [GEMINI_MODEL, GEMINI_AGENT_MODEL]
    : [GEMINI_AGENT_MODEL, GEMINI_MODEL];

  let lastError: unknown;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: params.parts }],
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: params.schema,
          temperature: 0.2,
        },
      });
      return parseGeminiJson(response.text);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Gemini workflow generation failed.");
}

function normalizeStage1(
  raw: unknown,
  input: WorkflowAgentInput,
): Stage1Understanding {
  const obj = isRecord(raw) ? raw : {};
  const mem = input.memoryContext.memory;

  const rawBlocks = Array.isArray(obj.recommended_blocks)
    ? obj.recommended_blocks.filter(isWorkflowBlockId)
    : [];
  const recommended_blocks: WorkflowBlockId[] =
    rawBlocks.length > 0
      ? Array.from(new Set(rawBlocks))
      : ["sop_steps", "simple_checklist"];

  const rawLangs = Array.isArray(obj.target_languages)
    ? obj.target_languages
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .map((l) => l.trim())
    : [];

  const target_languages =
    input.requestedLanguages && input.requestedLanguages.length > 0
      ? input.requestedLanguages
      : rawLangs.length > 0
        ? Array.from(new Set(rawLangs))
        : mem?.default_languages && mem.default_languages.length > 0
          ? mem.default_languages
          : [...DEFAULT_AI_LANGUAGES];

  const report_mode: ReportMode =
    obj.report_mode === "buyer" || obj.report_mode === "dual"
      ? obj.report_mode
      : obj.report_mode === "internal"
        ? "internal"
        : mem?.default_report_mode ?? "internal";

  return {
    intent_summary:
      typeof obj.intent_summary === "string" && obj.intent_summary.trim()
        ? obj.intent_summary.trim()
        : input.prompt.slice(0, 240),
    detected_language:
      typeof obj.detected_language === "string" && obj.detected_language.trim()
        ? obj.detected_language.trim()
        : "English",
    target_languages,
    domain_industry:
      typeof obj.domain_industry === "string" && obj.domain_industry.trim()
        ? obj.domain_industry.trim()
        : mem?.industry || "Manufacturing & Operations",
    company_name:
      typeof obj.company_name === "string" && obj.company_name.trim()
        ? obj.company_name.trim()
        : mem?.company_name ?? undefined,
    manager_whatsapp:
      typeof obj.manager_whatsapp === "string" && obj.manager_whatsapp.trim()
        ? obj.manager_whatsapp.trim()
        : mem?.manager_whatsapp ?? undefined,
    report_mode,
    recommended_blocks,
    extracted_context:
      typeof obj.extracted_context === "string"
        ? obj.extracted_context.trim()
        : "",
  };
}

/**
 * Applies deterministic last-resort repairs if Gemini still left any structural
 * or NaN/redaction errors after MAX_REPAIR_ATTEMPTS.
 */
export function applyDeterministicFallbacks(
  payload: WorkflowConfigPayload,
): WorkflowConfigPayload {
  const fixed: WorkflowConfigPayload = { ...payload };

  if (fixed.blocks_used.length === 0) {
    fixed.blocks_used = ["simple_checklist"];
  }
  if (
    fixed.blocks_used.includes("sop_steps") &&
    (!fixed.sop_steps || fixed.sop_steps.length === 0)
  ) {
    fixed.sop_steps = [
      {
        step_number: 1,
        title: "Verify setup and safety readiness",
        description: "Confirm work area, tools, and safety PPE before starting.",
        is_critical: true,
        translations_json: {},
      },
    ];
  }
  if (
    fixed.blocks_used.includes("simple_checklist") &&
    (!fixed.simple_checklist || fixed.simple_checklist.length === 0)
  ) {
    fixed.simple_checklist = [
      { label: "Pre-check completed", required: true },
    ];
  }
  if (
    fixed.blocks_used.includes("defect_counter_matrix") &&
    (!fixed.defect_counter_matrix ||
      fixed.defect_counter_matrix.defects.length === 0)
  ) {
    fixed.defect_counter_matrix = {
      defects: ["Visual Defect", "Dimensional Issue", "Other"],
      allow_other: true,
      track_affected_pcs: true,
    };
  }
  if (
    fixed.blocks_used.includes("approval_and_reports") &&
    fixed.approval_and_reports?.buyer_pdf_enabled &&
    fixed.approval_and_reports.buyer_pdf_redacted_fields.length === 0
  ) {
    fixed.approval_and_reports = {
      ...fixed.approval_and_reports,
      buyer_pdf_redacted_fields: [
        "internal_rejection_cost",
        "operator_pin",
        "internal_notes",
        "manager_whatsapp",
      ],
    };
  }
  if (
    fixed.blocks_used.includes("custom_schedule") &&
    fixed.custom_schedule?.inspection_schedule === "custom" &&
    (!fixed.custom_schedule.custom_interval_hours ||
      !Number.isFinite(fixed.custom_schedule.custom_interval_hours))
  ) {
    fixed.custom_schedule = {
      ...fixed.custom_schedule,
      custom_interval_hours: 4,
    };
  }

  return fixed;
}

/**
 * Runs the 4-stage autonomous AI Workflow Agent loop:
 * 1. Understand (multimodal + Workspace Ops Memory)
 * 2. Architect & Compose (composable blocks)
 * 3. Deterministic Verify & Self-Repair (max 3 iterations)
 * 4. Execute (output validated QR config, steps, products, trace)
 */
export async function runWorkflowAgent(
  input: WorkflowAgentInput,
): Promise<WorkflowAgentResult> {
  const stages: AgentStageTrace[] = [];
  const memoryApplied = Boolean(
    input.memoryContext.memory || input.memoryContext.existingProducts.length > 0,
  );
  const memoryPrompt = formatWorkspaceMemoryForPrompt(input.memoryContext);

  // ── STAGE 1: UNDERSTAND ──────────────────────────────────────────────────────
  const t1 = Date.now();
  const stage1System = `You are Stage 1 (Understand) of the FastCC QR Frontier AI Workflow Agent.
Your job is to understand the user's operational request (in English, Hindi, Hinglish, Telugu, Tamil, Marathi, or mixed) AND any attached image/PDF/checklist, combined with Workspace Ops Memory.
Select ONLY the composable workflow blocks that genuinely fit the request — NEVER force everything into a basic SOP or a hardcoded injection-moulding template unless the request actually calls for it.

Available Composable Blocks:
${buildBlockCatalogPrompt()}

${memoryPrompt}`;

  const stage1UserText = `User Request:
${input.prompt}
${input.attachment?.fileName ? `\nAttached File: ${input.attachment.fileName} (${input.attachment.mimeType})` : ""}
${input.requestedLanguages?.length ? `\nRequested Languages: ${input.requestedLanguages.join(", ")}` : ""}

Analyze the intent, extract all operational specs/parts/schedules/report requirements, and select recommended_blocks.`;

  const rawStage1 = await generateJsonWithFallback({
    systemInstruction: stage1System,
    parts: buildUserParts(stage1UserText, input.attachment),
    schema: STAGE1_SCHEMA,
    preferPro: Boolean(input.attachment),
  });
  const understanding = normalizeStage1(rawStage1, input);

  stages.push({
    stage: "understand",
    status: "ok",
    detail: `Intent: ${understanding.intent_summary} | Blocks: ${understanding.recommended_blocks.join(", ")}`,
    duration_ms: Date.now() - t1,
  });

  // ── STAGE 2: ARCHITECT & COMPOSE ─────────────────────────────────────────────
  const t2 = Date.now();
  const stage2System = `You are Stage 2 (Architect & Compose) of the FastCC QR Frontier AI Workflow Agent.
Compose a complete, mobile-first, shop-floor-ready QR workflow JSON using the selected composable blocks.

Rules:
1. Only populate the blocks listed in blocks_used (plus global title, description, category, qr_type, languages).
2. Mobile Tap-Ergonomics: keep checklist labels <= 80 chars (max 15 items), defect names <= 48 chars (max 16 items), SOP step titles <= 90 chars.
3. Zero NaN / Valid Tolerances: every numeric tolerance (e.g. "48.00 ± 0.15", "± 0.5 g") and custom_interval_hours (0.5..720) must be finite and valid.
4. 5-Language Keys: if sop_steps is used, provide clean translations_json for the target languages (${understanding.target_languages.join(", ")}) with NO placeholders like "TODO" or "N/A".
5. Buyer PDF Redaction: if approval_and_reports has buyer_pdf_enabled=true or report_mode='buyer'|'dual', you MUST populate buyer_pdf_redacted_fields with sensitive internal fields (e.g. ["internal_rejection_cost", "raw_scrap_cost", "operator_pin", "internal_notes", "manager_whatsapp"]).
6. Multi-Product Machine QR: if the user mentions multiple parts/SKUs/products on one machine, include multi_product_switcher with machine_mode=true and extract each product into products[].

Available Block Schemas:
${buildBlockCatalogPrompt()}

${memoryPrompt}`;

  const stage2UserText = `Original Prompt: ${input.prompt}

Stage 1 Understanding:
${JSON.stringify(understanding, null, 2)}

Compose the complete workflow JSON now.`;

  let rawDraft = await generateJsonWithFallback({
    systemInstruction: stage2System,
    parts: buildUserParts(stage2UserText, input.attachment),
    schema: WORKFLOW_PAYLOAD_GEMINI_SCHEMA,
    preferPro: true,
  });

  stages.push({
    stage: "architect_and_compose",
    status: "ok",
    detail: `Composed workflow draft with ${understanding.recommended_blocks.length} block(s).`,
    duration_ms: Date.now() - t2,
  });

  // ── STAGE 3: DETERMINISTIC VERIFY & SELF-REPAIR LOOP (max 3 iterations) ────
  const t3 = Date.now();
  let repairAttempts = 0;
  let validation = validateWorkflowPayload(normalizeGeminiWorkflowRaw(rawDraft));

  while (!validation.valid && repairAttempts < MAX_REPAIR_ATTEMPTS) {
    repairAttempts += 1;
    const repairSystem = `You are Stage 3 (Deterministic Verify & Self-Repair) of the FastCC QR AI Workflow Agent.
Your previous workflow JSON failed deterministic validation. Fix EVERY listed error cleanly without dropping valid user requirements.`;

    const repairPrompt = `Deterministic Validation Errors:
${validation.errors.map((e, i) => `${i + 1}. [${e.block}.${e.field}] ${e.message}`).join("\n")}

Current Workflow JSON:
${JSON.stringify(validation.normalized, null, 2)}

Return the repaired complete workflow JSON.`;

    try {
      rawDraft = await generateJsonWithFallback({
        systemInstruction: repairSystem,
        parts: [{ text: repairPrompt }],
        schema: WORKFLOW_PAYLOAD_GEMINI_SCHEMA,
        preferPro: false,
      });
      validation = validateWorkflowPayload(normalizeGeminiWorkflowRaw(rawDraft));
    } catch {
      break;
    }
  }

  let verifyStatus: AgentStageTrace["status"] =
    repairAttempts > 0 ? "repaired" : "ok";

  if (!validation.valid) {
    const repairedFallback = applyDeterministicFallbacks(validation.normalized);
    validation = validateWorkflowPayload(repairedFallback);
    verifyStatus = "fallback";
  }

  stages.push({
    stage: "verify_and_repair",
    status: verifyStatus,
    detail: `Verified with ${repairAttempts} repair attempt(s); ${validation.errors.length} error(s), ${validation.warnings.length} warning(s).`,
    duration_ms: Date.now() - t3,
  });

  // ── STAGE 4: EXECUTE ─────────────────────────────────────────────────────────
  const t4 = Date.now();
  const payload = validation.normalized;
  const configJson = buildQrConfigJsonFromWorkflow(payload);
  const steps = toVideoSopSteps(payload.sop_steps);
  const extracted_products = payload.multi_product_switcher?.products ?? [];

  const memory_patch: WorkspaceMemoryPatch = {
    ...(understanding.company_name
      ? { company_name: understanding.company_name }
      : {}),
    ...(understanding.domain_industry
      ? { industry: understanding.domain_industry }
      : {}),
    ...(payload.languages.length > 0
      ? { default_languages: payload.languages }
      : {}),
    ...(payload.approval_and_reports?.manager_whatsapp ||
    understanding.manager_whatsapp
      ? {
          manager_whatsapp:
            payload.approval_and_reports?.manager_whatsapp ||
            understanding.manager_whatsapp,
        }
      : {}),
    ...(payload.approval_and_reports?.report_mode
      ? { default_report_mode: payload.approval_and_reports.report_mode }
      : {}),
  };

  stages.push({
    stage: "execute",
    status: "ok",
    detail: `Ready: ${payload.blocks_used.join(", ")} | ${steps.length} SOP steps | ${extracted_products.length} products`,
    duration_ms: Date.now() - t4,
  });

  return {
    payload,
    configJson,
    steps,
    blocks_used: payload.blocks_used,
    extracted_products,
    memory_patch,
    agent_trace: {
      stages,
      repair_attempts: repairAttempts,
      memory_applied: memoryApplied,
    },
    warnings: validation.warnings,
  };
}

/**
 * Surgical JSON patch agent for `POST /api/ai/patch-workflow`.
 * Modifies an existing QR's workflow blocks & `config_json` in-place
 * and runs the same Stage 3 Deterministic Verify & Self-Repair loop.
 */
export async function runWorkflowPatchAgent(
  input: WorkflowPatchInput,
): Promise<WorkflowPatchResult> {
  const stages: AgentStageTrace[] = [];
  const memoryApplied = Boolean(input.memoryContext.memory);
  const existingCfg = isRecord(input.existingQr.config_json)
    ? input.existingQr.config_json
    : {};

  // Stage 1: Understand patch
  const t1 = Date.now();
  stages.push({
    stage: "understand",
    status: "ok",
    detail: `Patch instruction on QR ${input.existingQr.id}: ${input.instruction.slice(0, 120)}`,
    duration_ms: Date.now() - t1,
  });

  // Stage 2: Compose surgical updated workflow
  const t2 = Date.now();
  const patchSystem = `You are the FastCC QR Surgical Workflow Patch Agent.
You will receive an existing QR code's metadata, config_json, and sop_steps, plus a user patch instruction (e.g. "Remove dimensional table, enable 2-tier approval, set custom 4h schedule").
Apply ONLY the requested changes while preserving all unaffected fields, specs, checklist items, and steps.

Available Block Schemas:
${buildBlockCatalogPrompt()}

Rules:
- If the instruction says "remove dimensional table" or "remove measurement grid", remove "measurement_grid" from blocks_used and omit measurement_grid.
- If the instruction sets a custom schedule (e.g. "4h", "every 6 hours"), include "custom_schedule" in blocks_used with inspection_schedule="custom" and custom_interval_hours=<number>.
- If the instruction enables 2-tier approval or buyer PDF, include "approval_and_reports" in blocks_used and include buyer_pdf_redacted_fields if buyer_pdf_enabled=true.
- Keep title, description, category, qr_type, and unaffected blocks intact.`;

  const patchUserPrompt = `Existing QR:
- Title: ${input.existingQr.title}
- Description: ${input.existingQr.description ?? ""}
- Category: ${input.existingQr.category}
- Type: ${input.existingQr.type}
- Existing config_json:
${JSON.stringify(existingCfg, null, 2)}
- Existing sop_steps (${input.existingQr.sop_steps.length}):
${JSON.stringify(
  input.existingQr.sop_steps.map((s) => ({
    step_number: s.step_order,
    title: s.title,
    description: s.instruction,
    is_critical: s.is_critical,
  })),
  null,
  2,
)}

User Patch Instruction:
${input.instruction}

Return the complete updated workflow JSON.`;

  let rawDraft = await generateJsonWithFallback({
    systemInstruction: patchSystem,
    parts: [{ text: patchUserPrompt }],
    schema: WORKFLOW_PAYLOAD_GEMINI_SCHEMA,
    preferPro: true,
  });

  stages.push({
    stage: "architect_and_compose",
    status: "ok",
    detail: "Generated surgical workflow patch.",
    duration_ms: Date.now() - t2,
  });

  // Stage 3: Verify & Self-Repair (max 3 iterations)
  const t3 = Date.now();
  let repairAttempts = 0;
  let validation = validateWorkflowPayload(normalizeGeminiWorkflowRaw(rawDraft));

  while (!validation.valid && repairAttempts < MAX_REPAIR_ATTEMPTS) {
    repairAttempts += 1;
    try {
      rawDraft = await generateJsonWithFallback({
        systemInstruction:
          "Fix every deterministic validation error in the patched workflow JSON without undoing the user's patch instruction.",
        parts: [
          {
            text: `Errors:\n${validation.errors
              .map((e, i) => `${i + 1}. [${e.block}.${e.field}] ${e.message}`)
              .join("\n")}\n\nJSON:\n${JSON.stringify(validation.normalized, null, 2)}`,
          },
        ],
        schema: WORKFLOW_PAYLOAD_GEMINI_SCHEMA,
        preferPro: false,
      });
      validation = validateWorkflowPayload(normalizeGeminiWorkflowRaw(rawDraft));
    } catch {
      break;
    }
  }

  let verifyStatus: AgentStageTrace["status"] =
    repairAttempts > 0 ? "repaired" : "ok";
  if (!validation.valid) {
    validation = validateWorkflowPayload(
      applyDeterministicFallbacks(validation.normalized),
    );
    verifyStatus = "fallback";
  }

  stages.push({
    stage: "verify_and_repair",
    status: verifyStatus,
    detail: `Verified patch with ${repairAttempts} repair attempt(s).`,
    duration_ms: Date.now() - t3,
  });

  // Stage 4: Merge surgical changes into existing config_json
  const t4 = Date.now();
  const payload = validation.normalized;
  const freshConfig = buildQrConfigJsonFromWorkflow(payload);
  const freshObj = isRecord(freshConfig) ? freshConfig : {};

  // Preserve unrelated existing keys (e.g. label_theme, theme_color, dot_style, etc.)
  const mergedConfig: Record<string, Json> = {
    ...(existingCfg as Record<string, Json>),
    ...(freshObj as Record<string, Json>),
  };

  // Explicitly remove keys for blocks that were removed in the patch
  if (!payload.blocks_used.includes("measurement_grid")) {
    delete mergedConfig.ipqc_dimensions;
    delete mergedConfig.ipqc_fitments;
  }
  if (!payload.blocks_used.includes("defect_counter_matrix")) {
    delete mergedConfig.ipqc_visual_defects;
  }
  if (
    !payload.blocks_used.includes("defect_counter_matrix") &&
    !payload.blocks_used.includes("measurement_grid") &&
    !payload.blocks_used.includes("multi_product_switcher")
  ) {
    delete mergedConfig.qc_mode;
    delete mergedConfig.ipqc_specs;
  }
  if (!payload.blocks_used.includes("custom_schedule")) {
    delete mergedConfig.inspection_schedule;
    delete mergedConfig.custom_interval_hours;
    delete mergedConfig.shift_aware;
  } else if (
    payload.custom_schedule?.inspection_schedule &&
    payload.custom_schedule.inspection_schedule !== "custom"
  ) {
    delete mergedConfig.custom_interval_hours;
  }

  const steps = toVideoSopSteps(payload.sop_steps);
  const stepsModified =
    payload.blocks_used.includes("sop_steps") && steps.length > 0;

  stages.push({
    stage: "execute",
    status: "ok",
    detail: `Patched config_json in-place. Active blocks: ${payload.blocks_used.join(", ")}`,
    duration_ms: Date.now() - t4,
  });

  return {
    payload,
    configJson: mergedConfig as Json,
    steps,
    stepsModified,
    blocks_used: payload.blocks_used,
    patch_summary: `Updated workflow (${payload.blocks_used.join(", ")}) per instruction.`,
    agent_trace: {
      stages,
      repair_attempts: repairAttempts,
      memory_applied: memoryApplied,
    },
    warnings: validation.warnings,
  };
}
