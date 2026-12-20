"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  Trash2,
  X,
} from "lucide-react";
import { trackEvent } from "@/components/AnalyticsProvider";
import { BulkImportModal } from "@/components/BulkImportModal";
import { BulkPrintModal } from "@/components/BulkPrintModal";
import { IpqcApprovalModal } from "@/components/IpqcApprovalModal";
import { StaffAccessPanel } from "@/components/StaffAccessPanel";
import { CreateTemplateModal } from "@/components/dashboard/CreateTemplateModal";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { InspectionDetailModal } from "@/components/dashboard/InspectionDetailModal";
import { InspectionsReportsSection } from "@/components/dashboard/InspectionsReportsSection";
import { OverviewSection } from "@/components/dashboard/OverviewSection";
import { QrCodesSection } from "@/components/dashboard/QrCodesSection";
import { SettingsSection } from "@/components/dashboard/SettingsSection";
import {
  escapeCsvCell,
  getLogProductName,
  isIpqcLog,
  type DashboardSection,
  type LogApprovalFilter,
  type QrStatusFilter,
  type SettingsTab,
} from "@/components/dashboard/types";
import {
  AUDIT_DATE_RANGE_OPTIONS,
  exportAuditReportCsv,
  exportAuditReportPdf,
  filterLogsByDateRange,
  getAuditDateRangeLabel,
  resolveLogEquipmentStatus,
  type AuditDateRange,
} from "@/lib/audit-report-export";
import {
  canExportCsv,
  isPaidPlan,
  PLAN_SPECS,
} from "@/lib/billing/constants";
import {
  buildSopConfigJson,
  type IndustryTemplate,
} from "@/lib/industry-templates";
import { inspectionLink } from "@/lib/inspection-link";
import {
  getScheduleStatus,
  isProductionPaused,
} from "@/lib/inspection-schedule";
import { exportBatchIpqcPdf } from "@/lib/ipqc-report-pdf";
import {
  createGuestQrCode,
  getQrFolder,
  getQrIpqcMeta,
  getQrScanUrl,
  UNASSIGNED_FOLDER,
} from "@/lib/qr-utils";
import { createClient } from "@/lib/supabase/client";
import type { EquipmentStatus, Json, PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

interface DashboardClientProps {
  userEmail: string;
  initialQrCodes: QrCodeRow[];
  initialLogs: InspectionLogRow[];
  plan: PlanTier;
  aiSopsUsed: number;
  planExpiresAt: string | null;
  justUpgraded: boolean;
  initialSection?: DashboardSection;
  initialSettingsTab?: SettingsTab;
}

export function DashboardClient({
  userEmail,
  initialQrCodes,
  initialLogs,
  plan,
  planExpiresAt,
  justUpgraded,
  initialSection = "overview",
  initialSettingsTab = "account",
}: DashboardClientProps) {
  const router = useRouter();
  const [prevInitialQrCodes, setPrevInitialQrCodes] = useState(initialQrCodes);
  const [prevInitialLogs, setPrevInitialLogs] = useState(initialLogs);
  const [qrCodes, setQrCodes] = useState<QrCodeRow[]>(initialQrCodes);
  const [logs, setLogs] = useState<InspectionLogRow[]>(initialLogs);

  const [activeSection, setActiveSection] =
    useState<DashboardSection>(initialSection);
  const [activeSettingsTab, setActiveSettingsTab] =
    useState<SettingsTab>(initialSettingsTab);

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingPauseId, setTogglingPauseId] = useState<string | null>(null);
  const [togglingMachineModeId, setTogglingMachineModeId] = useState<
    string | null
  >(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [csvUpgradePrompt, setCsvUpgradePrompt] = useState(false);
  const [templateUpgradePrompt, setTemplateUpgradePrompt] = useState<
    string | null
  >(null);

  const [statusFilter, setStatusFilter] = useState<QrStatusFilter>("all");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [nowMs] = useState<number>(() => Date.now());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const [logQrFilter, setLogQrFilter] = useState<string>("all");
  const [auditDateRange, setAuditDateRange] = useState<AuditDateRange>("all");
  const [logStatusFilter, setLogStatusFilter] = useState<
    "all" | EquipmentStatus
  >("all");
  const [batchLotFilter, setBatchLotFilter] = useState<string>("all");
  const [productNameFilter, setProductNameFilter] = useState<string>("all");
  const [approvalFilter, setApprovalFilter] =
    useState<LogApprovalFilter>("all");

  const [isBulkPrintOpen, setIsBulkPrintOpen] = useState(false);
  const [bulkPrintUpgradePrompt, setBulkPrintUpgradePrompt] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [launchingTemplateId, setLaunchingTemplateId] = useState<string | null>(
    null,
  );
  const [detailLog, setDetailLog] = useState<InspectionLogRow | null>(null);
  const [approvalModalLog, setApprovalModalLog] =
    useState<InspectionLogRow | null>(null);

  const [exportingAuditKey, setExportingAuditKey] = useState<string | null>(
    null,
  );
  const [exportingIpqcKey, setExportingIpqcKey] = useState<string | null>(null);
  const [auditToast, setAuditToast] = useState<{
    message: string;
    tone: "info" | "error";
  } | null>(null);

  const [isExportingAccount, setIsExportingAccount] = useState(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(
    null,
  );
  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(
    null,
  );

  const fetchedLogsByQrRef = useRef<Map<string, InspectionLogRow[]>>(new Map());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialQrCodes !== prevInitialQrCodes) {
    setPrevInitialQrCodes(initialQrCodes);
    setQrCodes(initialQrCodes);
    const validIds = new Set(initialQrCodes.map((qr) => qr.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }

  if (initialLogs !== prevInitialLogs) {
    setPrevInitialLogs(initialLogs);
    setLogs(initialLogs);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const isPaid = isPaidPlan(plan);
  const allowCsvExport = canExportCsv(plan);
  const planSpec = PLAN_SPECS[plan];

  function syncUrl(section: DashboardSection, settingsTab: SettingsTab) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (section === "overview") {
      url.searchParams.delete("section");
      url.searchParams.delete("tab");
    } else if (section === "settings") {
      url.searchParams.set("section", "settings");
      if (settingsTab === "account") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", settingsTab);
      }
    } else {
      url.searchParams.set("section", section);
      url.searchParams.delete("tab");
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }

  function handleSelectSection(section: DashboardSection) {
    setActiveSection(section);
    syncUrl(section, activeSettingsTab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleSelectSettingsTab(tab: SettingsTab) {
    setActiveSettingsTab(tab);
    syncUrl("settings", tab);
  }

  function handleOverviewNavigate(
    section: DashboardSection,
    opts?: {
      statusFilter?: QrStatusFilter;
      approvalFilter?: LogApprovalFilter;
    },
  ) {
    if (opts?.statusFilter) {
      setStatusFilter(opts.statusFilter);
    }
    if (opts?.approvalFilter) {
      setApprovalFilter(opts.approvalFilter);
    }
    handleSelectSection(section);
  }

  const qrLookup = useMemo(() => {
    const map = new Map<string, QrCodeRow>();
    for (const qr of qrCodes) {
      map.set(qr.id, qr);
    }
    return map;
  }, [qrCodes]);

  const logSummaryByQrId = useMemo(() => {
    const map = new Map<string, { count: number; latest: InspectionLogRow }>();
    for (const log of logs) {
      const existing = map.get(log.qr_code_id);
      if (!existing) {
        map.set(log.qr_code_id, { count: 1, latest: log });
      } else {
        existing.count += 1;
        if (
          Date.parse(log.created_at) > Date.parse(existing.latest.created_at)
        ) {
          existing.latest = log;
        }
      }
    }
    return map;
  }, [logs]);

  const hasIpqcLogs = useMemo(() => logs.some(isIpqcLog), [logs]);

  const batchLotOptions = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      if (isIpqcLog(log) && log.batch_lot_no?.trim()) {
        set.add(log.batch_lot_no.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const productNameOptions = useMemo(() => {
    const set = new Set<string>();
    for (const log of logs) {
      const name = getLogProductName(log);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const dateFilteredLogs = useMemo(
    () => filterLogsByDateRange(logs, auditDateRange, nowMs),
    [logs, auditDateRange, nowMs],
  );

  const visibleInspectionLogs = useMemo(() => {
    return dateFilteredLogs.filter((log) => {
      if (logQrFilter !== "all" && log.qr_code_id !== logQrFilter) {
        return false;
      }
      if (
        logStatusFilter !== "all" &&
        resolveLogEquipmentStatus(log) !== logStatusFilter
      ) {
        return false;
      }
      if (batchLotFilter !== "all") {
        if ((log.batch_lot_no?.trim() ?? "") !== batchLotFilter) {
          return false;
        }
      }
      if (productNameFilter !== "all") {
        if (getLogProductName(log) !== productNameFilter) {
          return false;
        }
      }
      if (approvalFilter !== "all") {
        if (!isIpqcLog(log)) return false;
        if (approvalFilter === "pending_approval") {
          if (log.approved_at) return false;
        } else if (log.disposition !== approvalFilter) {
          return false;
        }
      }
      return true;
    });
  }, [
    dateFilteredLogs,
    logQrFilter,
    logStatusFilter,
    batchLotFilter,
    productNameFilter,
    approvalFilter,
  ]);

  const activeBatchIpqcLogs = useMemo(() => {
    if (batchLotFilter === "all" && productNameFilter === "all") return [];
    return dateFilteredLogs.filter((log) => {
      if (!isIpqcLog(log)) return false;
      if (logQrFilter !== "all" && log.qr_code_id !== logQrFilter) {
        return false;
      }
      if (
        batchLotFilter !== "all" &&
        (log.batch_lot_no?.trim() ?? "") !== batchLotFilter
      ) {
        return false;
      }
      if (
        productNameFilter !== "all" &&
        getLogProductName(log) !== productNameFilter
      ) {
        return false;
      }
      return true;
    });
  }, [dateFilteredLogs, logQrFilter, batchLotFilter, productNameFilter]);

  const folderOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const qr of qrCodes) {
      const folder = getQrFolder(qr);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => {
        if (a === UNASSIGNED_FOLDER) return 1;
        if (b === UNASSIGNED_FOLDER) return -1;
        return a.localeCompare(b, undefined, { sensitivity: "base" });
      })
      .map(([name, count]) => ({ name, count }));
  }, [qrCodes]);

  const folderFilteredQrCodes = useMemo(() => {
    if (folderFilter === "all") return qrCodes;
    return qrCodes.filter((qr) => getQrFolder(qr) === folderFilter);
  }, [qrCodes, folderFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<QrStatusFilter, number> = {
      all: folderFilteredQrCodes.length,
      faulty: 0,
      maintenance: 0,
      ok: 0,
      overdue: 0,
    };
    for (const qr of folderFilteredQrCodes) {
      const status = qr.current_status ?? "ok";
      counts[status] += 1;
      if (getScheduleStatus(qr, nowMs).isOverdue) {
        counts.overdue += 1;
      }
    }
    return counts;
  }, [folderFilteredQrCodes, nowMs]);

  const qrAlertCount = useMemo(
    () =>
      qrCodes.filter(
        (qr) =>
          (qr.current_status ?? "ok") === "faulty" ||
          getScheduleStatus(qr, nowMs).isOverdue,
      ).length,
    [qrCodes, nowMs],
  );

  const pendingApprovalCount = useMemo(
    () => logs.filter((log) => isIpqcLog(log) && !log.approved_at).length,
    [logs],
  );

  const filteredQrCodes = useMemo(() => {
    if (statusFilter === "all") return folderFilteredQrCodes;
    if (statusFilter === "overdue") {
      return folderFilteredQrCodes.filter(
        (qr) => getScheduleStatus(qr, nowMs).isOverdue,
      );
    }
    return folderFilteredQrCodes.filter(
      (qr) => (qr.current_status ?? "ok") === statusFilter,
    );
  }, [folderFilteredQrCodes, statusFilter, nowMs]);

  const visibleQrIds = useMemo(
    () => filteredQrCodes.map((qr) => qr.id),
    [filteredQrCodes],
  );

  const allVisibleSelected =
    visibleQrIds.length > 0 && visibleQrIds.every((id) => selectedIds.has(id));
  const someVisibleSelected =
    visibleQrIds.some((id) => selectedIds.has(id)) && !allVisibleSelected;
  const selectedQrs = useMemo(
    () => filteredQrCodes.filter((qr) => selectedIds.has(qr.id)),
    [filteredQrCodes, selectedIds],
  );

  function showAuditToast(
    message: string,
    tone: "info" | "error" = "info",
  ) {
    setAuditToast({ message, tone });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setAuditToast(null);
    }, 4500);
  }

  function applyFilters(nextFolder: string, nextStatus: QrStatusFilter) {
    setFolderFilter(nextFolder);
    setStatusFilter(nextStatus);

    const nextFolderFiltered =
      nextFolder === "all"
        ? qrCodes
        : qrCodes.filter((qr) => getQrFolder(qr) === nextFolder);
    const nextVisible =
      nextStatus === "all"
        ? nextFolderFiltered
        : nextStatus === "overdue"
          ? nextFolderFiltered.filter(
              (qr) => getScheduleStatus(qr, nowMs).isOverdue,
            )
          : nextFolderFiltered.filter(
              (qr) => (qr.current_status ?? "ok") === nextStatus,
            );
    const nextVisibleSet = new Set(nextVisible.map((qr) => qr.id));

    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (nextVisibleSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }

  function handleToggleSelectAll() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleQrIds) next.delete(id);
      } else {
        for (const id of visibleQrIds) next.add(id);
      }
      return next;
    });
  }

  function handleToggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleBulkImported(importedQrs: QrCodeRow[]) {
    if (importedQrs.length === 0) return;
    setQrCodes((prev) => {
      const existingIds = new Set(prev.map((qr) => qr.id));
      const fresh = importedQrs.filter((qr) => !existingIds.has(qr.id));
      return [...fresh.slice().reverse(), ...prev];
    });
    handleSelectSection("qrs");
    router.refresh();
  }

  async function handleQuickLaunchTemplate(template: IndustryTemplate) {
    setErrorBanner(null);
    setTemplateUpgradePrompt(null);
    setLaunchingTemplateId(template.id);

    try {
      const result = await createGuestQrCode({
        title: template.title,
        description: template.description,
        category: template.category,
        type: "sop",
        configJson: buildSopConfigJson({
          summary: template.description,
          checklist: template.checklist,
        }),
        steps: template.steps,
      });

      if (result.blockedByPlanLimit || !result.record) {
        setIsTemplateModalOpen(false);
        setTemplateUpgradePrompt(
          result.notice ||
            "Free plan limit reached (10/10 QR codes). Upgrade to Pro for unlimited QR codes.",
        );
        return;
      }

      trackEvent("qr_generated", {
        source: "dashboard_template",
        templateId: template.id,
        type: "sop",
      });
      setIsTemplateModalOpen(false);
      router.push(`/studio/${result.record.short_code}`);
    } catch {
      setErrorBanner(
        `Unexpected error creating "${template.title}" template QR.`,
      );
    } finally {
      setLaunchingTemplateId(null);
    }
  }

  async function handleCopyLink(shortCode: string) {
    const url = getQrScanUrl(shortCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(shortCode);
      setTimeout(() => {
        setCopiedCode((current) => (current === shortCode ? null : current));
      }, 2000);
    } catch {
      setErrorBanner("Could not copy link to clipboard.");
    }
  }

  async function handleDeleteQr(qr: QrCodeRow) {
    setErrorBanner(null);
    setDeletingId(qr.id);

    try {
      const res = await fetch(`/api/qr/${encodeURIComponent(qr.id)}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setErrorBanner(
          `Failed to delete "${qr.title}": ${errBody?.error || "Please try again."}`,
        );
        return;
      }

      setQrCodes((prev) => prev.filter((item) => item.id !== qr.id));
      setLogs((prev) => prev.filter((log) => log.qr_code_id !== qr.id));
      fetchedLogsByQrRef.current.delete(qr.id);
      setSelectedIds((prev) => {
        if (!prev.has(qr.id)) return prev;
        const next = new Set(prev);
        next.delete(qr.id);
        return next;
      });
      showAuditToast(`Deleted "${qr.title}".`, "info");
      router.refresh();
    } catch {
      setErrorBanner(`Unexpected error deleting "${qr.title}".`);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleToggleProductionPaused(qr: QrCodeRow) {
    setErrorBanner(null);
    setTogglingPauseId(qr.id);
    const nextPaused = !isProductionPaused(qr);
    const baseObj: Record<string, Json | undefined> =
      typeof qr.config_json === "object" &&
      qr.config_json !== null &&
      !Array.isArray(qr.config_json)
        ? { ...qr.config_json }
        : {};
    if (nextPaused) baseObj.production_paused = true;
    else delete baseObj.production_paused;
    const nextConfigJson = baseObj as Json;

    try {
      const supabase = createClient();
      const { data: updatedQr, error } = await supabase
        .from("qr_codes")
        .update({ config_json: nextConfigJson })
        .eq("id", qr.id)
        .select()
        .single();

      if (error) {
        setErrorBanner(
          `Could not ${nextPaused ? "pause" : "resume"} "${qr.title}": ${error.message}`,
        );
        return;
      }

      setQrCodes((prev) =>
        prev.map((item) =>
          item.id === qr.id
            ? (updatedQr ?? { ...item, config_json: nextConfigJson })
            : item,
        ),
      );
      showAuditToast(
        nextPaused
          ? `Schedule alerts paused for "${qr.title}".`
          : `Schedule alerts resumed for "${qr.title}".`,
        "info",
      );
      router.refresh();
    } catch {
      setErrorBanner(`Unexpected error updating schedule for "${qr.title}".`);
    } finally {
      setTogglingPauseId(null);
    }
  }

  async function handleToggleMachineMode(qr: QrCodeRow) {
    setErrorBanner(null);
    setTogglingMachineModeId(qr.id);
    const currentMeta = getQrIpqcMeta(qr);
    const nextMachineMode = !currentMeta.machine_mode;
    const baseObj: Record<string, Json | undefined> =
      typeof qr.config_json === "object" &&
      qr.config_json !== null &&
      !Array.isArray(qr.config_json)
        ? { ...qr.config_json }
        : {};
    const existingIpqc =
      typeof baseObj.ipqc === "object" &&
      baseObj.ipqc !== null &&
      !Array.isArray(baseObj.ipqc)
        ? (baseObj.ipqc as Record<string, Json | undefined>)
        : {};
    baseObj.ipqc = {
      ...existingIpqc,
      machine_mode: nextMachineMode,
    } as Json;
    const nextConfigJson = baseObj as Json;

    try {
      const supabase = createClient();
      const { data: updatedQr, error } = await supabase
        .from("qr_codes")
        .update({ config_json: nextConfigJson })
        .eq("id", qr.id)
        .select()
        .single();

      if (error) {
        setErrorBanner(
          `Could not update product switching for "${qr.title}": ${error.message}`,
        );
        return;
      }

      setQrCodes((prev) =>
        prev.map((item) =>
          item.id === qr.id
            ? (updatedQr ?? { ...item, config_json: nextConfigJson })
            : item,
        ),
      );
      showAuditToast(
        nextMachineMode
          ? `Product switching enabled for "${qr.title}".`
          : `Product switching turned off for "${qr.title}".`,
        "info",
      );
      router.refresh();
    } catch {
      setErrorBanner(
        `Unexpected error updating product switching for "${qr.title}".`,
      );
    } finally {
      setTogglingMachineModeId(null);
    }
  }

  async function fetchLogsForQr(qrId: string): Promise<InspectionLogRow[]> {
    const cached = fetchedLogsByQrRef.current.get(qrId);
    if (cached) return cached;

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("inspection_logs")
        .select("*")
        .eq("qr_code_id", qrId)
        .order("created_at", { ascending: true });

      if (!error && data) {
        fetchedLogsByQrRef.current.set(qrId, data);
        return data;
      }
    } catch {
      // Fall back to loaded logs.
    }

    return logs.filter((log) => log.qr_code_id === qrId);
  }

  async function handleAuditExport(qr: QrCodeRow, format: "pdf" | "csv") {
    if (format === "csv" && !allowCsvExport) {
      setCsvUpgradePrompt(true);
      return;
    }

    const key = `${qr.id}:${format}`;
    setExportingAuditKey(key);
    setAuditToast(null);

    try {
      const allQrLogs = await fetchLogsForQr(qr.id);
      const filtered = filterLogsByDateRange(allQrLogs, auditDateRange);
      const rangeOptionLabel =
        AUDIT_DATE_RANGE_OPTIONS.find((opt) => opt.id === auditDateRange)
          ?.label ?? "All Time";

      if (filtered.length === 0) {
        showAuditToast(
          `No checks found for "${qr.title}" (${rangeOptionLabel}).`,
          "info",
        );
        return;
      }

      if (format === "pdf") {
        exportAuditReportPdf(qr, filtered, plan, {
          dateRangeLabel: getAuditDateRangeLabel(auditDateRange, filtered),
        });
      } else {
        exportAuditReportCsv(qr, filtered);
      }
    } catch {
      showAuditToast(
        `Could not download ${format.toUpperCase()} report for "${qr.title}".`,
        "error",
      );
    } finally {
      setExportingAuditKey(null);
    }
  }

  function handleReportsPdfClick() {
    if (logQrFilter !== "all") {
      const qr = qrLookup.get(logQrFilter);
      if (qr) {
        void handleAuditExport(qr, "pdf");
        return;
      }
    }
    showAuditToast(
      "Choose a specific QR code from the dropdown to download its PDF report.",
      "info",
    );
  }

  function handleExportCsv() {
    if (!isPaid) {
      setCsvUpgradePrompt(true);
      return;
    }

    const rowsToExport =
      visibleInspectionLogs.length > 0 ? visibleInspectionLogs : logs;
    if (rowsToExport.length === 0) return;

    const header = [
      "Worker Name",
      "QR Title",
      "Short Code",
      "Status",
      "Notes",
      "Photo URL",
      "Duplicate Photo",
      "Submitted At",
    ];
    const rows = rowsToExport.map((log) => {
      const qr = qrLookup.get(log.qr_code_id);
      return [
        escapeCsvCell(log.inspector_name),
        escapeCsvCell(qr?.title ?? "Deleted QR"),
        escapeCsvCell(qr?.short_code ?? ""),
        escapeCsvCell(resolveLogEquipmentStatus(log)),
        escapeCsvCell(log.notes ?? ""),
        escapeCsvCell(inspectionLink(log) ?? ""),
        escapeCsvCell(log.is_duplicate_photo ? "YES" : "NO"),
        escapeCsvCell(log.created_at),
      ].join(",");
    });

    const csvContent = [header.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `fastcc-inspections-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleExportBatchIpqcPdf(mode: "internal" | "customer") {
    if (activeBatchIpqcLogs.length === 0) return;
    const qrForBatch = qrLookup.get(activeBatchIpqcLogs[0].qr_code_id);
    if (!qrForBatch) return;
    setExportingIpqcKey(`batch-${mode}:${batchLotFilter}`);
    try {
      await exportBatchIpqcPdf(qrForBatch, activeBatchIpqcLogs, mode, plan);
    } finally {
      setExportingIpqcKey(null);
    }
  }

  async function handleExportAccountData() {
    setAccountActionError(null);
    setIsExportingAccount(true);
    try {
      const res = await fetch("/api/account/export");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "Failed to export account data.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `fastcc-qr-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAccountActionError(
        err instanceof Error ? err.message : "Failed to export account data.",
      );
    } finally {
      setIsExportingAccount(false);
    }
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <DashboardSidebar
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          qrAlertCount={qrAlertCount}
          pendingApprovalCount={pendingApprovalCount}
          plan={plan}
        />

        <div className="min-w-0 flex-1">
          <DashboardHeader
            activeSection={activeSection}
            userEmail={userEmail}
            plan={plan}
            onOpenTemplates={() => setIsTemplateModalOpen(true)}
            onOpenBulkImport={() => setIsBulkImportOpen(true)}
          />

          {justUpgraded ? (
            <div
              role="status"
              className="mb-5 flex items-center gap-2.5 rounded-lg border border-action-green/30 bg-action-green/10 px-4 py-3 text-xs font-medium text-action-green"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Welcome to FastCC QR {planSpec.name}! Unlimited QR codes,
                watermark removal, custom logos, and CSV export are now active.
              </span>
            </div>
          ) : null}

          {errorBanner ? (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-2.5 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-alert-red"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="Dismiss error"
                className="rounded p-0.5 hover:bg-alert-red/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {templateUpgradePrompt ? (
            <div
              role="alert"
              className="mb-5 flex flex-col gap-3 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0 text-alert-red" />
                <span>{templateUpgradePrompt}</span>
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

          {activeSection === "overview" ? (
            <OverviewSection
              qrCodes={qrCodes}
              logs={logs}
              plan={plan}
              nowMs={nowMs}
              launchingTemplateId={launchingTemplateId}
              onQuickLaunchTemplate={handleQuickLaunchTemplate}
              onNavigate={handleOverviewNavigate}
              onOpenTemplates={() => setIsTemplateModalOpen(true)}
            />
          ) : null}

          {activeSection === "qrs" ? (
            <QrCodesSection
              qrCodes={qrCodes}
              filteredQrCodes={filteredQrCodes}
              folderOptions={folderOptions}
              statusCounts={statusCounts}
              folderFilter={folderFilter}
              statusFilter={statusFilter}
              selectedIds={selectedIds}
              selectedQrs={selectedQrs}
              allVisibleSelected={allVisibleSelected}
              someVisibleSelected={someVisibleSelected}
              logSummaryByQrId={logSummaryByQrId}
              plan={plan}
              nowMs={nowMs}
              copiedCode={copiedCode}
              deletingId={deletingId}
              togglingPauseId={togglingPauseId}
              togglingMachineModeId={togglingMachineModeId}
              exportingAuditKey={exportingAuditKey}
              bulkPrintUpgradePrompt={bulkPrintUpgradePrompt}
              onApplyFilters={applyFilters}
              onToggleSelectAll={handleToggleSelectAll}
              onToggleSelectOne={handleToggleSelectOne}
              onClearSelection={() => setSelectedIds(new Set())}
              onOpenBulkPrint={() => setIsBulkPrintOpen(true)}
              onSetBulkPrintUpgradePrompt={setBulkPrintUpgradePrompt}
              onCopyLink={handleCopyLink}
              onDeleteQr={handleDeleteQr}
              onToggleProductionPaused={handleToggleProductionPaused}
              onToggleMachineMode={handleToggleMachineMode}
              onViewLogsForQr={(qrId) => {
                setLogQrFilter(qrId);
                handleSelectSection("reports");
              }}
              onExportSinglePdf={(qr) => void handleAuditExport(qr, "pdf")}
              onOpenTemplates={() => setIsTemplateModalOpen(true)}
            />
          ) : null}

          {activeSection === "reports" ? (
            <InspectionsReportsSection
              qrCodes={qrCodes}
              qrLookup={qrLookup}
              logs={logs}
              visibleLogs={visibleInspectionLogs}
              hasIpqcLogs={hasIpqcLogs}
              batchLotOptions={batchLotOptions}
              productNameOptions={productNameOptions}
              activeBatchIpqcLogs={activeBatchIpqcLogs}
              logQrFilter={logQrFilter}
              auditDateRange={auditDateRange}
              logStatusFilter={logStatusFilter}
              batchLotFilter={batchLotFilter}
              productNameFilter={productNameFilter}
              approvalFilter={approvalFilter}
              plan={plan}
              exportingAuditKey={exportingAuditKey}
              exportingIpqcKey={exportingIpqcKey}
              csvUpgradePrompt={csvUpgradePrompt}
              onChangeLogQrFilter={setLogQrFilter}
              onChangeDateRange={setAuditDateRange}
              onChangeLogStatusFilter={setLogStatusFilter}
              onChangeBatchLotFilter={setBatchLotFilter}
              onChangeProductNameFilter={setProductNameFilter}
              onChangeApprovalFilter={setApprovalFilter}
              onDownloadAuditPdf={handleReportsPdfClick}
              onDownloadCsv={handleExportCsv}
              onExportBatchIpqcPdf={(mode) => void handleExportBatchIpqcPdf(mode)}
              onOpenDetail={setDetailLog}
              onOpenApproval={setApprovalModalLog}
            />
          ) : null}

          {activeSection === "team" ? <StaffAccessPanel /> : null}

          {activeSection === "settings" ? (
            <SettingsSection
              activeTab={activeSettingsTab}
              onSelectTab={handleSelectSettingsTab}
              userEmail={userEmail}
              plan={plan}
              planExpiresAt={planExpiresAt}
              qrCodes={qrCodes}
              isExportingAccount={isExportingAccount}
              accountActionError={accountActionError}
              onExportAccountData={() => void handleExportAccountData()}
              onOpenDeleteAccount={() => {
                setDeleteConfirmEmail("");
                setDeleteConfirmText("");
                setDeleteAccountError(null);
                setIsDeleteAccountOpen(true);
              }}
            />
          ) : null}
        </div>
      </div>

      {/* Shared Modals */}
      <CreateTemplateModal
        isOpen={isTemplateModalOpen}
        launchingTemplateId={launchingTemplateId}
        onQuickLaunchTemplate={handleQuickLaunchTemplate}
        onClose={() => setIsTemplateModalOpen(false)}
      />

      <BulkPrintModal
        isOpen={isBulkPrintOpen}
        onClose={() => setIsBulkPrintOpen(false)}
        selectedQrs={selectedQrs}
        plan={plan}
      />

      <BulkImportModal
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
        existingQrCount={qrCodes.length}
        plan={plan}
        onImported={handleBulkImported}
      />

      <InspectionDetailModal
        log={detailLog}
        qr={detailLog ? (qrLookup.get(detailLog.qr_code_id) ?? null) : null}
        plan={plan}
        exportingIpqcKey={exportingIpqcKey}
        onSetExportingIpqcKey={setExportingIpqcKey}
        onClose={() => setDetailLog(null)}
      />

      {approvalModalLog ? (
        <IpqcApprovalModal
          qr={qrLookup.get(approvalModalLog.qr_code_id) ?? null}
          log={approvalModalLog}
          onClose={() => setApprovalModalLog(null)}
          onApproved={(updatedLog, currentStatus) => {
            setLogs((prev) =>
              prev.map((item) =>
                item.id === updatedLog.id ? updatedLog : item,
              ),
            );
            setQrCodes((prev) =>
              prev.map((item) =>
                item.id === updatedLog.qr_code_id
                  ? { ...item, current_status: currentStatus }
                  : item,
              ),
            );
            fetchedLogsByQrRef.current.delete(updatedLog.qr_code_id);
            setApprovalModalLog(null);
            showAuditToast(
              `Approval saved (${updatedLog.disposition ?? "accepted"}) by ${updatedLog.approved_by_name ?? "Supervisor"}.`,
              "info",
            );
          }}
        />
      ) : null}

      {isDeleteAccountOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          onClick={() => {
            if (!isDeletingAccount) setIsDeleteAccountOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="delete-account-modal-title"
                  className="text-base font-bold text-alert-red"
                >
                  Delete Account &amp; All Data
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  This permanently deletes your account, all QR codes,
                  checklists, inspection logs, photos, team PINs, API keys, and
                  webhooks. This cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteAccountOpen(false)}
                aria-label="Close delete account modal"
                className="rounded-md p-1 text-ink-muted hover:bg-canvas-muted hover:text-ink disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setDeleteAccountError(null);
                setIsDeletingAccount(true);
                try {
                  const res = await fetch("/api/account", {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      confirmEmail: deleteConfirmEmail.trim(),
                      confirmText: deleteConfirmText.trim(),
                    }),
                  });
                  const data = (await res.json().catch(() => ({}))) as {
                    ok?: boolean;
                    error?: string;
                  };
                  if (!res.ok || !data.ok) {
                    throw new Error(data.error || "Could not delete account.");
                  }
                  window.location.assign("/");
                } catch (err) {
                  setDeleteAccountError(
                    err instanceof Error
                      ? err.message
                      : "Could not delete account.",
                  );
                  setIsDeletingAccount(false);
                }
              }}
              className="mt-4 space-y-3"
            >
              <div>
                <label
                  htmlFor="delete-confirm-email"
                  className="block text-xs font-semibold text-ink"
                >
                  Type your email ({userEmail}) to confirm
                </label>
                <input
                  id="delete-confirm-email"
                  type="email"
                  required
                  value={deleteConfirmEmail}
                  onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                  placeholder={userEmail}
                  disabled={isDeletingAccount}
                  className="mt-1 min-h-10 w-full rounded-lg border border-border bg-canvas px-3 text-sm text-ink focus:border-alert-red focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="delete-confirm-text"
                  className="block text-xs font-semibold text-ink"
                >
                  Type <span className="font-mono">DELETE</span> to confirm
                </label>
                <input
                  id="delete-confirm-text"
                  type="text"
                  required
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  disabled={isDeletingAccount}
                  className="mt-1 min-h-10 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm text-ink focus:border-alert-red focus:outline-none"
                />
              </div>

              {deleteAccountError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 p-2.5 text-xs text-alert-red"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{deleteAccountError}</span>
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={() => setIsDeleteAccountOpen(false)}
                  className="min-h-9 rounded-lg border border-border bg-canvas px-3.5 text-xs font-semibold text-ink hover:bg-canvas-muted disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isDeletingAccount ||
                    deleteConfirmEmail.trim().toLowerCase() !==
                      userEmail.trim().toLowerCase() ||
                    deleteConfirmText.trim() !== "DELETE"
                  }
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-alert-red px-3.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                >
                  {isDeletingAccount ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Permanently Delete Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {auditToast ? (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
            auditToast.tone === "error"
              ? "border-alert-red/40 bg-surface text-alert-red"
              : "border-border bg-surface text-ink"
          }`}
        >
          <AlertCircle
            className={`h-4 w-4 shrink-0 ${
              auditToast.tone === "error"
                ? "text-alert-red"
                : "text-utility-blue"
            }`}
          />
          <span>{auditToast.message}</span>
          <button
            type="button"
            onClick={() => setAuditToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-1 text-ink-muted hover:bg-canvas-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </main>
  );
}
