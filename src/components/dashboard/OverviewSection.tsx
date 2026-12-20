"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Flame,
  Loader2,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  Truck,
  Utensils,
  Zap,
} from "lucide-react";
import { FREE_QR_LIMIT, isPaidPlan } from "@/lib/billing/constants";
import {
  INDUSTRY_TEMPLATES,
  type IndustryTemplate,
} from "@/lib/industry-templates";
import { getScheduleStatus } from "@/lib/inspection-schedule";
import type { PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";
import {
  isIpqcLog,
  type DashboardSection,
  type LogApprovalFilter,
  type QrStatusFilter,
} from "@/components/dashboard/types";

interface OverviewSectionProps {
  qrCodes: QrCodeRow[];
  logs: InspectionLogRow[];
  plan: PlanTier;
  nowMs: number;
  launchingTemplateId: string | null;
  onQuickLaunchTemplate: (template: IndustryTemplate) => void;
  onNavigate: (
    section: DashboardSection,
    opts?: {
      statusFilter?: QrStatusFilter;
      approvalFilter?: LogApprovalFilter;
    },
  ) => void;
  onOpenTemplates: () => void;
}

const TEMPLATE_ICONS: Record<string, typeof Utensils> = {
  "fssai-kitchen-cleaning": Utensils,
  "dg-set-daily-check": Zap,
  "fire-extinguisher-audit": Flame,
  "warehouse-forklift-check": Truck,
};

export function OverviewSection({
  qrCodes,
  logs,
  plan,
  nowMs,
  launchingTemplateId,
  onQuickLaunchTemplate,
  onNavigate,
  onOpenTemplates,
}: OverviewSectionProps) {
  const isPaid = isPaidPlan(plan);
  const totalScans = qrCodes.reduce((sum, qr) => sum + (qr.scan_count ?? 0), 0);

  const faultyCount = qrCodes.filter(
    (qr) => (qr.current_status ?? "ok") === "faulty",
  ).length;
  const overdueCount = qrCodes.filter(
    (qr) => getScheduleStatus(qr, nowMs).isOverdue,
  ).length;
  const pendingApprovalCount = logs.filter(
    (log) => isIpqcLog(log) && !log.approved_at,
  ).length;
  const duplicatePhotoCount = logs.filter((log) => log.is_duplicate_photo).length;
  const openIssuesCount = faultyCount + overdueCount + pendingApprovalCount;

  const firstQrShortCode = qrCodes[0]?.short_code ?? null;

  return (
    <div className="space-y-6">
      {/* Visual 4-Step Workflow Flowchart */}
      <section aria-labelledby="workflow-steps-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2
            id="workflow-steps-heading"
            className="text-sm font-semibold text-ink"
          >
            How It Works — Your Daily Flow
          </h2>
          <span className="text-xs text-ink-muted">
            Click any step to jump right in
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {/* Step 1: Create */}
          <button
            type="button"
            onClick={onOpenTemplates}
            className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-action-green"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-action-green/10 font-mono text-xs font-bold text-action-green">
                  1
                </span>
                <QrCode className="h-4 w-4 text-ink-muted group-hover:text-action-green" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-ink">
                Create QR
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                {qrCodes.length === 0
                  ? "Start with a template or custom form."
                  : `${qrCodes.length} ${qrCodes.length === 1 ? "QR code" : "QR codes"} ready to use.`}
              </p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-action-green">
              {qrCodes.length === 0 ? "Pick a template" : "Add another QR"}
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Step 2: Print & Paste */}
          <button
            type="button"
            onClick={() => onNavigate("qrs")}
            className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-utility-blue"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-utility-blue/10 font-mono text-xs font-bold text-utility-blue">
                  2
                </span>
                <Printer className="h-4 w-4 text-ink-muted group-hover:text-utility-blue" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-ink">
                Print &amp; Paste
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                Customize labels in Studio or print A4 sticker sheets.
              </p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-utility-blue">
              Open QR Codes
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Step 3: Workers Scan */}
          {firstQrShortCode ? (
            <Link
              href={`/q/${firstQrShortCode}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-ink"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-canvas-muted font-mono text-xs font-bold text-ink">
                    3
                  </span>
                  <ScanLine className="h-4 w-4 text-ink-muted group-hover:text-ink" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-ink">
                  Workers Scan
                </h3>
                <p className="mt-1 text-xs text-ink-muted">
                  {totalScans} {totalScans === 1 ? "scan" : "scans"} collected.
                  No app download needed.
                </p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ink">
                Preview worker view
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          ) : (
            <div className="flex flex-col justify-between rounded-xl border border-dashed border-border bg-canvas p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-canvas-muted font-mono text-xs font-bold text-ink-muted">
                    3
                  </span>
                  <ScanLine className="h-4 w-4 text-ink-muted/70" />
                </div>
                <h3 className="mt-3 text-sm font-semibold text-ink">
                  Workers Scan
                </h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Once printed, staff scan with any phone camera.
                </p>
              </div>
              <span className="mt-3 text-xs text-ink-muted">
                Waiting for first QR
              </span>
            </div>
          )}

          {/* Step 4: Review & Export */}
          <button
            type="button"
            onClick={() => onNavigate("reports")}
            className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-action-green"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-action-green/10 font-mono text-xs font-bold text-action-green">
                  4
                </span>
                <ClipboardCheck className="h-4 w-4 text-ink-muted group-hover:text-action-green" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-ink">
                Review &amp; Export
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                {logs.length} {logs.length === 1 ? "check" : "checks"} logged.
                Download PDF or CSV reports.
              </p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-action-green">
              Open Reports
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Needs Attention Queue */}
      <section
        aria-labelledby="attention-heading"
        className="rounded-xl border border-border bg-surface p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="attention-heading"
              className="text-sm font-semibold text-ink"
            >
              Needs Attention
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Issues, overdue checks, and pending approvals in one place.
            </p>
          </div>
          {openIssuesCount === 0 && duplicatePhotoCount === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-action-green/30 bg-action-green/10 px-2.5 py-1 text-xs font-semibold text-action-green">
              <CheckCircle2 className="h-3.5 w-3.5" />
              All caught up
            </span>
          ) : null}
        </div>

        {openIssuesCount === 0 && duplicatePhotoCount === 0 ? (
          <p className="mt-4 rounded-lg border border-border bg-canvas px-4 py-3 text-xs text-ink-muted">
            {qrCodes.length === 0
              ? "Create your first QR code below to start tracking inspections."
              : "No faulty equipment, overdue checks, or pending approvals right now."}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {faultyCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate("qrs", { statusFilter: "faulty" })}
                className="flex items-center justify-between rounded-lg border border-alert-red/30 bg-alert-red/5 p-3.5 text-left transition-colors hover:bg-alert-red/10"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-alert-red" />
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {faultyCount}{" "}
                      {faultyCount === 1 ? "issue reported" : "issues reported"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      View affected QR codes
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-alert-red" />
              </button>
            ) : null}

            {overdueCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate("qrs", { statusFilter: "overdue" })}
                className="flex items-center justify-between rounded-lg border border-alert-red/30 bg-alert-red/5 p-3.5 text-left transition-colors hover:bg-alert-red/10"
              >
                <div className="flex items-center gap-3">
                  <Clock className="h-5 w-5 shrink-0 text-alert-red" />
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {overdueCount}{" "}
                      {overdueCount === 1 ? "overdue check" : "overdue checks"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Missed scheduled inspection
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-alert-red" />
              </button>
            ) : null}

            {pendingApprovalCount > 0 ? (
              <button
                type="button"
                onClick={() =>
                  onNavigate("reports", { approvalFilter: "pending_approval" })
                }
                className="flex items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-left transition-colors hover:bg-amber-500/15"
              >
                <div className="flex items-center gap-3">
                  <ClipboardCheck className="h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {pendingApprovalCount} waiting for approval
                    </p>
                    <p className="text-xs text-ink-muted">
                      Review &amp; sign off checks
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-amber-800" />
              </button>
            ) : null}

            {duplicatePhotoCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate("reports")}
                className="flex items-center justify-between rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-left transition-colors hover:bg-amber-500/15"
              >
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {duplicatePhotoCount} repeated{" "}
                      {duplicatePhotoCount === 1 ? "photo" : "photos"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Check flagged submissions
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-amber-800" />
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* 4 Summary Metrics */}
      <section
        aria-label="Summary numbers"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Total QR Codes</span>
            <QrCode className="h-4 w-4" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {qrCodes.length}
            {!isPaid ? (
              <span className="ml-1.5 text-sm font-normal text-ink-muted">
                / {FREE_QR_LIMIT}
              </span>
            ) : null}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Total Scans</span>
            <ScanLine className="h-4 w-4 text-action-green" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {totalScans}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Checks Logged</span>
            <ClipboardCheck className="h-4 w-4 text-utility-blue" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {logs.length}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Open Issues</span>
            <AlertTriangle
              className={`h-4 w-4 ${
                openIssuesCount > 0 ? "text-alert-red" : "text-ink-muted"
              }`}
            />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {openIssuesCount}
          </p>
        </div>
      </section>

      {/* Starter Templates — shown automatically only when workspace has 0 QRs */}
      {qrCodes.length === 0 ? (
        <section
          aria-labelledby="starter-templates-heading"
          className="rounded-xl border border-border bg-surface p-5 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="starter-templates-heading"
                className="text-base font-semibold text-ink"
              >
                Start With a Ready-Made Template
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Pick a common checklist below to create your first live QR code
                in one click.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas-muted"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Blank QR
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRY_TEMPLATES.map((template) => {
              const Icon = TEMPLATE_ICONS[template.id] ?? QrCode;
              const isLaunching = launchingTemplateId === template.id;
              return (
                <div
                  key={template.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-canvas p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                        {template.category}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-ink">
                      {template.title}
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      {template.steps.length} steps · {template.checklist.length}{" "}
                      checks
                    </p>
                  </div>

                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={launchingTemplateId !== null}
                      onClick={() => onQuickLaunchTemplate(template)}
                      className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-action-green px-3 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                    >
                      {isLaunching ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Creating...
                        </>
                      ) : (
                        <>
                          Create QR
                          <ArrowRight className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                    <Link
                      href={`/?template=${template.id}`}
                      className="inline-flex min-h-8 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                    >
                      Customize first
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
