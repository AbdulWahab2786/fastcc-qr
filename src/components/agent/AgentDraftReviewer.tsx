"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Folder,
  Globe,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Smartphone,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { FastccAgentMark } from "@/components/agent/FastccAgentMark";
import { QrCodePreview } from "@/components/QrCodePreview";
import {
  INSPECTION_SCHEDULE_OPTIONS,
  type InspectionSchedule,
} from "@/lib/inspection-schedule";
import type { AgentDraftQr, AgentSopStepDraft } from "@/types/qr-agent";

interface AgentDraftReviewerProps {
  draft: AgentDraftQr;
  totalCount: number;
  sameArchetypeCount: number;
  showWatermark: boolean;
  isRevising: boolean;
  onApproveAndNext: (draftId: string) => void;
  onReject: (draftId: string) => void;
  onRequestAiRevision: (params: {
    draft: AgentDraftQr;
    feedback: string;
    applyToGroup: boolean;
  }) => Promise<void>;
  onUpdateManual: (updated: AgentDraftQr) => void;
}

export function AgentDraftReviewer({
  draft,
  totalCount,
  sameArchetypeCount,
  showWatermark,
  isRevising,
  onApproveAndNext,
  onReject,
  onRequestAiRevision,
  onUpdateManual,
}: AgentDraftReviewerProps) {
  const [showAiRevisionBox, setShowAiRevisionBox] = useState(false);
  const [revisionFeedback, setRevisionFeedback] = useState("");
  const [applyToGroup, setApplyToGroup] = useState(sameArchetypeCount > 1);
  const [isEditingManual, setIsEditingManual] = useState(false);
  const [showWorkerPreview, setShowWorkerPreview] = useState(false);
  const [selectedLang, setSelectedLang] = useState<string>("default");

  const [editTitle, setEditTitle] = useState(draft.title);
  const [editFolder, setEditFolder] = useState(draft.folder);
  const [editSchedule, setEditSchedule] = useState<InspectionSchedule>(
    draft.inspectionSchedule,
  );
  const [editWhatsapp, setEditWhatsapp] = useState(draft.managerWhatsapp);
  const [editSteps, setEditSteps] = useState<AgentSopStepDraft[]>(draft.steps);
  const [editChecklist, setEditChecklist] = useState(draft.checklist);

  const availableLanguages = Array.from(
    new Set(
      draft.steps.flatMap((step) => Object.keys(step.translationsJson ?? {})),
    ),
  );

  function openManualEdit() {
    setEditTitle(draft.title);
    setEditFolder(draft.folder);
    setEditSchedule(draft.inspectionSchedule);
    setEditWhatsapp(draft.managerWhatsapp);
    setEditSteps(draft.steps.map((s) => ({ ...s })));
    setEditChecklist(draft.checklist.map((c) => ({ ...c })));
    setIsEditingManual(true);
    setShowAiRevisionBox(false);
  }

  function saveManualEdit() {
    const cleanedSteps = editSteps
      .filter((s) => s.title.trim().length > 0)
      .map((s, idx) => ({
        ...s,
        stepNumber: idx + 1,
        title: s.title.trim(),
        instruction: s.instruction.trim(),
      }));

    const cleanedChecklist = editChecklist
      .filter((c) => c.label.trim().length > 0)
      .map((c) => ({ label: c.label.trim(), required: c.required }));

    onUpdateManual({
      ...draft,
      title: editTitle.trim() || draft.title,
      folder: editFolder.trim(),
      inspectionSchedule: editSchedule,
      managerWhatsapp: editWhatsapp.trim(),
      steps: cleanedSteps,
      checklist: cleanedChecklist,
      reviewStatus: "pending",
      lastUpdatedNote: "Edited manually",
    });
    setIsEditingManual(false);
  }

  async function handleSubmitAiRevision() {
    const trimmed = revisionFeedback.trim();
    if (!trimmed || isRevising) return;
    await onRequestAiRevision({
      draft,
      feedback: trimmed,
      applyToGroup: sameArchetypeCount > 1 && applyToGroup,
    });
    setRevisionFeedback("");
    setShowAiRevisionBox(false);
  }

  const scheduleLabel =
    INSPECTION_SCHEDULE_OPTIONS.find(
      (o) => o.value === draft.inspectionSchedule,
    )?.shortLabel ?? "None";

  return (
    <div className="rounded-xl border border-border bg-surface">
      {/* Draft Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-ink px-2 py-0.5 font-mono text-xs font-semibold text-surface">
            QR {draft.index} / {totalCount}
          </span>
          <span className="rounded-md border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] text-ink-muted">
            {draft.archetypeName}
          </span>
          {draft.reviewStatus === "approved" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-action-green">
              <CheckCircle2 className="h-3 w-3" />
              Approved
            </span>
          ) : draft.reviewStatus === "rejected" ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-alert-red">
              <XCircle className="h-3 w-3" />
              Rejected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-700">
              Pending Approval
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowWorkerPreview((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
            showWorkerPreview
              ? "border-utility-blue bg-utility-blue/10 text-utility-blue"
              : "border-border bg-canvas text-ink-muted hover:text-ink"
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>{showWorkerPreview ? "Back to SOP View" : "Worker View"}</span>
        </button>
      </div>

      {draft.lastUpdatedNote ? (
        <div className="flex items-center gap-2 border-b border-border bg-utility-blue/5 px-4 py-2 text-xs text-utility-blue sm:px-5">
          <FastccAgentMark className="h-3.5 w-3.5 shrink-0" />
          <span>Updated: {draft.lastUpdatedNote}</span>
        </div>
      ) : null}

      {/* Main Preview Body */}
      {showWorkerPreview ? (
        <div className="p-4 sm:p-5">
          <div className="mx-auto max-w-sm rounded-2xl border-2 border-ink/20 bg-canvas p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-action-green">
                Worker Mobile Preview (/q/...)
              </span>
              <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                No Login
              </span>
            </div>
            <h4 className="text-base font-semibold text-ink">{draft.title}</h4>
            {draft.folder ? (
              <p className="mt-0.5 text-xs text-ink-muted">{draft.folder}</p>
            ) : null}
            <div className="mt-3 space-y-2">
              {draft.steps.map((step) => {
                const tr =
                  selectedLang !== "default"
                    ? step.translationsJson?.[selectedLang]
                    : undefined;
                return (
                  <div
                    key={step.stepNumber}
                    className="rounded-lg border border-border bg-surface p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {step.stepNumber}. {tr?.title || step.title}
                      </span>
                      {step.isCritical ? (
                        <span className="rounded bg-alert-red/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-alert-red">
                          Critical
                        </span>
                      ) : null}
                    </div>
                    {(tr?.description || step.instruction) ? (
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                        {tr?.description || step.instruction}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {draft.checklist.length > 0 ? (
              <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                <p className="font-mono text-[10px] font-semibold uppercase text-ink-muted">
                  Tap Checklist
                </p>
                {draft.checklist.map((c, idx) => (
                  <div
                    key={`${c.label}-${idx}`}
                    className="flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                  >
                    <span className="h-3.5 w-3.5 rounded border border-ink-muted/40" />
                    <span className="flex-1">{c.label}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : isEditingManual ? (
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Asset / QR Title
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-utility-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Site / Folder
              </label>
              <input
                type="text"
                value={editFolder}
                onChange={(e) => setEditFolder(e.target.value)}
                placeholder="e.g. Delhi Hub"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-utility-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Inspection Schedule
              </label>
              <select
                value={editSchedule}
                onChange={(e) =>
                  setEditSchedule(e.target.value as InspectionSchedule)
                }
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-utility-blue focus:outline-none"
              >
                {INSPECTION_SCHEDULE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                Manager WhatsApp Alert
              </label>
              <input
                type="text"
                value={editWhatsapp}
                onChange={(e) => setEditWhatsapp(e.target.value)}
                placeholder="+919876543210"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-ink focus:border-utility-blue focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                SOP Steps
              </span>
              <button
                type="button"
                onClick={() =>
                  setEditSteps((prev) => [
                    ...prev,
                    {
                      stepNumber: prev.length + 1,
                      title: "",
                      instruction: "",
                      isCritical: false,
                      translationsJson: {},
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-ink hover:bg-canvas-muted"
              >
                <Plus className="h-3 w-3" />
                Add Step
              </button>
            </div>
            <div className="space-y-2">
              {editSteps.map((step, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-border bg-canvas p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-ink-muted">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={step.title}
                      onChange={(e) =>
                        setEditSteps((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, title: e.target.value } : s,
                          ),
                        )
                      }
                      placeholder="Step title"
                      className="flex-1 rounded border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink focus:border-utility-blue focus:outline-none"
                    />
                    <label className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                      <input
                        type="checkbox"
                        checked={step.isCritical}
                        onChange={(e) =>
                          setEditSteps((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? { ...s, isCritical: e.target.checked }
                                : s,
                            ),
                          )
                        }
                      />
                      Critical
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditSteps((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove step"
                      className="text-ink-muted hover:text-alert-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={step.instruction}
                    onChange={(e) =>
                      setEditSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, instruction: e.target.value } : s,
                        ),
                      )
                    }
                    placeholder="Detailed instruction for frontline workers"
                    className="w-full rounded border border-border bg-surface px-2.5 py-1 text-xs text-ink-muted focus:border-utility-blue focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <button
              type="button"
              onClick={() => setIsEditingManual(false)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveManualEdit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-1.5 text-xs font-semibold text-surface hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" />
              Save Changes
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-[200px_1fr]">
          {/* QR Label Preview */}
          <div className="flex flex-col items-center rounded-xl border border-border bg-canvas p-3">
            <QrCodePreview
              value={`https://qrfast.cc/q/draft-${draft.index}`}
              size={140}
              showWatermark={showWatermark}
              theme={draft.labelTheme}
              themeColor={draft.themeColor}
              dotStyle={draft.dotStyle}
              title={draft.title}
              subtitle={`${draft.steps.length} SOP steps`}
              folder={draft.folder}
              shortCode={`DRAFT-${draft.index}`}
              scheduleLabel={
                draft.inspectionSchedule !== "none" ? scheduleLabel : ""
              }
            />
          </div>

          {/* SOP Details */}
          <div className="min-w-0 space-y-4">
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-ink">
                {draft.title}
              </h3>
              {draft.description ? (
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {draft.description}
                </p>
              ) : null}
              <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
                {draft.folder ? (
                  <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-0.5 font-medium text-ink">
                    <Folder className="h-3 w-3 text-utility-blue" />
                    {draft.folder}
                  </span>
                ) : null}
                <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-ink-muted">
                  Schedule: {scheduleLabel}
                </span>
                {draft.managerWhatsapp ? (
                  <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-ink-muted">
                    WhatsApp: {draft.managerWhatsapp}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Language Switcher for SOP Steps */}
            {availableLanguages.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-ink-muted" />
                <button
                  type="button"
                  onClick={() => setSelectedLang("default")}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    selectedLang === "default"
                      ? "bg-ink text-surface"
                      : "border border-border bg-canvas text-ink-muted"
                  }`}
                >
                  Primary
                </button>
                {availableLanguages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSelectedLang(lang)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      selectedLang === lang
                        ? "bg-ink text-surface"
                        : "border border-border bg-canvas text-ink-muted"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Ordered SOP Steps */}
            <div>
              <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                SOP Steps ({draft.steps.length})
              </p>
              <ol className="space-y-2">
                {draft.steps.map((step) => {
                  const tr =
                    selectedLang !== "default"
                      ? step.translationsJson?.[selectedLang]
                      : undefined;
                  return (
                    <li
                      key={step.stepNumber}
                      className="rounded-lg border border-border bg-canvas px-3 py-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {step.stepNumber}. {tr?.title || step.title}
                        </span>
                        {step.isCritical ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-alert-red/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-alert-red">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Critical
                          </span>
                        ) : null}
                      </div>
                      {tr?.description || step.instruction ? (
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          {tr?.description || step.instruction}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Checklist Items */}
            {draft.checklist.length > 0 ? (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <ClipboardList className="h-3.5 w-3.5" />
                  Inspection Checklist ({draft.checklist.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {draft.checklist.map((item, idx) => (
                    <span
                      key={`${item.label}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-canvas-muted px-2 py-1 text-xs text-ink"
                    >
                      <CheckCircle2 className="h-3 w-3 text-action-green" />
                      {item.label}
                      {item.required ? (
                        <span className="font-mono text-[10px] text-alert-red">
                          *
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Ask Agent Revision Box */}
      {showAiRevisionBox ? (
        <div className="border-t border-border bg-canvas px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <FastccAgentMark className="h-3.5 w-3.5 text-utility-blue" />
              Tell the Copilot what to change for QR {draft.index}
            </span>
            <button
              type="button"
              onClick={() => setShowAiRevisionBox(false)}
              className="text-ink-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            rows={2}
            value={revisionFeedback}
            onChange={(e) => setRevisionFeedback(e.target.value)}
            placeholder="e.g. Add a critical step to check hydraulic pressure, and change schedule to daily."
            className="mt-2 w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink focus:border-utility-blue focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {sameArchetypeCount > 1 ? (
              <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  checked={applyToGroup}
                  onChange={(e) => setApplyToGroup(e.target.checked)}
                />
                <span>
                  Apply this change to all{" "}
                  <strong className="text-ink">{sameArchetypeCount}</strong> QRs
                  using &ldquo;{draft.archetypeName}&rdquo;
                </span>
              </label>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={!revisionFeedback.trim() || isRevising}
              onClick={() => void handleSubmitAiRevision()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-utility-blue px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              {isRevising ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Apply AI Revision</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Per-QR Approval Action Bar */}
      {!isEditingManual ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-canvas-muted/50 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAiRevisionBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
            >
              <MessageSquare className="h-3.5 w-3.5 text-utility-blue" />
              <span>Request Changes (AI)</span>
            </button>
            <button
              type="button"
              onClick={openManualEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
            >
              <Edit3 className="h-3.5 w-3.5 text-ink-muted" />
              <span>Edit Inline</span>
            </button>
            <button
              type="button"
              onClick={() => onReject(draft.draftId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-alert-red/30 bg-surface px-3 py-1.5 text-xs font-medium text-alert-red transition-colors hover:bg-alert-red/5"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Reject</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onApproveAndNext(draft.draftId)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              {draft.reviewStatus === "approved"
                ? "Approved • Next QR"
                : "Approve & Next"}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
