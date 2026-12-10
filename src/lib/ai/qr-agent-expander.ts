import { normalizeInspectionSchedule } from "@/lib/inspection-schedule";
import {
  normalizeQrDotStyle,
  normalizeQrLabelTheme,
  normalizeQrThemeColor,
} from "@/lib/qr-label-themes";
import type {
  AgentDraftQr,
  AgentExpansionSpec,
  AgentSopArchetype,
  AgentSopStepDraft,
  QrAgentRevisedResponse,
} from "@/types/qr-agent";

function cloneSteps(steps: readonly AgentSopStepDraft[]): AgentSopStepDraft[] {
  return steps.map((step, idx) => ({
    stepNumber: idx + 1,
    title: step.title.trim() || `Step ${idx + 1}`,
    instruction: step.instruction.trim(),
    isCritical: Boolean(step.isCritical),
    translationsJson: { ...step.translationsJson },
  }));
}

function formatSequenceTitle(
  prefix: string,
  num: number,
  padWidth: number,
  suffix: string,
): string {
  const padded = padWidth > 1 ? String(num).padStart(padWidth, "0") : String(num);
  return `${prefix}${padded}${suffix}`.trim();
}

/**
 * Deterministically expands LLM-generated SOP archetypes and expansion rules
 * into individual reviewable draft QRs (`QR 1..N`), capped at `maxBatchSize`.
 */
export function expandBlueprintToDrafts(
  archetypes: readonly AgentSopArchetype[],
  expansionSpecs: readonly AgentExpansionSpec[],
  maxBatchSize: number,
): { drafts: AgentDraftQr[]; totalRequested: number; truncated: boolean } {
  const safeMax = Math.max(1, Math.min(200, Math.floor(maxBatchSize)));
  const archetypeMap = new Map<string, AgentSopArchetype>();
  for (const arch of archetypes) {
    archetypeMap.set(arch.archetypeId, arch);
  }

  const fallbackArchetype = archetypes[0];
  const drafts: AgentDraftQr[] = [];
  let totalRequested = 0;

  for (const spec of expansionSpecs) {
    const archetype = archetypeMap.get(spec.archetypeId) ?? fallbackArchetype;
    if (!archetype) continue;

    const cleanFolder = spec.folder.trim();
    const cleanWhatsapp = spec.managerWhatsapp.trim();
    const schedule = normalizeInspectionSchedule(archetype.inspectionSchedule);
    const labelTheme = normalizeQrLabelTheme(archetype.labelTheme);
    const themeColor = normalizeQrThemeColor(archetype.themeColor);
    const dotStyle = normalizeQrDotStyle(archetype.dotStyle);

    const candidateTitles: string[] = [];
    if (Array.isArray(spec.titles)) {
      for (const rawTitle of spec.titles) {
        const clean = typeof rawTitle === "string" ? rawTitle.trim() : "";
        if (clean) candidateTitles.push(clean.slice(0, 180));
      }
    }

    if (candidateTitles.length === 0 && spec.sequence) {
      const { prefix, start, end, padWidth, suffix } = spec.sequence;
      const safeStart = Number.isFinite(start) ? Math.max(1, Math.floor(start)) : 1;
      const safeEnd = Number.isFinite(end)
        ? Math.max(safeStart, Math.min(safeStart + 250, Math.floor(end)))
        : safeStart;
      const safePad = Number.isFinite(padWidth)
        ? Math.max(0, Math.min(6, Math.floor(padWidth)))
        : 2;

      for (let n = safeStart; n <= safeEnd; n += 1) {
        candidateTitles.push(
          formatSequenceTitle(prefix ?? "", n, safePad, suffix ?? "").slice(
            0,
            180,
          ),
        );
      }
    }

    if (candidateTitles.length === 0) {
      candidateTitles.push(archetype.name.trim() || "Operational Asset");
    }

    totalRequested += candidateTitles.length;

    for (const title of candidateTitles) {
      if (drafts.length >= safeMax) continue;
      const index = drafts.length + 1;
      drafts.push({
        draftId: `draft-${index}-${crypto.randomUUID().slice(0, 8)}`,
        index,
        archetypeId: archetype.archetypeId,
        archetypeName: archetype.name,
        title,
        description: archetype.description.trim(),
        category: archetype.category.trim() || "sop",
        folder: cleanFolder,
        inspectionSchedule: schedule,
        managerWhatsapp: cleanWhatsapp,
        labelTheme,
        themeColor,
        dotStyle,
        steps: cloneSteps(archetype.steps),
        checklist: archetype.checklist.map((item) => ({
          label: item.label.trim(),
          required: Boolean(item.required),
        })),
        reviewStatus: "pending",
      });
    }
  }

  return {
    drafts,
    totalRequested,
    truncated: totalRequested > drafts.length,
  };
}

/**
 * Applies an AI-generated revision either to a single draft QR or to all drafts
 * sharing the same `archetypeId`. Never mutates `title` across siblings when
 * updating a group so unique asset names (e.g. Van-01..Van-40) stay intact.
 */
export function applyRevisionToDrafts(
  drafts: readonly AgentDraftQr[],
  targetDraftId: string,
  applyToGroup: boolean,
  updatedFields: QrAgentRevisedResponse["updatedFields"],
  revisionSummary: string,
): AgentDraftQr[] {
  const target = drafts.find((d) => d.draftId === targetDraftId);
  if (!target) return [...drafts];

  return drafts.map((draft) => {
    const isTarget = draft.draftId === targetDraftId;
    const isGroupSibling =
      applyToGroup && draft.archetypeId === target.archetypeId;

    if (!isTarget && !isGroupSibling) {
      return draft;
    }

    return {
      ...draft,
      title:
        isTarget && updatedFields.title?.trim()
          ? updatedFields.title.trim().slice(0, 180)
          : draft.title,
      description:
        updatedFields.description !== undefined
          ? updatedFields.description.trim()
          : draft.description,
      category:
        updatedFields.category?.trim()
          ? updatedFields.category.trim()
          : draft.category,
      folder:
        updatedFields.folder !== undefined
          ? updatedFields.folder.trim()
          : draft.folder,
      inspectionSchedule: updatedFields.inspectionSchedule
        ? normalizeInspectionSchedule(updatedFields.inspectionSchedule)
        : draft.inspectionSchedule,
      managerWhatsapp:
        updatedFields.managerWhatsapp !== undefined
          ? updatedFields.managerWhatsapp.trim()
          : draft.managerWhatsapp,
      labelTheme: updatedFields.labelTheme
        ? normalizeQrLabelTheme(updatedFields.labelTheme)
        : draft.labelTheme,
      themeColor: updatedFields.themeColor
        ? normalizeQrThemeColor(updatedFields.themeColor)
        : draft.themeColor,
      dotStyle: updatedFields.dotStyle
        ? normalizeQrDotStyle(updatedFields.dotStyle)
        : draft.dotStyle,
      steps: updatedFields.steps
        ? cloneSteps(updatedFields.steps)
        : draft.steps,
      checklist: updatedFields.checklist
        ? updatedFields.checklist.map((c) => ({
            label: c.label.trim(),
            required: Boolean(c.required),
          }))
        : draft.checklist,
      reviewStatus: "pending",
      managerFeedback: undefined,
      lastUpdatedNote: revisionSummary,
    };
  });
}
