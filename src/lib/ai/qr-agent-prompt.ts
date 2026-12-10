import { Type, type Schema } from "@google/genai";
import { normalizeInspectionSchedule } from "@/lib/inspection-schedule";
import {
  normalizeQrDotStyle,
  normalizeQrLabelTheme,
  normalizeQrThemeColor,
} from "@/lib/qr-label-themes";
import type { StepTranslation, VideoSopChecklistItem } from "@/types/ai";
import type {
  AgentClarificationSelectionType,
  AgentClarifyingQuestion,
  AgentDraftQr,
  AgentExpansionSpec,
  AgentRequirementsSummary,
  AgentSopArchetype,
  AgentSopStepDraft,
} from "@/types/qr-agent";

const STEP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    stepNumber: { type: Type.INTEGER },
    title: { type: Type.STRING },
    instruction: { type: Type.STRING },
    isCritical: { type: Type.BOOLEAN },
    translations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          language: { type: Type.STRING },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
        },
        required: ["language", "title", "description"],
      },
    },
  },
  required: ["stepNumber", "title", "instruction", "isCritical"],
};

const CHECKLIST_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    label: { type: Type.STRING },
    required: { type: Type.BOOLEAN },
  },
  required: ["label", "required"],
};

const REQUIREMENTS_SUMMARY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    assetGroups: { type: Type.ARRAY, items: { type: Type.STRING } },
    totalEstimatedQrs: { type: Type.INTEGER, nullable: true },
    folders: { type: Type.ARRAY, items: { type: Type.STRING } },
    schedule: { type: Type.STRING, nullable: true },
    languages: { type: Type.ARRAY, items: { type: Type.STRING } },
    managerWhatsapp: { type: Type.STRING, nullable: true },
    labelTheme: { type: Type.STRING, nullable: true },
    missingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["assetGroups", "folders", "languages", "missingNotes"],
};

export const AGENT_CHAT_OR_DRAFT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    status: { type: Type.STRING, enum: ["clarifying", "draft_ready"] },
    message: { type: Type.STRING },
    requirementsSummary: REQUIREMENTS_SUMMARY_SCHEMA,
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          question: { type: Type.STRING },
          hint: { type: Type.STRING },
          selectionType: { type: Type.STRING, enum: ["single", "multi", "text"] },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          allowCustomInput: { type: Type.BOOLEAN },
        },
        required: [
          "id",
          "question",
          "selectionType",
          "options",
          "allowCustomInput",
        ],
      },
    },
    archetypes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          archetypeId: { type: Type.STRING },
          name: { type: Type.STRING },
          category: { type: Type.STRING },
          description: { type: Type.STRING },
          inspectionSchedule: {
            type: Type.STRING,
            enum: ["none", "daily", "weekly", "monthly"],
          },
          labelTheme: {
            type: Type.STRING,
            enum: [
              "classic",
              "simple-tag",
              "equipment-inspection",
              "horizontal-card",
            ],
          },
          themeColor: {
            type: Type.STRING,
            enum: [
              "industrial-blue",
              "safety-red",
              "factory-dark",
              "emerald-green",
            ],
          },
          dotStyle: { type: Type.STRING, enum: ["square", "rounded"] },
          steps: { type: Type.ARRAY, items: STEP_SCHEMA },
          checklist: { type: Type.ARRAY, items: CHECKLIST_SCHEMA },
        },
        required: [
          "archetypeId",
          "name",
          "category",
          "description",
          "inspectionSchedule",
          "labelTheme",
          "themeColor",
          "dotStyle",
          "steps",
          "checklist",
        ],
      },
    },
    expansionSpecs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          archetypeId: { type: Type.STRING },
          folder: { type: Type.STRING },
          managerWhatsapp: { type: Type.STRING },
          titles: { type: Type.ARRAY, items: { type: Type.STRING } },
          sequence: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              prefix: { type: Type.STRING },
              start: { type: Type.INTEGER },
              end: { type: Type.INTEGER },
              padWidth: { type: Type.INTEGER },
              suffix: { type: Type.STRING },
            },
            required: ["prefix", "start", "end", "padWidth", "suffix"],
          },
        },
        required: [
          "archetypeId",
          "folder",
          "managerWhatsapp",
          "titles",
          "sequence",
        ],
      },
    },
  },
  required: ["status", "message", "requirementsSummary"],
};

export const AGENT_REVISION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    message: { type: Type.STRING },
    revisionSummary: { type: Type.STRING },
    updatedFields: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        category: { type: Type.STRING },
        folder: { type: Type.STRING },
        inspectionSchedule: {
          type: Type.STRING,
          enum: ["none", "daily", "weekly", "monthly"],
        },
        managerWhatsapp: { type: Type.STRING },
        labelTheme: {
          type: Type.STRING,
          enum: [
            "classic",
            "simple-tag",
            "equipment-inspection",
            "horizontal-card",
          ],
        },
        themeColor: {
          type: Type.STRING,
          enum: [
            "industrial-blue",
            "safety-red",
            "factory-dark",
            "emerald-green",
          ],
        },
        dotStyle: { type: Type.STRING, enum: ["square", "rounded"] },
        steps: { type: Type.ARRAY, items: STEP_SCHEMA },
        checklist: { type: Type.ARRAY, items: CHECKLIST_SCHEMA },
      },
    },
  },
  required: ["message", "revisionSummary", "updatedFields"],
};

export function buildAgentSystemPrompt(params: {
  existingFolders: string[];
  maxBatchQrs: number;
  remainingQrSlots: number | null;
  forceGenerate: boolean;
}): string {
  const folderHint =
    params.existingFolders.length > 0
      ? params.existingFolders.join(", ")
      : "None yet";
  const quotaHint =
    params.remainingQrSlots === null
      ? `Up to ${params.maxBatchQrs} QRs per batch (Paid Plan).`
      : `Free plan has ${params.remainingQrSlots} remaining QR slots (max ${params.maxBatchQrs} QRs in batch).`;

  return [
    "You are the FastCC QR Operations Architect — an AI agent that helps operations managers create 10 to 200+ industrial QR codes with tailored Standard Operating Procedures (SOPs), checklists, schedules, and multilingual worker steps.",
    "You understand English, Hindi, and Hinglish manager queries naturally. Always reply to the manager in clear, concise, polite English.",
    `Workspace context: Existing site folders = [${folderHint}]. Batch capacity = ${quotaHint}`,
    "",
    "STRICT WORKFLOW RULES:",
    params.forceGenerate
      ? "1. The manager clicked 'Draft Facility SOPs Now'. You MUST return status='draft_ready' immediately using reasonable industrial defaults for any unstated details."
      : "1. First evaluate whether you have enough details to build accurate, ready-to-print QR SOPs. If important details are missing or ambiguous, return status='clarifying' with 2 to 4 crisp, non-redundant questions.",
    "2. HETEROGENEOUS FACILITY RULE (CRITICAL): Operations sites like refineries, factories, hotels, and plants have MANY DIFFERENT machine types—NOT 15 copies of the same QR! When a manager mentions a facility or mixed equipment, propose/confirm the exact machine types & counts in your clarifying turn (e.g., Boilers, Compressors, Centrifugal Pumps, Heat Exchangers, Storage Tanks) and generate a SEPARATE archetype in archetypes[] for EACH distinct machine type with its own domain-specific SOP steps and critical safety checks.",
    "3. Never re-ask questions the manager has already answered in earlier turns. Always reflect everything known in requirementsSummary.",
    "4. For clarifying questions, provide 2 to 5 practical clickable options (plus allowCustomInput: true) so a busy manager can answer in seconds.",
    "5. Once requirements are clear, return status='draft_ready' with tailored SOP archetypes[] (one per distinct machine/equipment type) and expansionSpecs[].",
    "6. Use expansionSpecs[].sequence ONLY when multiple identical units share the exact same machine SOP (e.g., Pump-01 to Pump-04). For different machines, map each machine type to its own archetypeId.",
    "7. Each archetype should have 4 to 6 concrete, actionable shop-floor SOP steps (mark safety/stop-work checks isCritical: true) and 3 to 5 checklist items.",
    "8. If the manager asked for worker languages (e.g., Hindi, Hinglish, Telugu, Tamil, Marathi), include translations for each step in steps[].translations.",
    "9. Valid inspectionSchedule values: 'none', 'daily', 'weekly', 'monthly'. Valid labelTheme: 'classic', 'simple-tag', 'equipment-inspection', 'horizontal-card'. Valid themeColor: 'industrial-blue', 'safety-red', 'factory-dark', 'emerald-green'.",
    "10. Return ONLY valid JSON matching the required schema. No markdown fences.",
  ].join("\n");
}

export function buildRevisionSystemPrompt(): string {
  return [
    "You are the FastCC QR SOP Reviewer Agent. A manager is reviewing a drafted QR SOP before publishing and requested specific changes.",
    "Apply ONLY the requested changes cleanly while preserving everything else (do not drop existing steps unless asked).",
    "Return valid JSON with: message (short friendly confirmation), revisionSummary (1-line summary of what changed), and updatedFields (include only fields that changed, or full updated steps/checklist arrays when steps/checklist are modified).",
    "Return ONLY valid JSON. No markdown fences.",
  ].join("\n");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function normalizeSteps(raw: unknown): AgentSopStepDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(0, 15)
    .map((item, idx) => {
      const title = asString(item.title, `Step ${idx + 1}`).slice(0, 180);
      const instruction = asString(item.instruction).slice(0, 800);
      const translationsJson: Record<string, StepTranslation> = {};

      if (Array.isArray(item.translations)) {
        for (const tr of item.translations) {
          if (!isRecord(tr)) continue;
          const lang = asString(tr.language);
          if (!lang) continue;
          translationsJson[lang] = {
            title: asString(tr.title, title),
            description: asString(tr.description, instruction),
          };
        }
      } else if (isRecord(item.translationsJson)) {
        for (const [lang, trVal] of Object.entries(item.translationsJson)) {
          if (!isRecord(trVal)) continue;
          translationsJson[lang] = {
            title: asString(trVal.title, title),
            description: asString(trVal.description, instruction),
          };
        }
      }

      return {
        stepNumber:
          typeof item.stepNumber === "number" && Number.isFinite(item.stepNumber)
            ? Math.max(1, Math.round(item.stepNumber))
            : idx + 1,
        title,
        instruction,
        isCritical: Boolean(item.isCritical),
        translationsJson,
      };
    });
}

function normalizeChecklist(raw: unknown): VideoSopChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(0, 12)
    .map((item) => ({
      label: asString(item.label, "Verify step completed safely").slice(0, 180),
      required: typeof item.required === "boolean" ? item.required : true,
    }));
}

export function normalizeRequirementsSummary(
  raw: unknown,
): AgentRequirementsSummary {
  const obj = isRecord(raw) ? raw : {};
  const rawTotal = obj.totalEstimatedQrs;
  return {
    assetGroups: asStringArray(obj.assetGroups),
    totalEstimatedQrs:
      typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal > 0
        ? Math.round(rawTotal)
        : null,
    folders: asStringArray(obj.folders),
    schedule:
      typeof obj.schedule === "string" && obj.schedule.trim()
        ? normalizeInspectionSchedule(obj.schedule)
        : null,
    languages: asStringArray(obj.languages),
    managerWhatsapp: asString(obj.managerWhatsapp) || null,
    labelTheme:
      typeof obj.labelTheme === "string" && obj.labelTheme.trim()
        ? normalizeQrLabelTheme(obj.labelTheme)
        : null,
    missingNotes: asStringArray(obj.missingNotes),
  };
}

export function normalizeClarifyingQuestions(
  raw: unknown,
): AgentClarifyingQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(0, 5)
    .map((q, idx) => {
      const sel = q.selectionType;
      const selectionType: AgentClarificationSelectionType =
        sel === "single" || sel === "multi" || sel === "text" ? sel : "single";
      return {
        id: asString(q.id, `q_${idx + 1}`),
        question: asString(q.question, "Please clarify this detail:"),
        hint: asString(q.hint) || undefined,
        selectionType,
        options: asStringArray(q.options).slice(0, 6),
        allowCustomInput:
          typeof q.allowCustomInput === "boolean" ? q.allowCustomInput : true,
      };
    });
}

export function normalizeArchetypes(raw: unknown): AgentSopArchetype[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(0, 30)
    .map((arch, idx) => ({
      archetypeId: asString(arch.archetypeId, `arch_${idx + 1}`),
      name: asString(arch.name, `Operations SOP ${idx + 1}`).slice(0, 120),
      category: asString(arch.category, "sop").slice(0, 60),
      description: asString(arch.description).slice(0, 500),
      inspectionSchedule: normalizeInspectionSchedule(arch.inspectionSchedule),
      labelTheme: normalizeQrLabelTheme(arch.labelTheme),
      themeColor: normalizeQrThemeColor(arch.themeColor),
      dotStyle: normalizeQrDotStyle(arch.dotStyle),
      steps: normalizeSteps(arch.steps),
      checklist: normalizeChecklist(arch.checklist),
    }));
}

export function normalizeExpansionSpecs(raw: unknown): AgentExpansionSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .slice(0, 25)
    .map((spec, idx) => {
      const seq = isRecord(spec.sequence)
        ? {
            prefix: asString(spec.sequence.prefix),
            start:
              typeof spec.sequence.start === "number" &&
              Number.isFinite(spec.sequence.start)
                ? Math.max(1, Math.floor(spec.sequence.start))
                : 1,
            end:
              typeof spec.sequence.end === "number" &&
              Number.isFinite(spec.sequence.end)
                ? Math.max(1, Math.floor(spec.sequence.end))
                : 1,
            padWidth:
              typeof spec.sequence.padWidth === "number" &&
              Number.isFinite(spec.sequence.padWidth)
                ? Math.max(0, Math.min(6, Math.floor(spec.sequence.padWidth)))
                : 2,
            suffix: asString(spec.sequence.suffix),
          }
        : null;

      return {
        archetypeId: asString(spec.archetypeId, `arch_${idx + 1}`),
        folder: asString(spec.folder),
        managerWhatsapp: asString(spec.managerWhatsapp),
        titles: asStringArray(spec.titles),
        sequence: seq,
      };
    });
}

export function normalizeRevisionPayload(
  raw: unknown,
  currentDraft: AgentDraftQr,
) {
  const obj = isRecord(raw) ? raw : {};
  const uf = isRecord(obj.updatedFields) ? obj.updatedFields : {};

  const updatedFields: Record<string, unknown> = {};
  if (typeof uf.title === "string" && uf.title.trim()) {
    updatedFields.title = uf.title.trim().slice(0, 180);
  }
  if (typeof uf.description === "string") {
    updatedFields.description = uf.description.trim().slice(0, 500);
  }
  if (typeof uf.category === "string" && uf.category.trim()) {
    updatedFields.category = uf.category.trim().slice(0, 60);
  }
  if (typeof uf.folder === "string") {
    updatedFields.folder = uf.folder.trim().slice(0, 80);
  }
  if (typeof uf.inspectionSchedule === "string") {
    updatedFields.inspectionSchedule = normalizeInspectionSchedule(
      uf.inspectionSchedule,
    );
  }
  if (typeof uf.managerWhatsapp === "string") {
    updatedFields.managerWhatsapp = uf.managerWhatsapp.trim().slice(0, 32);
  }
  if (typeof uf.labelTheme === "string") {
    updatedFields.labelTheme = normalizeQrLabelTheme(uf.labelTheme);
  }
  if (typeof uf.themeColor === "string") {
    updatedFields.themeColor = normalizeQrThemeColor(uf.themeColor);
  }
  if (typeof uf.dotStyle === "string") {
    updatedFields.dotStyle = normalizeQrDotStyle(uf.dotStyle);
  }
  if (Array.isArray(uf.steps)) {
    updatedFields.steps = normalizeSteps(uf.steps);
  }
  if (Array.isArray(uf.checklist)) {
    updatedFields.checklist = normalizeChecklist(uf.checklist);
  }

  return {
    message: asString(
      obj.message,
      `Updated SOP for "${currentDraft.title}". Please review and approve.`,
    ),
    revisionSummary: asString(obj.revisionSummary, "Updated per feedback"),
    updatedFields,
  };
}
