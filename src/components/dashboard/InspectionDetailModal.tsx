"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  X,
} from "lucide-react";
import {
  extractSignatureDataUrl,
  formatStepResultsSummary,
  resolveLogEquipmentStatus,
} from "@/lib/audit-report-export";
import { inspectionLink } from "@/lib/inspection-link";
import {
  exportCustomerIpqcPdf,
  exportInternalIpqcPdf,
} from "@/lib/ipqc-report-pdf";
import { sanitizeIpqcPayload } from "@/lib/ipqc-schema";
import type { PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";
import {
  APPROVAL_STATUS_LABELS,
  EQUIPMENT_STATUS_LABELS,
  formatDateTime,
  isIpqcLog,
} from "@/components/dashboard/types";

interface InspectionDetailModalProps {
  log: InspectionLogRow | null;
  qr: QrCodeRow | null;
  plan: PlanTier;
  exportingIpqcKey: string | null;
  onSetExportingIpqcKey: (key: string | null) => void;
  onClose: () => void;
}

export function InspectionDetailModal({
  log,
  qr,
  plan,
  exportingIpqcKey,
  onSetExportingIpqcKey,
  onClose,
}: InspectionDetailModalProps) {
  useEffect(() => {
    if (!log) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [log, onClose]);

  if (!log) return null;

  const status = resolveLogEquipmentStatus(log);
  const signatureUrl = extractSignatureDataUrl(log.step_results);
  const safePhotoUrl = inspectionLink(log);
  const checklistSummary = formatStepResultsSummary(log.step_results);
  const isBatchQc = isIpqcLog(log);
  const ipqcPayload = isBatchQc ? sanitizeIpqcPayload(log.ipqc_payload) : null;
  const disp = log.disposition ?? "accepted";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspection-detail-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2
              id="inspection-detail-title"
              className="text-base font-semibold text-ink"
            >
              Inspection Details
            </h2>
            <p
              suppressHydrationWarning
              className="mt-0.5 text-xs text-ink-muted"
            >
              Checked by <strong className="text-ink">{log.inspector_name}</strong>{" "}
              · {formatDateTime(log.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspection details"
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          {/* QR & Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3.5 py-2.5">
            <div>
              <span className="text-[11px] text-ink-muted">QR / Checklist</span>
              {qr ? (
                <Link
                  href={`/studio/${qr.short_code}`}
                  className="block text-sm font-semibold text-utility-blue hover:underline"
                >
                  {qr.title}
                </Link>
              ) : (
                <span className="block text-sm font-medium text-ink-muted">
                  Deleted QR
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {isBatchQc ? (
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    disp === "rejected"
                      ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                      : disp === "hold"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-800"
                        : "border-action-green/30 bg-action-green/10 text-action-green"
                  }`}
                >
                  {APPROVAL_STATUS_LABELS[disp]}
                </span>
              ) : (
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    status === "faulty"
                      ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                      : status === "maintenance"
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-800"
                        : "border-action-green/30 bg-action-green/10 text-action-green"
                  }`}
                >
                  {EQUIPMENT_STATUS_LABELS[status]}
                </span>
              )}
            </div>
          </div>

          {log.is_duplicate_photo ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                This photo matches a previously submitted inspection photo.
                Please verify it was taken today.
              </span>
            </div>
          ) : null}

          {/* Batch QC info */}
          {isBatchQc && ipqcPayload ? (
            <div className="space-y-2 rounded-lg border border-border bg-canvas p-3.5">
              <div className="flex flex-wrap items-center gap-3 text-ink">
                {log.report_no ? (
                  <span>
                    <span className="text-ink-muted">Report No:</span>{" "}
                    <strong className="font-mono">{log.report_no}</strong>
                  </span>
                ) : null}
                {log.batch_lot_no ? (
                  <span>
                    <span className="text-ink-muted">Batch:</span>{" "}
                    <strong className="font-mono">{log.batch_lot_no}</strong>
                  </span>
                ) : null}
                <span>
                  <span className="text-ink-muted">Rejection:</span>{" "}
                  <strong className="font-mono">
                    {ipqcPayload.summary.rejection_pct.toFixed(1)}%
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {log.approved_by_name ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approved by {log.approved_by_name}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                    <Clock className="h-3.5 w-3.5" />
                    Waiting for supervisor approval
                  </span>
                )}
              </div>
            </div>
          ) : null}

          {/* Notes */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Worker Notes
            </h3>
            <p className="mt-1 rounded-lg border border-border bg-canvas p-3 text-xs leading-relaxed text-ink">
              {log.notes?.trim() || "No notes added."}
            </p>
          </div>

          {/* Checklist / Form Summary */}
          {checklistSummary ? (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Checklist Summary
              </h3>
              <p className="mt-1 rounded-lg border border-border bg-canvas p-3 text-xs leading-relaxed text-ink">
                {checklistSummary}
              </p>
            </div>
          ) : null}

          {/* Photo Proof */}
          {safePhotoUrl ? (
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  Photo Proof
                </h3>
                <a
                  href={safePhotoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-utility-blue hover:underline"
                >
                  Open full size
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="mt-1.5 overflow-hidden rounded-lg border border-border bg-canvas p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safePhotoUrl}
                  alt={`Inspection photo by ${log.inspector_name}`}
                  className="max-h-60 w-full rounded object-contain"
                />
              </div>
            </div>
          ) : null}

          {/* Digital Signature */}
          {signatureUrl ? (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Worker Signature
              </h3>
              <div className="mt-1.5 flex items-center justify-center rounded-lg border border-border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signatureUrl}
                  alt={`Signature of ${log.inspector_name}`}
                  className="max-h-32 w-full object-contain"
                />
              </div>
            </div>
          ) : null}

          {/* Batch PDF shortcuts */}
          {isBatchQc && qr ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <button
                type="button"
                disabled={exportingIpqcKey !== null}
                onClick={async () => {
                  onSetExportingIpqcKey(`int:${log.id}`);
                  try {
                    await exportInternalIpqcPdf(qr, log, plan);
                  } finally {
                    onSetExportingIpqcKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-canvas-muted disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-ink-muted" />
                <span>Internal QC PDF</span>
              </button>
              <button
                type="button"
                disabled={exportingIpqcKey !== null}
                onClick={async () => {
                  onSetExportingIpqcKey(`cust:${log.id}`);
                  try {
                    await exportCustomerIpqcPdf(qr, log, plan);
                  } finally {
                    onSetExportingIpqcKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-action-green/30 bg-action-green/10 px-3 py-1.5 font-semibold text-action-green hover:bg-action-green/20 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Customer PDF</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
