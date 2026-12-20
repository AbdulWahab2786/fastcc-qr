"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { SignaturePad } from "@/components/SignaturePad";
import { inspectionLink } from "@/lib/inspection-link";
import {
  extractIpqcConfig,
  sanitizeIpqcPayload,
} from "@/lib/ipqc-schema";
import type { EquipmentStatus, IpqcDisposition } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

interface IpqcApprovalModalProps {
  qr: QrCodeRow | null;
  log: InspectionLogRow;
  defaultApproverName?: string;
  onClose: () => void;
  onApproved: (
    updatedLog: InspectionLogRow,
    currentStatus: EquipmentStatus,
  ) => void;
}

const DISPOSITION_OPTIONS: Array<{
  value: IpqcDisposition;
  label: string;
  description: string;
}> = [
  {
    value: "accepted",
    label: "Accepted / Release",
    description: "Lot conforms to spec; sets equipment status to OK.",
  },
  {
    value: "hold",
    label: "Hold",
    description: "Quarantine lot pending containment or reinspection.",
  },
  {
    value: "rejected",
    label: "Rejected",
    description: "Scrap or return lot; flags equipment as Faulty.",
  },
];

export function IpqcApprovalModal({
  qr,
  log,
  defaultApproverName = "",
  onClose,
  onApproved,
}: IpqcApprovalModalProps) {
  const payload = sanitizeIpqcPayload(log.ipqc_payload);
  const ipqcConfig = qr ? extractIpqcConfig(qr.config_json) : null;
  const masterPhotoUrl =
    payload.photo_meta.master_sample_photo_url ||
    ipqcConfig?.ipqc_specs.master_sample_photo_url ||
    "";
  const actualPhotoUrl = inspectionLink(log);

  const initialDisposition: IpqcDisposition =
    log.disposition === "hold" ||
    log.disposition === "rejected" ||
    log.disposition === "accepted"
      ? log.disposition
      : "accepted";

  const [disposition, setDisposition] =
    useState<IpqcDisposition>(initialDisposition);
  const [approvedByName, setApprovedByName] = useState(
    log.approved_by_name?.trim() || defaultApproverName,
  );
  const [reinspectionResult, setReinspectionResult] = useState(
    payload.remarks.reinspection_result || "",
  );
  const [approvedSignatureData, setApprovedSignatureData] = useState<
    string | null
  >(log.approved_signature_data || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ngDefects = payload.visual_defects.filter((d) => d.status === "ng");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!approvedByName.trim()) {
      setError("Please enter the QA Manager / Approver name.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/inspections/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logId: log.id,
          disposition,
          approvedByName: approvedByName.trim(),
          approvedSignatureData,
          reinspectionResult: reinspectionResult.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        log?: InspectionLogRow;
        current_status?: EquipmentStatus;
        error?: string;
      };

      if (!res.ok || !data.log) {
        throw new Error(data.error || "Failed to submit QA approval.");
      }

      onApproved(data.log, data.current_status ?? "ok");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save QA approval.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ipqc-approval-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 sm:p-5"
    >
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-surface shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-surface px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-utility-blue/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-utility-blue">
                <ShieldCheck className="h-3.5 w-3.5" />
                2nd-Tier QA Approval
              </span>
              {log.report_no ? (
                <span className="font-mono text-xs font-semibold text-ink">
                  {log.report_no}
                </span>
              ) : null}
              {log.batch_lot_no ? (
                <span className="rounded bg-canvas-muted px-2 py-0.5 font-mono text-xs text-ink-muted">
                  Lot: {log.batch_lot_no}
                </span>
              ) : null}
            </div>
            <h2
              id="ipqc-approval-modal-title"
              className="mt-1 text-base font-semibold text-ink"
            >
              {qr?.title ?? "IPQC Inspection Review"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QA approval modal"
            className="rounded-lg border border-border p-1.5 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-border bg-canvas p-3">
              <div className="text-[11px] font-medium text-ink-muted">
                Inspected Pcs
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ink">
                {payload.summary.inspected_pcs}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-canvas p-3">
              <div className="text-[11px] font-medium text-ink-muted">
                Accepted Pcs
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-action-green">
                {payload.summary.accepted_pcs}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-canvas p-3">
              <div className="text-[11px] font-medium text-ink-muted">
                Rejected Pcs
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-alert-red">
                {payload.summary.rejected_pcs}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-canvas p-3">
              <div className="text-[11px] font-medium text-ink-muted">
                Rejection %
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-ink">
                {payload.summary.rejection_pct.toFixed(2)}%
              </div>
            </div>
          </div>

          {/* Production Context */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-border bg-canvas/60 p-3.5 text-xs sm:grid-cols-3">
            <div>
              <span className="text-ink-muted">Inspector: </span>
              <span className="font-medium text-ink">{log.inspector_name}</span>
            </div>
            <div>
              <span className="text-ink-muted">Shift: </span>
              <span className="font-medium text-ink">
                {payload.production.shift}
              </span>
            </div>
            <div>
              <span className="text-ink-muted">Machine/Mould: </span>
              <span className="font-medium text-ink">
                {payload.production.machine_mould_no || "-"}
              </span>
            </div>
            <div>
              <span className="text-ink-muted">Actual Weight: </span>
              <span className="font-mono font-medium text-ink">
                {payload.production.actual_weight_g !== null
                  ? `${payload.production.actual_weight_g} g`
                  : "-"}
              </span>
            </div>
            <div>
              <span className="text-ink-muted">Cavities: </span>
              <span className="font-medium text-ink">
                {payload.production.cavity_nos || "-"}
              </span>
            </div>
            <div>
              <span className="text-ink-muted">Held Qty: </span>
              <span
                className={`font-mono font-semibold ${
                  payload.remarks.held_qty > 0
                    ? "text-alert-red"
                    : "text-ink"
                }`}
              >
                {payload.remarks.held_qty} pcs
              </span>
            </div>
          </div>

          {/* Visual Defects */}
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Visual Moulding Defects
            </h3>
            {ngDefects.length === 0 ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-action-green">
                <CheckCircle2 className="h-3.5 w-3.5" />
                No NG visual defects reported.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {ngDefects.map((defect) => (
                  <div
                    key={defect.name}
                    className="flex items-center justify-between rounded-lg border border-alert-red/20 bg-alert-red/5 px-3 py-1.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-alert-red">
                        {defect.name}
                      </span>
                      {defect.observation ? (
                        <span className="ml-2 text-ink-muted">
                          — {defect.observation}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono font-semibold text-alert-red">
                      {defect.affected_pcs} pcs
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Dimensions & Fitment */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Dimensional Inspection ({payload.dimensions.length})
              </h3>
              {payload.dimensions.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">No dimensions recorded.</p>
              ) : (
                <div className="mt-2 space-y-1.5 text-xs">
                  {payload.dimensions.map((d, idx) => (
                    <div
                      key={`${d.drawing_ref}-${idx}`}
                      className="flex items-center justify-between border-b border-border/60 pb-1 last:border-b-0"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-ink">
                          {d.drawing_ref}
                        </div>
                        <div className="font-mono text-[11px] text-ink-muted">
                          {d.s1 || "-"} / {d.s2 || "-"} / {d.s3 || "-"}
                        </div>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          d.status === "ng"
                            ? "bg-alert-red/10 text-alert-red"
                            : d.status === "ok"
                              ? "bg-action-green/10 text-action-green"
                              : "bg-canvas-muted text-ink-muted"
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Fitment / Gauge Checks ({payload.fitment_checks.length})
              </h3>
              {payload.fitment_checks.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  No fitment checks recorded.
                </p>
              ) : (
                <div className="mt-2 space-y-1.5 text-xs">
                  {payload.fitment_checks.map((f, idx) => (
                    <div
                      key={`${f.check_fixture_id}-${idx}`}
                      className="flex items-center justify-between border-b border-border/60 pb-1 last:border-b-0"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-ink">
                          {f.check_fixture_id}
                        </div>
                        <div className="truncate text-[11px] text-ink-muted">
                          {f.observation || f.acceptance_criteria}
                        </div>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          f.status === "ng"
                            ? "bg-alert-red/10 text-alert-red"
                            : f.status === "ok"
                              ? "bg-action-green/10 text-action-green"
                              : "bg-canvas-muted text-ink-muted"
                        }`}
                      >
                        {f.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Side-by-side Master vs Actual Photo */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-canvas p-3">
              <div className="mb-2 text-xs font-semibold text-ink">
                Approved Master Sample
              </div>
              {masterPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={masterPhotoUrl}
                  alt="Approved master sample"
                  className="h-40 w-full rounded-lg border border-border bg-white object-contain"
                />
              ) : (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-white text-xs text-ink-muted">
                  No master sample photo
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-canvas p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Actual Production Photo
                </span>
                {log.is_duplicate_photo ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    <AlertTriangle className="h-3 w-3 text-amber-600" />
                    Duplicate Photo Flagged
                  </span>
                ) : null}
              </div>
              {actualPhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={actualPhotoUrl}
                  alt="Actual production sample"
                  className="h-40 w-full rounded-lg border border-border bg-white object-contain"
                />
              ) : (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-white text-xs text-ink-muted">
                  No production photo attached
                </div>
              )}
            </div>
          </div>

          {/* Line Remarks */}
          {payload.remarks.observation_action_taken || log.notes ? (
            <div className="rounded-xl border border-border bg-canvas/70 p-3 text-xs">
              <span className="font-semibold text-ink">
                Line Observation / Action Taken:{" "}
              </span>
              <span className="text-ink-muted">
                {payload.remarks.observation_action_taken || log.notes}
              </span>
            </div>
          ) : null}

          {/* 2nd-Tier QA Approval Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-xl border border-utility-blue/30 bg-utility-blue/5 p-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-ink">
                QA Manager Disposition &amp; Sign-Off
              </h3>
              <p className="text-xs text-ink-muted">
                Updating disposition syncs the parent machine status badge
                automatically.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {DISPOSITION_OPTIONS.map((opt) => {
                const selected = disposition === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDisposition(opt.value)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      selected
                        ? "border-utility-blue bg-white ring-2 ring-utility-blue/20"
                        : "border-border bg-white/70 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-semibold text-ink">
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ipqc-approved-by-name"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  Approved by (QA Manager Name) *
                </label>
                <input
                  id="ipqc-approved-by-name"
                  type="text"
                  required
                  value={approvedByName}
                  onChange={(e) => setApprovedByName(e.target.value)}
                  placeholder="e.g. Rajesh Sharma (QA Head)"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-xs text-ink focus:border-utility-blue focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ipqc-reinspection-result"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  Reinspection Result (Optional)
                </label>
                <input
                  id="ipqc-reinspection-result"
                  type="text"
                  value={reinspectionResult}
                  onChange={(e) => setReinspectionResult(e.target.value)}
                  placeholder="e.g. 100% sorted, 0 defects found"
                  className="w-full rounded-lg border border-border bg-white px-3 py-2 text-xs text-ink focus:border-utility-blue focus:outline-none"
                />
              </div>
            </div>

            <div>
              <SignaturePad
                height={120}
                onChange={setApprovedSignatureData}
                labels={{
                  title: "QA Manager Digital Signature",
                  signed: "Signed",
                  clear: "Clear",
                  hint: "Sign above to authorise disposition",
                }}
              />
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-lg border border-alert-red/30 bg-alert-red/10 px-3 py-2 text-xs font-medium text-alert-red"
              >
                {error}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border border-border bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-canvas-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>
                  {log.disposition === "hold" && disposition === "accepted"
                    ? "Release Hold & Approve"
                    : "Save QA Approval"}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
