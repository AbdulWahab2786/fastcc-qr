"use client";
import { inspectionLink } from "@/lib/inspection-link";


import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flame,
  Folder,
  ImagePlus,
  Loader2,
  Lock,
  Pause,
  Play,
  Plus,
  Printer,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import { BulkImportModal } from "@/components/BulkImportModal";
import { BulkPrintModal } from "@/components/BulkPrintModal";
import { IpqcApprovalModal } from "@/components/IpqcApprovalModal";
import { AgentOpsPanel } from "@/components/AgentOpsPanel";
import { FastccAgentMark } from "@/components/agent/FastccAgentMark";
import { StaffAccessPanel } from "@/components/StaffAccessPanel";
import { trackEvent } from "@/components/AnalyticsProvider";
import {
  AUDIT_DATE_RANGE_OPTIONS,
  exportAuditReportCsv,
  exportAuditReportPdf,
  extractSignatureDataUrl,
  filterLogsByDateRange,
  getAuditDateRangeLabel,
  resolveLogEquipmentStatus,
  type AuditDateRange,
} from "@/lib/audit-report-export";
import {
  canExportCsv,
  canUseA4BulkPrint,
  FREE_QR_LIMIT,
  getAiSopLimit,
  isPaidPlan,
  PLAN_SPECS,
} from "@/lib/billing/constants";
import {
  buildSopConfigJson,
  INDUSTRY_TEMPLATES,
  type IndustryTemplate,
} from "@/lib/industry-templates";
import { getScheduleStatus, isProductionPaused } from "@/lib/inspection-schedule";
import {
  exportBatchIpqcPdf,
  exportCustomerIpqcPdf,
  exportInternalIpqcPdf,
} from "@/lib/ipqc-report-pdf";
import { isIpqcConfig, sanitizeIpqcPayload } from "@/lib/ipqc-schema";
import { createClient } from "@/lib/supabase/client";
import {
  createGuestQrCode,
  getQrFolder,
  getQrIpqcMeta,
  getQrScanUrl,
  UNASSIGNED_FOLDER,
} from "@/lib/qr-utils";
import type { EquipmentStatus, Json, PlanTier } from "@/types/database";
import type { InspectionLogRow, IpqcProductRow, QrCodeRow } from "@/types/qr";

interface DashboardClientProps {
  userEmail: string;
  initialQrCodes: QrCodeRow[];
  initialLogs: InspectionLogRow[];
  plan: PlanTier;
  aiSopsUsed: number;
  planExpiresAt: string | null;
  justUpgraded: boolean;
}

const TYPE_LABELS: Record<string, string> = {
  url: "url",
  video_sop: "video_sop",
  paper_form: "paper_form",
  sop: "sop",
  standard: "standard",
};

const TEMPLATE_ICONS: Record<string, typeof Utensils> = {
  "fssai-kitchen-cleaning": Utensils,
  "dg-set-daily-check": Zap,
  "fire-extinguisher-audit": Flame,
  "warehouse-forklift-check": Truck,
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function EquipmentStatusBadge({ status }: { status: EquipmentStatus }) {
  if (status === "faulty") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-xs font-semibold uppercase text-alert-red">
        <span className="h-1.5 w-1.5 rounded-full bg-alert-red" />
        Faulty
      </span>
    );
  }

  if (status === "maintenance") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-semibold uppercase text-amber-700">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Maintenance
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-xs font-semibold uppercase text-action-green">
      <span className="h-1.5 w-1.5 rounded-full bg-action-green" />
      OK
    </span>
  );
}

function TypeBadge({ type, category }: { type: string; category: string }) {
  const resolvedType =
    type === "standard" && category === "url"
      ? "url"
      : (TYPE_LABELS[type] ?? type);
  const isAi = resolvedType === "video_sop" || resolvedType === "paper_form";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${
        isAi
          ? "border-utility-blue/30 bg-utility-blue/10 text-utility-blue"
          : "border-border bg-canvas-muted text-ink-muted"
      }`}
    >
      {resolvedType}
    </span>
  );
}

export function DashboardClient({
  userEmail,
  initialQrCodes,
  initialLogs,
  plan,
  aiSopsUsed,
  planExpiresAt,
  justUpgraded,
}: DashboardClientProps) {
  const router = useRouter();
  const [prevInitialQrCodes, setPrevInitialQrCodes] = useState(initialQrCodes);
  const [prevInitialLogs, setPrevInitialLogs] = useState(initialLogs);
  const [qrCodes, setQrCodes] = useState<QrCodeRow[]>(initialQrCodes);
  const [logs, setLogs] = useState<InspectionLogRow[]>(initialLogs);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingPauseId, setTogglingPauseId] = useState<string | null>(null);
  const [togglingMachineModeId, setTogglingMachineModeId] = useState<
    string | null
  >(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [csvUpgradePrompt, setCsvUpgradePrompt] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    "all" | EquipmentStatus | "overdue"
  >("all");
  const [nowMs] = useState<number>(() => Date.now());
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [logQrFilter, setLogQrFilter] = useState<string>("all");
  const [batchLotFilter, setBatchLotFilter] = useState<string>("all");
  const [productNameFilter, setProductNameFilter] = useState<string>("all");
  const [dispositionFilter, setDispositionFilter] = useState<
    "all" | "hold" | "rejected" | "accepted" | "pending_approval"
  >("all");
  const [approvalModalLog, setApprovalModalLog] =
    useState<InspectionLogRow | null>(null);
  const [exportingIpqcKey, setExportingIpqcKey] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  // Product Library Manager Modal
  const [showProductLibraryModal, setShowProductLibraryModal] = useState(false);
  const [productLibrary, setProductLibrary] = useState<IpqcProductRow[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productLibraryError, setProductLibraryError] = useState<string | null>(
    null,
  );
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodPartNo, setProdPartNo] = useState("");
  const [prodClientName, setProdClientName] = useState("");
  const [prodMaterialGrade, setProdMaterialGrade] = useState("");
  const [prodStdWeight, setProdStdWeight] = useState("");
  const [prodWeightTol, setProdWeightTol] = useState("");
  const [prodCavityNos, setProdCavityNos] = useState("");
  const [prodMasterRef, setProdMasterRef] = useState("");
  const [prodMasterPhotoUrl, setProdMasterPhotoUrl] = useState("");
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingProdPhoto, setUploadingProdPhoto] = useState(false);
  const [csvImportText, setCsvImportText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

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
  const [isBulkPrintOpen, setIsBulkPrintOpen] = useState(false);
  const [bulkPrintUpgradePrompt, setBulkPrintUpgradePrompt] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [launchingTemplateId, setLaunchingTemplateId] = useState<string | null>(
    null,
  );
  const [templateUpgradePrompt, setTemplateUpgradePrompt] = useState<
    string | null
  >(null);
  const [auditDateRange, setAuditDateRange] = useState<AuditDateRange>("all");
  const [exportingAuditKey, setExportingAuditKey] = useState<string | null>(
    null,
  );
  const [auditToast, setAuditToast] = useState<{
    message: string;
    tone: "info" | "error";
  } | null>(null);
  const [previewSignature, setPreviewSignature] = useState<{
    url: string;
    workerName: string;
    submittedAt: string;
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
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);
  const fetchedLogsByQrRef = useRef<Map<string, InspectionLogRow[]>>(new Map());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPaid = isPaidPlan(plan);
  const allowA4Print = canUseA4BulkPrint(plan);
  const allowCsvExport = canExportCsv(plan);
  const planSpec = PLAN_SPECS[plan];
  const aiLimit = getAiSopLimit(plan);

  const qrLookup = useMemo(() => {
    const map = new Map<string, QrCodeRow>();
    for (const qr of qrCodes) {
      map.set(qr.id, qr);
    }
    return map;
  }, [qrCodes]);

  const activeAiCount = useMemo(
    () =>
      qrCodes.filter(
        (qr) => qr.type === "video_sop" || qr.type === "paper_form",
      ).length,
    [qrCodes],
  );

  const totalScans = useMemo(
    () => qrCodes.reduce((sum, qr) => sum + (qr.scan_count ?? 0), 0),
    [qrCodes],
  );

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

  const isIpqcLog = (log: InspectionLogRow): boolean =>
    Boolean(log.report_no || log.disposition || log.ipqc_payload);

  const getLogProductName = (log: InspectionLogRow): string => {
    const direct = log.product_name?.trim();
    if (direct) return direct;
    if (
      typeof log.ipqc_payload === "object" &&
      log.ipqc_payload !== null &&
      !Array.isArray(log.ipqc_payload)
    ) {
      const snap = (log.ipqc_payload as Record<string, unknown>)
        .product_snapshot;
      if (typeof snap === "object" && snap !== null && !Array.isArray(snap)) {
        const snapObj = snap as Record<string, unknown>;
        if (
          typeof snapObj.product_name === "string" &&
          snapObj.product_name.trim()
        ) {
          return snapObj.product_name.trim();
        }
        if (
          typeof snapObj.product_name_part_no === "string" &&
          snapObj.product_name_part_no.trim()
        ) {
          return snapObj.product_name_part_no.trim();
        }
      }
    }
    return "";
  };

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
      if (name) {
        set.add(name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const visibleInspectionLogs = useMemo(() => {
    return logs.filter((log) => {
      if (logQrFilter !== "all" && log.qr_code_id !== logQrFilter) {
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
      if (dispositionFilter !== "all") {
        if (!isIpqcLog(log)) return false;
        if (dispositionFilter === "pending_approval") {
          if (log.approved_at) return false;
        } else if (log.disposition !== dispositionFilter) {
          return false;
        }
      }
      return true;
    });
  }, [logs, logQrFilter, batchLotFilter, productNameFilter, dispositionFilter]);

  const activeBatchIpqcLogs = useMemo(() => {
    if (batchLotFilter === "all" && productNameFilter === "all") return [];
    return logs.filter((log) => {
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
  }, [logs, logQrFilter, batchLotFilter, productNameFilter]);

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
    const counts: Record<"all" | EquipmentStatus | "overdue", number> = {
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
    visibleQrIds.length > 0 &&
    visibleQrIds.every((id) => selectedIds.has(id));

  const someVisibleSelected =
    visibleQrIds.some((id) => selectedIds.has(id)) && !allVisibleSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const selectedQrs = useMemo(
    () => filteredQrCodes.filter((qr) => selectedIds.has(qr.id)),
    [filteredQrCodes, selectedIds],
  );

  function applyFilters(
    nextFolder: string,
    nextStatus: "all" | EquipmentStatus | "overdue",
  ) {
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
        for (const id of visibleQrIds) {
          next.delete(id);
        }
      } else {
        for (const id of visibleQrIds) {
          next.add(id);
        }
      }
      return next;
    });
  }

  function handleToggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleClearSelection() {
    setSelectedIds(new Set());
  }

  function handleBulkImported(importedQrs: QrCodeRow[]) {
    if (importedQrs.length === 0) return;
    setQrCodes((prev) => {
      const existingIds = new Set(prev.map((qr) => qr.id));
      const fresh = importedQrs.filter((qr) => !existingIds.has(qr.id));
      return [...fresh.slice().reverse(), ...prev];
    });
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
    if (nextPaused) {
      baseObj.production_paused = true;
    } else {
      delete baseObj.production_paused;
    }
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
          `Failed to ${nextPaused ? "pause" : "resume"} "${qr.title}": ${error.message}`,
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
      router.refresh();
    } catch {
      setErrorBanner(
        `Unexpected error updating run state for "${qr.title}".`,
      );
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
          `Failed to update Machine Mode for "${qr.title}": ${error.message}`,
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
        `Machine Mode ${nextMachineMode ? "enabled" : "disabled"} for "${qr.title}".`,
        "info",
      );
      router.refresh();
    } catch {
      setErrorBanner(
        `Unexpected error updating Machine Mode for "${qr.title}".`,
      );
    } finally {
      setTogglingMachineModeId(null);
    }
  }

  async function loadProductLibrary() {
    setLoadingProducts(true);
    setProductLibraryError(null);
    try {
      const res = await fetch("/api/ipqc/products");
      const body = (await res.json().catch(() => null)) as {
        products?: IpqcProductRow[];
        error?: string;
      } | null;
      if (!res.ok) {
        setProductLibraryError(body?.error || "Could not load product library.");
        return;
      }
      setProductLibrary(body?.products ?? []);
    } catch {
      setProductLibraryError("Network error while loading product library.");
    } finally {
      setLoadingProducts(false);
    }
  }

  function resetProductForm() {
    setEditingProductId(null);
    setProdName("");
    setProdPartNo("");
    setProdClientName("");
    setProdMaterialGrade("");
    setProdStdWeight("");
    setProdWeightTol("");
    setProdCavityNos("");
    setProdMasterRef("");
    setProdMasterPhotoUrl("");
  }

  function startEditProduct(product: IpqcProductRow) {
    const specs =
      typeof product.specs_json === "object" &&
      product.specs_json !== null &&
      !Array.isArray(product.specs_json)
        ? (product.specs_json as Record<string, unknown>)
        : {};
    setEditingProductId(product.id);
    setProdName(product.name);
    setProdPartNo(product.part_no ?? "");
    setProdClientName(product.client_name ?? "");
    setProdMaterialGrade(
      typeof specs.material_grade === "string" ? specs.material_grade : "",
    );
    setProdStdWeight(
      typeof specs.std_weight_g === "string" ? specs.std_weight_g : "",
    );
    setProdWeightTol(
      typeof specs.weight_tolerance === "string" ? specs.weight_tolerance : "",
    );
    setProdCavityNos(
      typeof specs.cavity_nos === "string" ? specs.cavity_nos : "",
    );
    setProdMasterRef(product.master_sample_ref ?? "");
    setProdMasterPhotoUrl(product.master_sample_photo_url ?? "");
  }

  async function handleProductMasterSampleUpload(
    e: ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ipqcQr = qrCodes.find((q) => isIpqcConfig(q.config_json));
    if (!ipqcQr) {
      setProductLibraryError(
        "Create an IPQC QR first to upload Master Sample photos, or paste an https:// photo URL.",
      );
      return;
    }
    setUploadingProdPhoto(true);
    setProductLibraryError(null);
    try {
      const form = new FormData();
      form.set("photo", file);
      const res = await fetch(
        `/api/qr/${encodeURIComponent(ipqcQr.id)}/master-sample`,
        { method: "POST", body: form },
      );
      const body = (await res.json().catch(() => null)) as {
        masterSamplePhotoUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.masterSamplePhotoUrl) {
        setProductLibraryError(
          body?.error || "Could not upload Master Sample photo.",
        );
        return;
      }
      setProdMasterPhotoUrl(body.masterSamplePhotoUrl);
    } catch {
      setProductLibraryError("Failed to upload Master Sample photo.");
    } finally {
      setUploadingProdPhoto(false);
    }
  }

  async function handleSaveProduct() {
    const trimmedName = prodName.trim();
    if (!trimmedName) {
      setProductLibraryError("Product name is required.");
      return;
    }
    setSavingProduct(true);
    setProductLibraryError(null);
    try {
      const payload = {
        name: trimmedName,
        part_no: prodPartNo.trim() || null,
        client_name: prodClientName.trim() || null,
        specs_json: {
          ...(prodMaterialGrade.trim()
            ? { material_grade: prodMaterialGrade.trim() }
            : {}),
          ...(prodStdWeight.trim()
            ? { std_weight_g: prodStdWeight.trim() }
            : {}),
          ...(prodWeightTol.trim()
            ? { weight_tolerance: prodWeightTol.trim() }
            : {}),
          ...(prodCavityNos.trim()
            ? { cavity_nos: prodCavityNos.trim() }
            : {}),
        },
        master_sample_ref: prodMasterRef.trim() || null,
        master_sample_photo_url: prodMasterPhotoUrl.trim() || null,
      };
      const url = editingProductId
        ? `/api/ipqc/products/${encodeURIComponent(editingProductId)}`
        : "/api/ipqc/products";
      const res = await fetch(url, {
        method: editingProductId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setProductLibraryError(body?.error || "Could not save product.");
        return;
      }
      resetProductForm();
      await loadProductLibrary();
    } catch {
      setProductLibraryError("Network error while saving product.");
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(id: string) {
    setProductLibraryError(null);
    try {
      const res = await fetch(`/api/ipqc/products/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setProductLibraryError(body?.error || "Could not delete product.");
        return;
      }
      if (editingProductId === id) {
        resetProductForm();
      }
      await loadProductLibrary();
    } catch {
      setProductLibraryError("Network error while deleting product.");
    }
  }

  async function handleCsvImportProducts() {
    const lines = csvImportText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const firstCols = lines[0].toLowerCase().split(",").map((c) => c.trim());
    const hasHeader =
      firstCols.includes("name") || firstCols.includes("product_name");
    const dataLines = hasHeader ? lines.slice(1) : lines;
    const products = dataLines
      .map((line) => line.split(",").map((c) => c.trim()))
      .filter((cols) => cols[0]?.length > 0)
      .map((cols) => ({
        name: cols[0],
        part_no: cols[1] || null,
        client_name: cols[2] || null,
        specs_json: {
          ...(cols[3] ? { material_grade: cols[3] } : {}),
          ...(cols[4] ? { std_weight_g: cols[4] } : {}),
          ...(cols[5] ? { weight_tolerance: cols[5] } : {}),
          ...(cols[6] ? { cavity_nos: cols[6] } : {}),
        },
      }));

    if (products.length === 0) {
      setProductLibraryError("No valid product rows found in CSV.");
      return;
    }

    setImportingCsv(true);
    setProductLibraryError(null);
    try {
      const res = await fetch("/api/ipqc/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setProductLibraryError(body?.error || "CSV import failed.");
        return;
      }
      setCsvImportText("");
      await loadProductLibrary();
    } catch {
      setProductLibraryError("Network error during CSV import.");
    } finally {
      setImportingCsv(false);
    }
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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
      // Fall back to already-loaded dashboard logs below.
    }

    return logs.filter((log) => log.qr_code_id === qrId);
  }

  async function handleAuditExport(qr: QrCodeRow, format: "pdf" | "csv") {
    if (format === "csv" && !allowCsvExport) {
      setCsvUpgradePrompt(true);
      setTemplateUpgradePrompt(
        "CSV Inspection Log export is available on Pro (₹999/mo) and Business plans.",
      );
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
          `No inspection logs found for "${qr.title}" (${rangeOptionLabel}).`,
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
        `Could not export ${format.toUpperCase()} audit report for "${qr.title}".`,
        "error",
      );
    } finally {
      setExportingAuditKey(null);
    }
  }

  function handleExportCsv() {
    if (!isPaid) {
      setCsvUpgradePrompt(true);
      return;
    }

    if (logs.length === 0) return;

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

    const rows = logs.map((log) => {
      const qr = qrLookup.get(log.qr_code_id);
      return [
        log.inspector_name,
        qr?.title ?? "Deleted QR",
        qr?.short_code ?? "",
        log.status,
        log.notes ?? "",
        inspectionLink(log) ?? "",
        log.is_duplicate_photo ? "Yes" : "No",
        log.created_at,
      ]
        .map((cell) => escapeCsvCell(String(cell)))
        .join(",");
    });

    const csvContent = [header.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);

    link.href = url;
    link.download = `fastcc-inspection-logs-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <main
      className={`mx-auto w-full min-w-0 max-w-6xl px-4 py-8 sm:px-6 sm:py-10 ${
        selectedQrs.length > 0 ? "pb-24 sm:pb-24" : ""
      }`}
    >
      {/* Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
              MANAGER CONSOLE
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                isPaid
                  ? "border-action-green/30 bg-action-green/10 text-action-green"
                  : "border-border bg-surface text-ink"
              }`}
            >
              {planSpec.name} Plan
            </span>
            {planExpiresAt && isPaid ? (
              <span
                suppressHydrationWarning
                className="font-mono text-[11px] text-ink-muted"
              >
                Renews {formatDate(planExpiresAt)}
              </span>
            ) : null}
            {userEmail ? (
              <span className="font-mono text-xs text-ink-muted">
                {userEmail}
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
            Operations Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isPaid ? (
            <Link
              href="/pricing"
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-3.5 py-2.5 text-sm font-semibold text-utility-blue transition-colors hover:bg-utility-blue/15"
            >
              <Sparkles className="h-4 w-4" />
              <span>Upgrade</span>
            </Link>
          ) : null}
          <Link
            href="/agent"
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-action-green/30 bg-action-green/10 px-3.5 py-2.5 text-sm font-semibold text-action-green transition-colors hover:bg-action-green/15"
          >
            <FastccAgentMark className="h-4 w-4" />
            <span>AI Batch Agent</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setShowProductLibraryModal(true);
              void loadProductLibrary();
            }}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-3.5 py-2.5 text-sm font-medium text-utility-blue transition-colors hover:bg-utility-blue/15"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Product Library</span>
          </button>
          <button
            type="button"
            onClick={() => setIsBulkImportOpen(true)}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            <FileSpreadsheet className="h-4 w-4 text-utility-blue" />
            <span>Bulk Import CSV</span>
          </button>
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-2 rounded-lg bg-action-green px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>New QR / SOP</span>
          </Link>
        </div>
      </div>

      {justUpgraded ? (
        <div
          role="status"
          className="mb-6 flex items-center gap-2.5 rounded-lg border border-action-green/30 bg-action-green/10 px-4 py-3 text-xs font-medium text-action-green"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Welcome to FastCC QR {planSpec.name}! Unlimited QR codes, watermark
            removal, custom logos, and CSV export are now active.
          </span>
        </div>
      ) : null}

      {errorBanner ? (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-alert-red"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      ) : null}

      {templateUpgradePrompt ? (
        <div
          role="alert"
          className="mb-6 flex flex-col gap-3 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-alert-red" />
            <span>{templateUpgradePrompt}</span>
          </div>
          <Link
            href="/pricing"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
          >
            Upgrade to Pro
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Top KPI Cards */}
      <section
        aria-label="Key metrics"
        className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium uppercase tracking-wider">
              Total QR Codes
            </span>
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
            <span className="text-xs font-medium uppercase tracking-wider">
              Total Scans
            </span>
            <ScanLine className="h-4 w-4 text-action-green" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {totalScans}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium uppercase tracking-wider">
              Total Inspection Logs
            </span>
            <ClipboardCheck className="h-4 w-4" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {logs.length}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium uppercase tracking-wider">
              Active AI SOPs / Forms
            </span>
            <Sparkles className="h-4 w-4 text-utility-blue" />
          </div>
          <p className="mt-2 font-mono text-3xl font-semibold text-ink">
            {activeAiCount}
            <span className="ml-2 text-xs font-normal text-ink-muted">
              {aiLimit === null
                ? `(${aiSopsUsed} used • Unlimited)`
                : `(${aiSopsUsed}/${aiLimit} AI quota)`}
            </span>
          </p>
        </div>
      </section>

      {/* My Machine QRs */}
      <section aria-labelledby="my-qr-heading" className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-3">
              <h2
                id="my-qr-heading"
                className="text-base font-semibold tracking-tight text-ink"
              >
                My Machine QRs
              </h2>
              <span className="font-mono text-xs text-ink-muted">
                {filteredQrCodes.length}{" "}
                {filteredQrCodes.length === 1 ? "machine" : "machines"}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              Select machines below to print bulk A4 stickers or manage their QR
              labels
            </p>
          </div>

          {qrCodes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={allowA4Print && selectedQrs.length === 0}
                title={
                  !allowA4Print
                    ? "Upgrade to Pro to print A4 sticker sheets"
                    : selectedQrs.length === 0
                      ? "Select 1+ Machine QRs below to print"
                      : "Print A4 sticker sheets for selected Machine QRs"
                }
                onClick={() => {
                  if (!allowA4Print) {
                    setBulkPrintUpgradePrompt(true);
                    return;
                  }
                  if (selectedQrs.length === 0) return;
                  setIsBulkPrintOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                {allowA4Print ? (
                  <Printer className="h-3.5 w-3.5 text-action-green" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-utility-blue" />
                )}
                <span>
                  Print Selected QR Stickers (A4 PDF)
                  {selectedQrs.length > 0 ? ` · ${selectedQrs.length}` : ""}
                </span>
                {!allowA4Print ? (
                  <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                    Pro
                  </span>
                ) : null}
              </button>
              <div
                role="group"
                aria-label="Audit report date range"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-1"
              >
                <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <Calendar className="h-3.5 w-3.5 text-utility-blue" />
                  Audit Range:
                </span>
                {AUDIT_DATE_RANGE_OPTIONS.map((option) => {
                  const active = auditDateRange === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setAuditDateRange(option.id)}
                      aria-pressed={active}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "bg-ink text-white"
                          : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1">
                <Folder className="h-3.5 w-3.5 shrink-0 text-utility-blue" />
                <select
                  aria-label="Filter QR codes by location folder"
                  value={folderFilter}
                  onChange={(e) => applyFilters(e.target.value, statusFilter)}
                  className="bg-transparent pr-1 text-xs font-medium text-ink outline-none"
                >
                  <option value="all">All Folders ({qrCodes.length})</option>
                  {folderOptions.map((folder) => (
                    <option key={folder.name} value={folder.name}>
                      {folder.name} ({folder.count})
                    </option>
                  ))}
                </select>
              </div>

              <div
                role="group"
                aria-label="Filter QR codes by equipment status"
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "faulty", label: "Faulty" },
                    { id: "maintenance", label: "Maintenance" },
                    { id: "ok", label: "OK" },
                    { id: "overdue", label: "Overdue" },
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
                      onClick={() => applyFilters(folderFilter, pill.id)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? activeClasses
                          : pill.id === "overdue" && count > 0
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
          ) : null}
        </div>

        {bulkPrintUpgradePrompt && !allowA4Print ? (
          <div
            role="alert"
            className="mb-4 flex flex-col gap-3 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-utility-blue" />
              <span>
                A4 Bulk Sticker Sheet PDF is available on Pro (₹999/mo) and
                Business plans.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/pricing"
                className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
              >
                <span>Upgrade to Pro</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setBulkPrintUpgradePrompt(false)}
                aria-label="Dismiss upgrade prompt"
                className="rounded p-1 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {qrCodes.length === 0 ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-surface p-8 text-center">
              <QrCode className="mx-auto h-8 w-8 text-ink-muted" />
              <p className="mt-3 text-sm font-medium text-ink">
                No QR codes saved to your account yet
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Launch an industry-ready SOP &amp; checklist in 1 click below,
                or create a custom QR in the workbench.
              </p>
              <Link
                href="/"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-2 text-xs font-medium text-white hover:opacity-95"
              >
                <Plus className="h-3.5 w-3.5" />
                Open QR Workbench
              </Link>
            </div>

            <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Quick-Launch Industry Templates
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Start with a pre-built Indian compliance SOP and 5-point
                    worker checklist.
                  </p>
                </div>
                <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                  1-Click Setup
                </span>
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
                          <span className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                            {template.category}
                          </span>
                        </div>
                        <h4 className="mt-3 text-sm font-semibold text-ink">
                          {template.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                          {template.steps.length} SOP steps •{" "}
                          {template.checklist.length} checks
                        </p>
                      </div>

                      <div className="mt-4 flex flex-col gap-2">
                        <button
                          type="button"
                          disabled={launchingTemplateId !== null}
                          onClick={() => handleQuickLaunchTemplate(template)}
                          className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-action-green px-3 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                        >
                          {isLaunching ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Creating...
                            </>
                          ) : (
                            <>
                              Create Live QR
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                        <Link
                          href={`/?template=${template.id}`}
                          className="inline-flex min-h-8 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                        >
                          Customize in Workbench
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : filteredQrCodes.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <p className="text-sm font-medium text-ink">
              No QR codes match the active{" "}
              {folderFilter !== "all" ? (
                <>
                  folder <span className="font-mono">{folderFilter}</span>
                  {statusFilter !== "all" ? " and " : " "}
                </>
              ) : null}
              {statusFilter !== "all" ? (
                <>
                  status{" "}
                  <span className="font-mono uppercase">{statusFilter}</span>{" "}
                </>
              ) : null}
              filter.
            </p>
            <button
              type="button"
              onClick={() => applyFilters("all", "all")}
              className="mt-3 inline-flex items-center rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-canvas-muted"
            >
              Show all Machine QRs
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted/70 text-xs font-medium uppercase tracking-wider text-ink-muted">
                    <th className="w-10 px-4 py-3">
                      <input
                        ref={selectAllCheckboxRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={handleToggleSelectAll}
                        aria-label="Select all visible QR codes"
                        className="h-4 w-4 cursor-pointer rounded border-border accent-action-green"
                      />
                    </th>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Short Code</th>
                    <th className="px-4 py-3">Scans</th>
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
                            onChange={() => handleToggleSelectOne(qr.id)}
                            aria-label={`Select ${qr.title}`}
                            className="h-4 w-4 cursor-pointer rounded border-border accent-action-green"
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-ink">
                              {qr.title}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                                getQrFolder(qr) === UNASSIGNED_FOLDER
                                  ? "border-border bg-canvas text-ink-muted/80"
                                  : "border-utility-blue/25 bg-utility-blue/5 text-ink"
                              }`}
                            >
                              <Folder
                                className={`h-3 w-3 ${
                                  getQrFolder(qr) === UNASSIGNED_FOLDER
                                    ? "text-ink-muted/70"
                                    : "text-utility-blue"
                                }`}
                              />
                              {getQrFolder(qr)}
                            </span>
                            {scheduleStatus.schedule !== "none" ? (
                              <>
                                {scheduleStatus.isPaused ? (
                                  <span
                                    title={`${scheduleStatus.scheduleLabel} • Paused`}
                                    suppressHydrationWarning
                                    className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-800"
                                  >
                                    <Pause className="h-3 w-3" />
                                    {scheduleStatus.scheduleLabel} • Paused
                                  </span>
                                ) : scheduleStatus.isOverdue ? (
                                  <span
                                    title={`${scheduleStatus.scheduleLabel} • ${scheduleStatus.label}`}
                                    suppressHydrationWarning
                                    className="inline-flex items-center gap-1 rounded border border-alert-red/40 bg-alert-red/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-alert-red"
                                  >
                                    <Clock className="h-3 w-3" />
                                    OVERDUE
                                    <span className="font-normal">
                                      · {scheduleStatus.scheduleLabel} •{" "}
                                      {scheduleStatus.label}
                                    </span>
                                  </span>
                                ) : (
                                  <span
                                    title={`${scheduleStatus.scheduleLabel} • ${scheduleStatus.label}`}
                                    suppressHydrationWarning
                                    className="inline-flex items-center gap-1 rounded border border-action-green/25 bg-action-green/5 px-1.5 py-0.5 font-mono text-[11px] text-action-green"
                                  >
                                    <Clock className="h-3 w-3" />
                                    {scheduleStatus.scheduleLabel} •{" "}
                                    {scheduleStatus.label}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  disabled={togglingPauseId === qr.id}
                                  onClick={() =>
                                    handleToggleProductionPaused(qr)
                                  }
                                  title={
                                    scheduleStatus.isPaused
                                      ? "Click to resume scheduled alerts"
                                      : "Click to pause alerts while machine/mould is idle"
                                  }
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                                    scheduleStatus.isPaused
                                      ? "border-action-green/35 bg-surface text-action-green hover:bg-action-green/10"
                                      : "border-border bg-surface text-ink-muted hover:border-amber-500/40 hover:text-amber-800"
                                  }`}
                                >
                                  {togglingPauseId === qr.id ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  ) : scheduleStatus.isPaused ? (
                                    <Play className="h-2.5 w-2.5" />
                                  ) : (
                                    <Pause className="h-2.5 w-2.5" />
                                  )}
                                  {scheduleStatus.isPaused
                                    ? "Resume"
                                    : "Running"}
                                </button>
                              </>
                            ) : null}
                            {isIpqcConfig(qr.config_json) ? (
                              <button
                                type="button"
                                disabled={togglingMachineModeId === qr.id}
                                onClick={() => handleToggleMachineMode(qr)}
                                title="Toggle Machine Mode (allow product switching on scan)"
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                                  getQrIpqcMeta(qr).machine_mode
                                    ? "border-utility-blue/40 bg-utility-blue/10 text-utility-blue"
                                    : "border-border bg-surface text-ink-muted hover:text-ink"
                                }`}
                              >
                                {togglingMachineModeId === qr.id ? (
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                ) : null}
                                {getQrIpqcMeta(qr).machine_mode
                                  ? "Machine Mode: ON"
                                  : "Machine Mode: OFF"}
                              </button>
                            ) : null}
                          </div>
                          {qr.description ? (
                            <div className="mt-0.5 max-w-xs truncate text-xs text-ink-muted">
                              {qr.description}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <EquipmentStatusBadge
                            status={qr.current_status ?? "ok"}
                          />
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <TypeBadge type={qr.type} category={qr.category} />
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-ink">
                          {qr.short_code}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {(() => {
                            const summary = logSummaryByQrId.get(qr.id);
                            const logCount = summary?.count ?? 0;
                            const lastBy =
                              summary?.latest.inspector_name ??
                              qr.last_scanned_by ??
                              null;
                            const scanCount = qr.scan_count ?? 0;
                            return (
                              <div className="flex flex-col gap-0.5">
                                <span className="font-mono text-xs font-semibold text-ink">
                                  {scanCount}{" "}
                                  {scanCount === 1 ? "scan" : "scans"}
                                </span>
                                {lastBy ? (
                                  <span className="text-[11px] font-medium text-ink">
                                    By {lastBy}
                                  </span>
                                ) : null}
                                {qr.last_scanned_at ? (
                                  <span
                                    suppressHydrationWarning
                                    className="font-mono text-[10px] text-ink-muted"
                                  >
                                    {formatDateTime(qr.last_scanned_at)}
                                  </span>
                                ) : null}
                                {logCount > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLogQrFilter(qr.id);
                                      document
                                        .getElementById(
                                          "inspection-logs-heading",
                                        )
                                        ?.scrollIntoView({ behavior: "smooth" });
                                    }}
                                    className="mt-0.5 w-fit rounded border border-utility-blue/30 bg-utility-blue/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-utility-blue hover:bg-utility-blue/15"
                                  >
                                    {logCount}{" "}
                                    {logCount === 1 ? "log" : "logs"} →
                                  </button>
                                ) : scanCount > 0 ? (
                                  <span className="text-[10px] text-ink-muted">
                                    0 logs submitted
                                  </span>
                                ) : null}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-xs text-ink-muted">
                          {formatDate(qr.created_at)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="ml-auto flex max-w-[360px] flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAuditExport(qr, "pdf")}
                              disabled={exportingAuditKey !== null}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {exportingAuditKey === `${qr.id}:pdf` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-utility-blue" />
                              ) : (
                                <FileText className="h-3.5 w-3.5 text-utility-blue" />
                              )}
                              <span>Export Audit PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAuditExport(qr, "csv")}
                              disabled={exportingAuditKey !== null}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {exportingAuditKey === `${qr.id}:csv` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-action-green" />
                              ) : allowCsvExport ? (
                                <Download className="h-3.5 w-3.5 text-action-green" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 text-utility-blue" />
                              )}
                              <span>Export CSV</span>
                              {!allowCsvExport ? (
                                <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                                  Pro
                                </span>
                              ) : null}
                            </button>
                            <Link
                              href={`/studio/${qr.short_code}`}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              <span>Studio (Print)</span>
                            </Link>
                            <Link
                              href={`/q/${qr.short_code}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-utility-blue transition-colors hover:bg-canvas-muted"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Worker View</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleCopyLink(qr.short_code)}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-action-green" />
                                  <span className="text-action-green">
                                    Copied
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQr(qr)}
                              disabled={isDeleting}
                              aria-label={`Delete ${qr.title}`}
                              className="inline-flex items-center gap-1 rounded-md border border-alert-red/30 bg-surface px-2.5 py-1.5 text-xs font-medium text-alert-red transition-colors hover:bg-alert-red/5 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{isDeleting ? "..." : "Delete"}</span>
                            </button>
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
      </section>

      <section
        aria-labelledby="account-privacy-heading"
        className="mt-10 rounded-xl border border-border bg-surface p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="account-privacy-heading"
              className="text-base font-semibold text-ink"
            >
              Account &amp; Privacy
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Download a JSON copy of your account, QR codes, SOP steps, and
              inspection logs, or permanently delete your account and all
              associated data.{" "}
              <Link
                href="/privacy"
                className="font-medium text-ink underline hover:text-utility-blue"
              >
                Privacy Policy
              </Link>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isExportingAccount}
              onClick={async () => {
                setAccountActionError(null);
                setIsExportingAccount(true);
                try {
                  const res = await fetch("/api/account/export");
                  if (!res.ok) {
                    const data = (await res.json().catch(() => ({}))) as {
                      error?: string;
                    };
                    throw new Error(
                      data.error || "Failed to export account data.",
                    );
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
                    err instanceof Error
                      ? err.message
                      : "Failed to export account data.",
                  );
                } finally {
                  setIsExportingAccount(false);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
            >
              {isExportingAccount ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export My Data (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteConfirmEmail("");
                setDeleteConfirmText("");
                setDeleteAccountError(null);
                setIsDeleteAccountOpen(true);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-alert-red/40 bg-alert-red/10 px-3.5 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-alert-red/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Account &amp; All Data</span>
            </button>
          </div>
        </div>

        {accountActionError ? (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{accountActionError}</span>
          </div>
        ) : null}
      </section>

      {qrCodes.length > 0 ? (
        <section
          aria-labelledby="quick-templates-heading"
          className="mb-10 rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="quick-templates-heading"
                className="text-sm font-semibold text-ink"
              >
                Quick-Launch Industry Templates
              </h2>
              <p className="text-xs text-ink-muted">
                Spin up a ready-to-print SOP &amp; 5-point checklist QR in 1
                click.
              </p>
            </div>
            <Link
              href="/#templates"
              className="text-xs font-medium text-utility-blue hover:underline"
            >
              Customize in Workbench
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRY_TEMPLATES.map((template) => {
              const Icon = TEMPLATE_ICONS[template.id] ?? QrCode;
              const isLaunching = launchingTemplateId === template.id;
              return (
                <button
                  key={template.id}
                  type="button"
                  disabled={launchingTemplateId !== null}
                  onClick={() => handleQuickLaunchTemplate(template)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2.5 text-left transition-colors hover:border-action-green disabled:opacity-60"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-ink">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink">
                        {template.title}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">
                        {template.category}
                      </p>
                    </div>
                  </div>
                  {isLaunching ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-action-green" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 shrink-0 text-action-green" />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Staff Access (4-Digit PIN) */}
      <StaffAccessPanel />

      {/* Agent Ops & Integrations (REST API + HMAC Webhooks + MCP) */}
      <AgentOpsPanel plan={plan} />

      {/* Worker Inspection Logs */}
      <section aria-labelledby="inspection-logs-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="inspection-logs-heading"
              className="text-base font-semibold tracking-tight text-ink"
            >
              Worker Inspection Logs
            </h2>
            <p className="text-xs text-ink-muted">
              Live frontline worker submissions &amp; audit history across your
              Machine QRs.
            </p>
            {logQrFilter !== "all" ? (
              <div className="mt-1.5 inline-flex items-center gap-2 rounded-md border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1 text-xs text-utility-blue">
                <span>
                  Filtered to:{" "}
                  <strong>
                    {qrLookup.get(logQrFilter)?.title ?? "Selected QR"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setLogQrFilter("all")}
                  className="font-semibold underline hover:no-underline"
                >
                  Show all
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasIpqcLogs ? (
              <>
                <select
                  aria-label="Filter by Batch / Lot No."
                  value={batchLotFilter}
                  onChange={(e) => setBatchLotFilter(e.target.value)}
                  className="min-h-8 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus:border-utility-blue focus:outline-none"
                >
                  <option value="all">All Batches / Lots</option>
                  {batchLotOptions.map((lot) => (
                    <option key={lot} value={lot}>
                      Lot: {lot}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by Product Name"
                  value={productNameFilter}
                  onChange={(e) => setProductNameFilter(e.target.value)}
                  className="min-h-8 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus:border-utility-blue focus:outline-none"
                >
                  <option value="all">All Products</option>
                  {productNameOptions.map((name) => (
                    <option key={name} value={name}>
                      Product: {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by IPQC Disposition"
                  value={dispositionFilter}
                  onChange={(e) =>
                    setDispositionFilter(
                      e.target.value as
                        | "all"
                        | "hold"
                        | "rejected"
                        | "accepted"
                        | "pending_approval",
                    )
                  }
                  className="min-h-8 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink focus:border-utility-blue focus:outline-none"
                >
                  <option value="all">All Dispositions</option>
                  <option value="hold">Hold</option>
                  <option value="rejected">Rejected</option>
                  <option value="accepted">Accepted</option>
                  <option value="pending_approval">Pending Approval</option>
                </select>
              </>
            ) : null}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isPaid && logs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPaid ? (
                <Download className="h-3.5 w-3.5 text-utility-blue" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-utility-blue" />
              )}
              <span>Export CSV</span>
              {!isPaid ? (
                <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                  Pro
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {hasIpqcLogs &&
        (batchLotFilter !== "all" || productNameFilter !== "all") &&
        activeBatchIpqcLogs.length > 0 ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-utility-blue/30 bg-utility-blue/5 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-ink">
              {batchLotFilter !== "all" ? (
                <span className="font-semibold">
                  Batch / Lot: <span className="font-mono">{batchLotFilter}</span>
                </span>
              ) : null}
              {productNameFilter !== "all" ? (
                <span className="font-semibold">
                  Product:{" "}
                  <span className="font-mono">{productNameFilter}</span>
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
                onClick={async () => {
                  const qrForBatch = qrLookup.get(
                    activeBatchIpqcLogs[0].qr_code_id,
                  );
                  if (!qrForBatch) return;
                  setExportingIpqcKey(`batch-int:${batchLotFilter}`);
                  try {
                    await exportBatchIpqcPdf(
                      qrForBatch,
                      activeBatchIpqcLogs,
                      "internal",
                      plan,
                    );
                  } finally {
                    setExportingIpqcKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-ink transition-colors hover:bg-canvas-muted disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-utility-blue" />
                <span>Export Batch Internal PDF</span>
              </button>
              <button
                type="button"
                disabled={exportingIpqcKey !== null}
                onClick={async () => {
                  const qrForBatch = qrLookup.get(
                    activeBatchIpqcLogs[0].qr_code_id,
                  );
                  if (!qrForBatch) return;
                  setExportingIpqcKey(`batch-cust:${batchLotFilter}`);
                  try {
                    await exportBatchIpqcPdf(
                      qrForBatch,
                      activeBatchIpqcLogs,
                      "customer",
                      plan,
                    );
                  } finally {
                    setExportingIpqcKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-2.5 py-1.5 font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Batch Customer PDF</span>
              </button>
            </div>
          </div>
        ) : null}

        {csvUpgradePrompt && !isPaid ? (
          <div
            role="alert"
            className="mb-4 flex flex-col gap-3 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-utility-blue" />
              <span>
                CSV Inspection Log export is available on Pro (₹999/mo) and
                Business plans.
              </span>
            </div>
            <Link
              href="/pricing"
              className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
            >
              Upgrade to Pro
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : null}

        {visibleInspectionLogs.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <ClipboardCheck className="mx-auto h-8 w-8 text-ink-muted" />
            <p className="mt-3 text-sm font-medium text-ink">
              {logQrFilter !== "all"
                ? "No inspection logs submitted for this QR yet"
                : "No inspection logs submitted yet"}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              When workers scan a QR code and submit a check on{" "}
              <code className="font-mono">/q/[id]</code>, entries appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted/70 text-xs font-medium uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3">Worker Name</th>
                    <th className="px-4 py-3">QR Title</th>
                    <th className="px-4 py-3">Notes / Status</th>
                    <th className="px-4 py-3">Signature</th>
                    <th className="px-4 py-3">Submitted At</th>
                    {hasIpqcLogs ? (
                      <th className="px-4 py-3 text-right">IPQC Actions</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleInspectionLogs.map((log) => {
                    const qr = qrLookup.get(log.qr_code_id);
                    const signatureUrl = extractSignatureDataUrl(
                      log.step_results,
                    );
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
                          {isIpqcLog(log) ? (
                            (() => {
                              const ipqcPayload = sanitizeIpqcPayload(
                                log.ipqc_payload,
                              );
                              const disp = log.disposition ?? "accepted";
                              const dispStyle =
                                disp === "rejected"
                                  ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                                  : disp === "hold"
                                    ? "border-amber-500/40 bg-amber-500/10 text-amber-800"
                                    : "border-action-green/30 bg-action-green/10 text-action-green";
                              const dispLabel =
                                disp === "rejected"
                                  ? "Rejected"
                                  : disp === "hold"
                                    ? "Hold"
                                    : "Accepted";
                              return (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {log.report_no ? (
                                    <span className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
                                      {log.report_no}
                                    </span>
                                  ) : null}
                                  {log.batch_lot_no ? (
                                    <span className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                      Lot: {log.batch_lot_no}
                                    </span>
                                  ) : null}
                                  <span
                                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${dispStyle}`}
                                  >
                                    {dispLabel}
                                  </span>
                                  <span className="font-mono text-[11px] text-ink-muted">
                                    Rej: {ipqcPayload.summary.rejection_pct.toFixed(1)}%
                                  </span>
                                  {ipqcPayload.remarks.held_qty > 0 ? (
                                    <span className="rounded bg-alert-red/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-alert-red">
                                      Held: {ipqcPayload.remarks.held_qty}
                                    </span>
                                  ) : null}
                                  {log.approved_by_name ? (
                                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Approved by {log.approved_by_name}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                      <Clock className="h-3 w-3" />
                                      Pending QA Approval
                                    </span>
                                  )}
                                  {log.is_duplicate_photo ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                      Duplicate Photo Flagged
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })()
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <EquipmentStatusBadge
                                status={resolveLogEquipmentStatus(log)}
                              />
                              {log.notes ? (
                                <span className="max-w-md truncate text-xs text-ink-muted">
                                  {log.notes}
                                </span>
                              ) : (
                                <span className="text-xs text-ink-muted/70">
                                  No notes
                                </span>
                              )}
                              {(() => {
                                const safePhotoUrl = inspectionLink(log);
                                return safePhotoUrl ? (
                                  <a
                                    href={safePhotoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-1 text-xs font-medium text-utility-blue transition-colors hover:bg-canvas-muted"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={safePhotoUrl}
                                      alt={`Inspection proof by ${log.inspector_name}`}
                                      className="h-5 w-5 rounded object-cover"
                                    />
                                    <span>View Photo</span>
                                  </a>
                                ) : null;
                              })()}
                              {log.is_duplicate_photo ? (
                                <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                  Duplicate Photo Flagged
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {signatureUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewSignature({
                                  url: signatureUrl,
                                  workerName: log.inspector_name,
                                  submittedAt: formatDateTime(log.created_at),
                                })
                              }
                              title="Click to enlarge worker signature"
                              className="inline-flex items-center rounded border border-border bg-white p-0.5 transition-colors hover:border-utility-blue"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={signatureUrl}
                                alt={`Signature of ${log.inspector_name}`}
                                className="h-7 w-20 object-contain"
                              />
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-ink-muted/60">
                              —
                            </span>
                          )}
                        </td>
                        <td
                          suppressHydrationWarning
                          className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-ink-muted"
                        >
                          {formatDateTime(log.created_at)}
                        </td>
                        {hasIpqcLogs ? (
                          <td className="px-4 py-3.5 whitespace-nowrap text-right">
                            {isIpqcLog(log) && qr ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setApprovalModalLog(log)}
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                                    log.disposition === "hold"
                                      ? "bg-amber-500/15 text-amber-900 hover:bg-amber-500/25"
                                      : "bg-utility-blue/10 text-utility-blue hover:bg-utility-blue/20"
                                  }`}
                                >
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                  <span>
                                    {log.disposition === "hold"
                                      ? "Release Hold"
                                      : "Review & Approve"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={exportingIpqcKey !== null}
                                  onClick={async () => {
                                    setExportingIpqcKey(`int:${log.id}`);
                                    try {
                                      await exportInternalIpqcPdf(
                                        qr,
                                        log,
                                        plan,
                                      );
                                    } finally {
                                      setExportingIpqcKey(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted disabled:opacity-50"
                                >
                                  <FileText className="h-3 w-3 text-ink-muted" />
                                  <span>Internal QC PDF</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={exportingIpqcKey !== null}
                                  onClick={async () => {
                                    setExportingIpqcKey(`cust:${log.id}`);
                                    try {
                                      await exportCustomerIpqcPdf(
                                        qr,
                                        log,
                                        plan,
                                      );
                                    } finally {
                                      setExportingIpqcKey(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2 py-1 text-xs font-semibold text-action-green transition-colors hover:bg-action-green/20 disabled:opacity-50"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>Customer PDF</span>
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-xs text-ink-muted/60">
                                —
                              </span>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section
        aria-labelledby="account-privacy-heading"
        className="mt-10 rounded-xl border border-border bg-surface p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="account-privacy-heading"
              className="text-base font-semibold text-ink"
            >
              Account &amp; Privacy
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Download a JSON copy of your account, QR codes, SOP steps, and
              inspection logs, or permanently delete your account and all
              associated data.{" "}
              <Link
                href="/privacy"
                className="font-medium text-ink underline hover:text-utility-blue"
              >
                Privacy Policy
              </Link>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isExportingAccount}
              onClick={async () => {
                setAccountActionError(null);
                setIsExportingAccount(true);
                try {
                  const res = await fetch("/api/account/export");
                  if (!res.ok) {
                    const data = (await res.json().catch(() => ({}))) as {
                      error?: string;
                    };
                    throw new Error(
                      data.error || "Failed to export account data.",
                    );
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
                    err instanceof Error
                      ? err.message
                      : "Failed to export account data.",
                  );
                } finally {
                  setIsExportingAccount(false);
                }
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
            >
              {isExportingAccount ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export My Data (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDeleteConfirmEmail("");
                setDeleteConfirmText("");
                setDeleteAccountError(null);
                setIsDeleteAccountOpen(true);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-alert-red/40 bg-alert-red/10 px-3.5 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-alert-red/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete Account &amp; All Data</span>
            </button>
          </div>
        </div>

        {accountActionError ? (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{accountActionError}</span>
          </div>
        ) : null}
      </section>

      {selectedQrs.length > 0 ? (
        <div
          role="region"
          aria-label="Bulk QR actions"
          className="fixed inset-x-0 bottom-4 z-40 mx-auto max-w-2xl px-4"
        >
          <div className="space-y-2.5 rounded-xl border border-border bg-surface px-4 py-3 shadow-lg">
            {bulkPrintUpgradePrompt && !allowA4Print ? (
              <div
                role="alert"
                className="flex flex-col gap-2.5 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-3 py-2.5 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-utility-blue" />
                  <span>
                    A4 Bulk Sticker Sheet PDF is available on Pro (₹999/mo) and
                    Business plans.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/pricing"
                    className="inline-flex w-fit shrink-0 items-center gap-1 rounded-lg bg-action-green px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
                  >
                    <span>Upgrade to Pro</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setBulkPrintUpgradePrompt(false)}
                    aria-label="Dismiss upgrade prompt"
                    className="rounded p-1 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs font-semibold text-ink">
                {selectedQrs.length}{" "}
                {selectedQrs.length === 1 ? "Machine QR" : "Machine QRs"}{" "}
                selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!allowA4Print) {
                      setBulkPrintUpgradePrompt(true);
                      return;
                    }
                    setIsBulkPrintOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
                >
                  {allowA4Print ? (
                    <Printer className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  <span>
                    Print Selected QR Stickers (A4 PDF) · {selectedQrs.length}
                  </span>
                  {!allowA4Print ? (
                    <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
                      Pro
                    </span>
                  ) : null}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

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
            className="rounded p-1 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {previewSignature ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Worker signature preview"
          onClick={() => setPreviewSignature(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Worker Digital Signature
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {previewSignature.workerName} • {previewSignature.submittedAt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSignature(null)}
                aria-label="Close signature preview"
                className="rounded-md p-1 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex items-center justify-center rounded-lg border border-border bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewSignature.url}
                alt={`Digital signature of ${previewSignature.workerName}`}
                className="max-h-44 w-full object-contain"
              />
            </div>
          </div>
        </div>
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
                  This permanently deletes your account, all QR codes, SOP
                  steps, inspection logs, photos, staff PINs, API keys, and
                  webhooks. This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteAccountOpen(false)}
                aria-label="Close delete account modal"
                className="rounded-md p-1 text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink disabled:opacity-50"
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
                    throw new Error(
                      data.error || "Could not delete account.",
                    );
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
                  className="min-h-9 rounded-lg border border-border bg-canvas px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-50"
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
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-alert-red px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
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
              `QA disposition saved (${updatedLog.disposition ?? "accepted"}) by ${updatedLog.approved_by_name ?? "QA"}.`,
              "info",
            );
          }}
        />
      ) : null}

      {showProductLibraryModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="IPQC Product Library Manager"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  IPQC Product Library
                </h2>
                <p className="text-xs text-ink-muted">
                  Manage shared parts, specs, CSV bulk imports, and Master Sample photos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProductLibraryModal(false)}
                className="rounded-lg border border-border p-1.5 text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {productLibraryError ? (
              <div className="rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red">
                {productLibraryError}
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink">
                  {editingProductId ? "Edit Product" : "Add Product"}
                </span>
                {editingProductId ? (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="text-xs text-utility-blue hover:underline"
                  >
                    Cancel edit
                  </button>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Product Name *"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodPartNo}
                  onChange={(e) => setProdPartNo(e.target.value)}
                  placeholder="Part No."
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodClientName}
                  onChange={(e) => setProdClientName(e.target.value)}
                  placeholder="Client / Buyer Name"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodMaterialGrade}
                  onChange={(e) => setProdMaterialGrade(e.target.value)}
                  placeholder="Material Grade"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodStdWeight}
                  onChange={(e) => setProdStdWeight(e.target.value)}
                  placeholder="Std Weight (g)"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodWeightTol}
                  onChange={(e) => setProdWeightTol(e.target.value)}
                  placeholder="Weight Tol (e.g., ±0.5g)"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodCavityNos}
                  onChange={(e) => setProdCavityNos(e.target.value)}
                  placeholder="Cavity Nos"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodMasterRef}
                  onChange={(e) => setProdMasterRef(e.target.value)}
                  placeholder="Master Sample Ref"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-utility-blue">
                    {uploadingProdPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5 text-utility-blue" />
                    )}
                    <span>
                      {prodMasterPhotoUrl ? "Replace Photo" : "Master Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={handleProductMasterSampleUpload}
                    />
                  </label>
                  {prodMasterPhotoUrl ? (
                    <span className="truncate font-mono text-[10px] text-action-green">
                      Photo ready
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingProduct}
                  onClick={() => void handleSaveProduct()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingProduct ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  {editingProductId ? "Update Product" : "Add Product"}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-canvas p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink">
                  CSV Bulk Import
                </span>
                <span className="font-mono text-[10px] text-ink-muted">
                  name,part_no,client_name,material_grade,std_weight_g,weight_tolerance,cavity_nos
                </span>
              </div>
              <textarea
                rows={2}
                value={csvImportText}
                onChange={(e) => setCsvImportText(e.target.value)}
                placeholder="Cap 30mm,CAP-30,Apex Beverages,PP Homo,3.2,±0.1g,1-8"
                className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={importingCsv || !csvImportText.trim()}
                  onClick={() => void handleCsvImportProducts()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-utility-blue/40 bg-utility-blue/10 px-3 py-1.5 text-xs font-semibold text-utility-blue disabled:opacity-50"
                >
                  {importingCsv ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Import CSV Rows
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Saved Products ({productLibrary.length})
              </h3>
              {loadingProducts ? (
                <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading product library...
                </div>
              ) : productLibrary.length === 0 ? (
                <p className="py-3 text-xs text-ink-muted">
                  No products saved yet. Add one above or import via CSV.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border">
                  {productLibrary.map((prod) => (
                    <div
                      key={prod.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {prod.name}{" "}
                          {prod.part_no ? (
                            <span className="font-mono text-[11px] text-ink-muted">
                              ({prod.part_no})
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {prod.client_name ? `Client: ${prod.client_name} · ` : ""}
                          {prod.master_sample_ref
                            ? `Ref: ${prod.master_sample_ref}`
                            : "No Master Ref"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startEditProduct(prod)}
                          className="rounded border border-border px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(prod.id)}
                          className="rounded border border-alert-red/30 px-2 py-1 text-[11px] font-medium text-alert-red hover:bg-alert-red/10"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
