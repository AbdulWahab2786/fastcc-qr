"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  AUDIT_DATE_RANGE_OPTIONS,
  resolveLogEquipmentStatus,
  type AuditDateRange,
} from "@/lib/audit-report-export";
import { canExportCsv, isPaidPlan } from "@/lib/billing/constants";
import { sanitizeIpqcPayload } from "@/lib/ipqc-schema";
import type { EquipmentStatus, PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";
import {
  APPROVAL_STATUS_LABELS,
  EQUIPMENT_STATUS_LABELS,
  formatDateTime,
  isIpqcLog,
  type LogApprovalFilter,
} from "@/components/dashboard/types";

interface InspectionsReportsSectionProps {
  qrCodes: QrCodeRow[];
  qrLookup: Map<string, QrCodeRow>;
  logs: InspectionLogRow[];
  visibleLogs: InspectionLogRow[];
  hasIpqcLogs: boolean;
  batchLotOptions: string[];
  productNameOptions: string[];
  activeBatchIpqcLogs: InspectionLogRow[];
  logQrFilter: string;
  auditDateRange: AuditDateRange;
  logStatusFilter: "all" | EquipmentStatus;
  batchLotFilter: string;
  productNameFilter: string;
  approvalFilter: LogApprovalFilter;
  plan: PlanTier;
  exportingAuditKey: string | null;
  exportingIpqcKey: string | null;
  csvUpgradePrompt: boolean;
  onChangeLogQrFilter: (val: string) => void;
  onChangeDateRange: (range: AuditDateRange) => void;
  onChangeLogStatusFilter: (val: "all" | EquipmentStatus) => void;
  onChangeBatchLotFilter: (val: string) => void;
  onChangeProductNameFilter: (val: string) => void;
  onChangeApprovalFilter: (val: LogApprovalFilter) => void;
  onDownloadAuditPdf: () => void;
  onDownloadCsv: () => void;
  onExportBatchIpqcPdf: (mode: "internal" | "customer") => void;
  onOpenDetail: (log: InspectionLogRow) => void;
  onOpenApproval: (log: InspectionLogRow) => void;
}

function LogStatusBadge({ status }: { status: EquipmentStatus }) {
  const label = EQUIPMENT_STATUS_LABELS[status];
  if (status === "faulty") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 text-xs font-semibold text-alert-red">
        {label}
      </span>
    );
  }
  if (status === "maintenance") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2 py-0.5 text-xs font-semibold text-action-green">
      {label}
    </span>
  );
}

export function InspectionsReportsSection({
  qrCodes,
  qrLookup,
  logs,
  visibleLogs,
  hasIpqcLogs,
  batchLotOptions,
  productNameOptions,
  activeBatchIpqcLogs,
  logQrFilter,
  auditDateRange,
  logStatusFilter,
  batchLotFilter,
  productNameFilter,
  approvalFilter,
  plan,
  exportingAuditKey,
  exportingIpqcKey,
  csvUpgradePrompt,
  onChangeLogQrFilter,
  onChangeDateRange,
  onChangeLogStatusFilter,
  onChangeBatchLotFilter,
  onChangeProductNameFilter,
  onChangeApprovalFilter,
  onDownloadAuditPdf,
  onDownloadCsv,
  onExportBatchIpqcPdf,
  onOpenDetail,
  onOpenApproval,
}: InspectionsReportsSectionProps) {
  const isPaid = isPaidPlan(plan);
  const allowCsv = canExportCsv(plan);
  const hasSelectedQr = logQrFilter !== "all" && qrLookup.has(logQrFilter);
  const selectedQrTitle = hasSelectedQr
    ? (qrLookup.get(logQrFilter)?.title ?? "Selected QR")
    : null;

  return (
    <div className="space-y-4">
      {/* Unified Filter & Export Bar */}
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter logs by QR code"
              value={logQrFilter}
              onChange={(e) => onChangeLogQrFilter(e.target.value)}
              className="min-h-9 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-ink outline-none focus:border-utility-blue"
            >
              <option value="all">All QR Codes ({qrCodes.length})</option>
              {qrCodes.map((qr) => (
                <option key={qr.id} value={qr.id}>
                  {qr.title}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-utility-blue" />
              <select
                aria-label="Filter logs by date range"
                value={auditDateRange}
                onChange={(e) =>
                  onChangeDateRange(e.target.value as AuditDateRange)
                }
                className="bg-transparent pr-1 text-xs font-medium text-ink outline-none"
              >
                {AUDIT_DATE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Filter logs by status"
              value={logStatusFilter}
              onChange={(e) =>
                onChangeLogStatusFilter(
                  e.target.value as "all" | EquipmentStatus,
                )
              }
              className="min-h-9 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-ink outline-none focus:border-utility-blue"
            >
              <option value="all">All Statuses</option>
              <option value="ok">OK</option>
              <option value="maintenance">Needs Check</option>
              <option value="faulty">Issue Reported</option>
            </select>

            {hasIpqcLogs ? (
              <>
                <select
                  aria-label="Filter by Batch or Lot number"
                  value={batchLotFilter}
                  onChange={(e) => onChangeBatchLotFilter(e.target.value)}
                  className="min-h-9 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-ink outline-none focus:border-utility-blue"
                >
                  <option value="all">All Batches</option>
                  {batchLotOptions.map((lot) => (
                    <option key={lot} value={lot}>
                      Batch: {lot}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by Product"
                  value={productNameFilter}
                  onChange={(e) => onChangeProductNameFilter(e.target.value)}
                  className="min-h-9 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-ink outline-none focus:border-utility-blue"
                >
                  <option value="all">All Products</option>
                  {productNameOptions.map((name) => (
                    <option key={name} value={name}>
                      Product: {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by Approval Status"
                  value={approvalFilter}
                  onChange={(e) =>
                    onChangeApprovalFilter(e.target.value as LogApprovalFilter)
                  }
                  className="min-h-9 rounded-lg border border-border bg-canvas px-3 text-xs font-medium text-ink outline-none focus:border-utility-blue"
                >
                  <option value="all">All Approvals</option>
                  <option value="pending_approval">Waiting for Approval</option>
                  <option value="accepted">Approved</option>
                  <option value="hold">On Hold</option>
                  <option value="rejected">Rejected</option>
                </select>
              </>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingAuditKey !== null || logs.length === 0}
              onClick={onDownloadAuditPdf}
              title={
                hasSelectedQr
                  ? `Download PDF report for ${selectedQrTitle}`
                  : "Select a specific QR code to download its PDF report"
              }
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportingAuditKey?.endsWith(":pdf") ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-utility-blue" />
              ) : (
                <FileText className="h-3.5 w-3.5 text-utility-blue" />
              )}
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              disabled={isPaid && logs.length === 0}
              onClick={onDownloadCsv}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {allowCsv ? (
                <Download className="h-3.5 w-3.5 text-action-green" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-utility-blue" />
              )}
              <span>Download CSV</span>
              {!allowCsv ? (
                <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                  Pro
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {!hasSelectedQr && logs.length > 0 ? (
          <p className="text-[11px] text-ink-muted">
            Tip: Pick a single QR code from the dropdown above to generate its
            formatted Audit PDF report.
          </p>
        ) : null}
      </div>

      {/* Contextual Batch QC Export Bar */}
      {hasIpqcLogs &&
      (batchLotFilter !== "all" || productNameFilter !== "all") &&
      activeBatchIpqcLogs.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-ink">
            {batchLotFilter !== "all" ? (
              <span className="font-semibold">
                Batch: <span className="font-mono">{batchLotFilter}</span>
              </span>
            ) : null}
            {productNameFilter !== "all" ? (
              <span className="font-semibold">
                Product: {productNameFilter}
              </span>
            ) : null}
            <span className="text-ink-muted">
              ({activeBatchIpqcLogs.length}{" "}
              {activeBatchIpqcLogs.length === 1 ? "check" : "checks"})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingIpqcKey !== null}
              onClick={() => onExportBatchIpqcPdf("internal")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-canvas-muted disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5 text-utility-blue" />
              <span>Internal Summary PDF</span>
            </button>
            <button
              type="button"
              disabled={exportingIpqcKey !== null}
              onClick={() => onExportBatchIpqcPdf("customer")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3 py-1.5 font-semibold text-white hover:opacity-95 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Customer Report PDF</span>
            </button>
          </div>
        </div>
      ) : null}

      {csvUpgradePrompt && !isPaid ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-utility-blue" />
            <span>
              CSV report exports are available on Pro and Business plans.
            </span>
          </div>
          <Link
            href="/pricing"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
          >
            View Plans
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Clean Logs Table */}
      {visibleLogs.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-10 text-center">
          <ClipboardCheck className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-3 text-sm font-semibold text-ink">
            {logs.length === 0
              ? "No worker checks submitted yet"
              : "No checks match your current filters"}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {logs.length === 0
              ? "When workers scan a QR code and submit a check on their phone, entries appear here."
              : "Try widening the date range or clearing the filters above."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-canvas-muted/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-3">Worker</th>
                  <th className="px-4 py-3">QR / Checklist</th>
                  <th className="px-4 py-3">Status &amp; Summary</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleLogs.map((log) => {
                  const qr = qrLookup.get(log.qr_code_id);
                  const isBatchQc = isIpqcLog(log);
                  const ipqcPayload = isBatchQc
                    ? sanitizeIpqcPayload(log.ipqc_payload)
                    : null;
                  const disp = log.disposition ?? "accepted";

                  return (
                    <tr
                      key={log.id}
                      className="transition-colors hover:bg-canvas/60"
                    >
                      <td className="px-4 py-3.5 font-medium text-ink whitespace-nowrap">
                        {log.inspector_name}
                      </td>
                      <td className="px-4 py-3.5">
                        {qr ? (
                          <Link
                            href={`/studio/${qr.short_code}`}
                            className="font-medium text-utility-blue hover:underline"
                          >
                            {qr.title}
                          </Link>
                        ) : (
                          <span className="text-ink-muted">Deleted QR</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isBatchQc && ipqcPayload ? (
                            <>
                              <span
                                className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${
                                  disp === "rejected"
                                    ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                                    : disp === "hold"
                                      ? "border-amber-500/40 bg-amber-500/10 text-amber-800"
                                      : "border-action-green/30 bg-action-green/10 text-action-green"
                                }`}
                              >
                                {APPROVAL_STATUS_LABELS[disp]}
                              </span>
                              {log.batch_lot_no ? (
                                <span className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                  Batch: {log.batch_lot_no}
                                </span>
                              ) : null}
                              {log.approved_by_name ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  {log.approved_by_name}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                                  <Clock className="h-3 w-3" />
                                  Waiting for approval
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <LogStatusBadge
                                status={resolveLogEquipmentStatus(log)}
                              />
                              {log.notes ? (
                                <span className="max-w-xs truncate text-xs text-ink-muted">
                                  {log.notes}
                                </span>
                              ) : null}
                            </>
                          )}
                          {log.is_duplicate_photo ? (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3 text-amber-600" />
                              Repeated Photo
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td
                        suppressHydrationWarning
                        className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-ink-muted"
                      >
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(log)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
                          >
                            <Eye className="h-3.5 w-3.5 text-ink-muted" />
                            <span>View Details</span>
                          </button>
                          {isBatchQc && qr ? (
                            <button
                              type="button"
                              onClick={() => onOpenApproval(log)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                log.disposition === "hold"
                                  ? "bg-amber-500/15 text-amber-900 hover:bg-amber-500/25"
                                  : "bg-utility-blue/10 text-utility-blue hover:bg-utility-blue/20"
                              }`}
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>
                                {log.disposition === "hold"
                                  ? "Release Hold"
                                  : "Review"}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
