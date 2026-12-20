"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  Loader2,
  Lock,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Printer,
  QrCode,
  Trash2,
  X,
} from "lucide-react";
import { canUseA4BulkPrint } from "@/lib/billing/constants";
import { getScheduleStatus } from "@/lib/inspection-schedule";
import { isIpqcConfig } from "@/lib/ipqc-schema";
import {
  getQrFolder,
  getQrIpqcMeta,
  UNASSIGNED_FOLDER,
} from "@/lib/qr-utils";
import type { EquipmentStatus, PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";
import {
  EQUIPMENT_STATUS_LABELS,
  formatDateTime,
  formatShortDate,
  getQrTypeDisplayLabel,
  type QrStatusFilter,
} from "@/components/dashboard/types";

interface QrCodesSectionProps {
  qrCodes: QrCodeRow[];
  filteredQrCodes: QrCodeRow[];
  folderOptions: Array<{ name: string; count: number }>;
  statusCounts: Record<QrStatusFilter, number>;
  folderFilter: string;
  statusFilter: QrStatusFilter;
  selectedIds: Set<string>;
  selectedQrs: QrCodeRow[];
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  logSummaryByQrId: Map<string, { count: number; latest: InspectionLogRow }>;
  plan: PlanTier;
  nowMs: number;
  copiedCode: string | null;
  deletingId: string | null;
  togglingPauseId: string | null;
  togglingMachineModeId: string | null;
  exportingAuditKey: string | null;
  bulkPrintUpgradePrompt: boolean;
  onApplyFilters: (nextFolder: string, nextStatus: QrStatusFilter) => void;
  onToggleSelectAll: () => void;
  onToggleSelectOne: (id: string) => void;
  onClearSelection: () => void;
  onOpenBulkPrint: () => void;
  onSetBulkPrintUpgradePrompt: (open: boolean) => void;
  onCopyLink: (shortCode: string) => void;
  onDeleteQr: (qr: QrCodeRow) => void;
  onToggleProductionPaused: (qr: QrCodeRow) => void;
  onToggleMachineMode: (qr: QrCodeRow) => void;
  onViewLogsForQr: (qrId: string) => void;
  onExportSinglePdf: (qr: QrCodeRow) => void;
  onOpenTemplates: () => void;
}

function StatusBadge({ status }: { status: EquipmentStatus }) {
  const label = EQUIPMENT_STATUS_LABELS[status];
  if (status === "faulty") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 text-xs font-semibold text-alert-red">
        <span className="h-1.5 w-1.5 rounded-full bg-alert-red" />
        {label}
      </span>
    );
  }
  if (status === "maintenance") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-action-green/30 bg-action-green/10 px-2 py-0.5 text-xs font-semibold text-action-green">
      <span className="h-1.5 w-1.5 rounded-full bg-action-green" />
      {label}
    </span>
  );
}

export function QrCodesSection({
  qrCodes,
  filteredQrCodes,
  folderOptions,
  statusCounts,
  folderFilter,
  statusFilter,
  selectedIds,
  selectedQrs,
  allVisibleSelected,
  someVisibleSelected,
  logSummaryByQrId,
  plan,
  nowMs,
  copiedCode,
  deletingId,
  togglingPauseId,
  togglingMachineModeId,
  exportingAuditKey,
  bulkPrintUpgradePrompt,
  onApplyFilters,
  onToggleSelectAll,
  onToggleSelectOne,
  onClearSelection,
  onOpenBulkPrint,
  onSetBulkPrintUpgradePrompt,
  onCopyLink,
  onDeleteQr,
  onToggleProductionPaused,
  onToggleMachineMode,
  onViewLogsForQr,
  onExportSinglePdf,
  onOpenTemplates,
}: QrCodesSectionProps) {
  const allowA4Print = canUseA4BulkPrint(plan);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const [openMenuQrId, setOpenMenuQrId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  useEffect(() => {
    if (!openMenuQrId) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuQrId(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenuQrId(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuQrId]);

  if (qrCodes.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-10 text-center">
        <QrCode className="mx-auto h-9 w-9 text-ink-muted" />
        <h2 className="mt-3 text-base font-semibold text-ink">
          No QR codes yet
        </h2>
        <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">
          Create your first QR checklist using a ready-made template or build
          one from scratch.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onOpenTemplates}
            className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" />
            Choose a Template
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-canvas-muted"
          >
            Create Custom QR
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${selectedQrs.length > 0 ? "pb-20" : ""}`}>
      {/* Clean Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5">
            <Folder className="h-3.5 w-3.5 shrink-0 text-utility-blue" />
            <select
              aria-label="Filter QR codes by location folder"
              value={folderFilter}
              onChange={(e) => onApplyFilters(e.target.value, statusFilter)}
              className="bg-transparent pr-1 text-xs font-medium text-ink outline-none"
            >
              <option value="all">All Locations ({qrCodes.length})</option>
              {folderOptions.map((folder) => (
                <option key={folder.name} value={folder.name}>
                  {folder.name} ({folder.count})
                </option>
              ))}
            </select>
          </div>

          <div
            role="group"
            aria-label="Filter QR codes by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "faulty", label: "Issues" },
                { id: "overdue", label: "Overdue" },
                { id: "maintenance", label: "Needs Check" },
                { id: "ok", label: "OK" },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.id;
              const count = statusCounts[pill.id];
              const activeClasses =
                pill.id === "faulty" || pill.id === "overdue"
                  ? "border-alert-red bg-alert-red text-white"
                  : pill.id === "maintenance"
                    ? "border-amber-500 bg-amber-500 text-white"
                    : pill.id === "ok"
                      ? "border-action-green bg-action-green text-white"
                      : "border-ink bg-ink text-white";

              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => onApplyFilters(folderFilter, pill.id)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? activeClasses
                      : (pill.id === "overdue" || pill.id === "faulty") &&
                          count > 0
                        ? "border-alert-red/40 bg-alert-red/5 text-alert-red hover:bg-alert-red/10"
                        : "border-border bg-surface text-ink-muted hover:bg-canvas-muted hover:text-ink"
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    suppressHydrationWarning
                    className="font-mono text-[11px] opacity-80"
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={allowA4Print && selectedQrs.length === 0}
          title={
            !allowA4Print
              ? "Upgrade to Pro to print A4 sticker sheets"
              : selectedQrs.length === 0
                ? "Select 1 or more QR codes below to print stickers"
                : "Print A4 sticker sheets for selected QR codes"
          }
          onClick={() => {
            if (!allowA4Print) {
              onSetBulkPrintUpgradePrompt(true);
              return;
            }
            if (selectedQrs.length === 0) return;
            onOpenBulkPrint();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          {allowA4Print ? (
            <Printer className="h-3.5 w-3.5 text-action-green" />
          ) : (
            <Lock className="h-3.5 w-3.5 text-utility-blue" />
          )}
          <span>
            Print Stickers (A4)
            {selectedQrs.length > 0 ? ` · ${selectedQrs.length}` : ""}
          </span>
          {!allowA4Print ? (
            <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
              Pro
            </span>
          ) : null}
        </button>
      </div>

      {bulkPrintUpgradePrompt && !allowA4Print ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-utility-blue" />
            <span>
              A4 bulk sticker printing is available on Pro and Business plans.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/pricing"
              className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
            >
              <span>View Plans</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => onSetBulkPrintUpgradePrompt(false)}
              aria-label="Dismiss upgrade prompt"
              className="rounded p-1 text-ink-muted hover:bg-canvas-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Table */}
      {filteredQrCodes.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-8 text-center">
          <p className="text-sm font-medium text-ink">
            No QR codes match your current filter.
          </p>
          <button
            type="button"
            onClick={() => onApplyFilters("all", "all")}
            className="mt-3 inline-flex items-center rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas-muted"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-canvas-muted/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="w-10 px-4 py-3">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={onToggleSelectAll}
                      aria-label="Select all visible QR codes"
                      className="h-4 w-4 cursor-pointer rounded border-border accent-action-green"
                    />
                  </th>
                  <th className="px-4 py-3">Name &amp; Location</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Activity</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredQrCodes.map((qr) => {
                  const isCopied = copiedCode === qr.short_code;
                  const isDeleting = deletingId === qr.id;
                  const isSelected = selectedIds.has(qr.id);
                  const scheduleStatus = getScheduleStatus(qr, nowMs);
                  const folder = getQrFolder(qr);
                  const summary = logSummaryByQrId.get(qr.id);
                  const logCount = summary?.count ?? 0;
                  const lastBy =
                    summary?.latest.inspector_name ??
                    qr.last_scanned_by ??
                    null;
                  const scanCount = qr.scan_count ?? 0;
                  const isMenuOpen = openMenuQrId === qr.id;
                  const isIpqc = isIpqcConfig(qr.config_json);
                  const machineModeOn = isIpqc
                    ? getQrIpqcMeta(qr).machine_mode
                    : false;

                  return (
                    <tr
                      key={qr.id}
                      className={`transition-colors hover:bg-canvas/60 ${
                        isSelected ? "bg-action-green/[0.04]" : ""
                      }`}
                    >
                      <td className="w-10 px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelectOne(qr.id)}
                          aria-label={`Select ${qr.title}`}
                          className="h-4 w-4 cursor-pointer rounded border-border accent-action-green"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">
                            {qr.title}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${
                              folder === UNASSIGNED_FOLDER
                                ? "border-border bg-canvas text-ink-muted"
                                : "border-utility-blue/25 bg-utility-blue/5 text-ink"
                            }`}
                          >
                            <Folder
                              className={`h-3 w-3 ${
                                folder === UNASSIGNED_FOLDER
                                  ? "text-ink-muted/70"
                                  : "text-utility-blue"
                              }`}
                            />
                            {folder}
                          </span>
                          {scheduleStatus.schedule !== "none" ? (
                            <span
                              suppressHydrationWarning
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                                scheduleStatus.isPaused
                                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800"
                                  : scheduleStatus.isOverdue
                                    ? "border-alert-red/40 bg-alert-red/10 font-semibold text-alert-red"
                                    : "border-action-green/25 bg-action-green/5 text-action-green"
                              }`}
                            >
                              {scheduleStatus.isPaused ? (
                                <Pause className="h-3 w-3" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                              {scheduleStatus.isPaused
                                ? `${scheduleStatus.scheduleLabel} · Paused`
                                : scheduleStatus.isOverdue
                                  ? `Overdue · ${scheduleStatus.scheduleLabel}`
                                  : scheduleStatus.scheduleLabel}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
                          <span className="font-mono text-[11px]">
                            ID: {qr.short_code}
                          </span>
                          {qr.description ? (
                            <span className="max-w-xs truncate">
                              · {qr.description}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={qr.current_status ?? "ok"} />
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-md border border-border bg-canvas-muted px-2 py-0.5 text-xs font-medium text-ink-muted">
                          {getQrTypeDisplayLabel(qr.type, qr.category)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs font-semibold text-ink">
                            {scanCount} {scanCount === 1 ? "scan" : "scans"}
                          </span>
                          {lastBy ? (
                            <span className="text-[11px] text-ink-muted">
                              Last: {lastBy}
                            </span>
                          ) : null}
                          {qr.last_scanned_at ? (
                            <span
                              suppressHydrationWarning
                              className="text-[10px] text-ink-muted"
                            >
                              {formatDateTime(qr.last_scanned_at)}
                            </span>
                          ) : null}
                          {logCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => onViewLogsForQr(qr.id)}
                              className="mt-0.5 w-fit text-[11px] font-semibold text-utility-blue hover:underline"
                            >
                              View {logCount} {logCount === 1 ? "log" : "logs"} →
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-ink-muted">
                        {formatShortDate(qr.created_at)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div
                          ref={isMenuOpen ? menuContainerRef : undefined}
                          className="relative inline-flex items-center justify-end gap-1.5"
                        >
                          <Link
                            href={`/studio/${qr.short_code}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
                          >
                            <Printer className="h-3.5 w-3.5 text-utility-blue" />
                            <span>Edit &amp; Print</span>
                          </Link>

                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuQrId((prev) =>
                                prev === qr.id ? null : qr.id,
                              )
                            }
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={`More actions for ${qr.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {isMenuOpen ? (
                            <div
                              role="menu"
                              aria-label={`Actions for ${qr.title}`}
                              className="absolute top-full right-0 z-40 mt-1.5 w-56 overflow-hidden rounded-xl border border-border bg-surface p-1 text-left shadow-lg"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onCopyLink(qr.short_code);
                                  setOpenMenuQrId(null);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted"
                              >
                                {isCopied ? (
                                  <Check className="h-3.5 w-3.5 text-action-green" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5 text-ink-muted" />
                                )}
                                <span>
                                  {isCopied ? "Link Copied!" : "Copy Scan Link"}
                                </span>
                              </button>

                              <Link
                                href={`/q/${qr.short_code}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                role="menuitem"
                                onClick={() => setOpenMenuQrId(null)}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted"
                              >
                                <ExternalLink className="h-3.5 w-3.5 text-utility-blue" />
                                <span>Open Worker Form</span>
                              </Link>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onViewLogsForQr(qr.id);
                                  setOpenMenuQrId(null);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted"
                              >
                                <ClipboardCheck className="h-3.5 w-3.5 text-ink-muted" />
                                <span>View Inspection Logs</span>
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                disabled={exportingAuditKey !== null}
                                onClick={() => {
                                  onExportSinglePdf(qr);
                                  setOpenMenuQrId(null);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted disabled:opacity-50"
                              >
                                {exportingAuditKey === `${qr.id}:pdf` ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-utility-blue" />
                                ) : (
                                  <FileText className="h-3.5 w-3.5 text-utility-blue" />
                                )}
                                <span>Download Audit PDF</span>
                              </button>

                              {scheduleStatus.schedule !== "none" ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={togglingPauseId === qr.id}
                                  onClick={() => {
                                    onToggleProductionPaused(qr);
                                    setOpenMenuQrId(null);
                                  }}
                                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted disabled:opacity-50"
                                >
                                  {scheduleStatus.isPaused ? (
                                    <Play className="h-3.5 w-3.5 text-action-green" />
                                  ) : (
                                    <Pause className="h-3.5 w-3.5 text-amber-700" />
                                  )}
                                  <span>
                                    {scheduleStatus.isPaused
                                      ? "Resume Schedule Alerts"
                                      : "Pause Schedule Alerts"}
                                  </span>
                                </button>
                              ) : null}

                              {isIpqc ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={togglingMachineModeId === qr.id}
                                  onClick={() => {
                                    onToggleMachineMode(qr);
                                    setOpenMenuQrId(null);
                                  }}
                                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink hover:bg-canvas-muted disabled:opacity-50"
                                >
                                  <QrCode className="h-3.5 w-3.5 text-utility-blue" />
                                  <span>
                                    {machineModeOn
                                      ? "Turn Off Product Switching"
                                      : "Allow Product Switching"}
                                  </span>
                                </button>
                              ) : null}

                              <div className="my-1 border-t border-border" />

                              <button
                                type="button"
                                role="menuitem"
                                disabled={isDeleting}
                                onClick={() => {
                                  setOpenMenuQrId(null);
                                  onDeleteQr(qr);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-alert-red hover:bg-alert-red/5 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>
                                  {isDeleting ? "Deleting..." : "Delete QR"}
                                </span>
                              </button>
                            </div>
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

      {/* Floating Bulk Action Bar */}
      {selectedQrs.length > 0 ? (
        <div
          role="region"
          aria-label="Bulk QR actions"
          className="fixed inset-x-0 bottom-4 z-40 mx-auto max-w-xl px-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-lg">
            <span className="font-mono text-xs font-semibold text-ink">
              {selectedQrs.length}{" "}
              {selectedQrs.length === 1 ? "QR selected" : "QRs selected"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClearSelection}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-canvas-muted hover:text-ink"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!allowA4Print) {
                    onSetBulkPrintUpgradePrompt(true);
                    return;
                  }
                  onOpenBulkPrint();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-1.5 text-xs font-semibold text-white hover:opacity-95"
              >
                {allowA4Print ? (
                  <Printer className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>Print Stickers (A4) · {selectedQrs.length}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
