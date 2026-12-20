"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  ImagePlus,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Palette,
  Pause,
  Play,
  Plus,
  Printer,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { QrCodePreview } from "@/components/QrCodePreview";
import {
  QrBeautifyControls,
  QrLabelThemeGrid,
} from "@/components/QrLabelThemePicker";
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
import { canExportCsv, isPaidPlan } from "@/lib/billing/constants";
import {
  INSPECTION_SCHEDULE_OPTIONS,
  isProductionPaused,
  MAX_CUSTOM_INTERVAL_HOURS,
  MIN_CUSTOM_INTERVAL_HOURS,
  normalizeCustomIntervalHours,
  normalizeInspectionSchedule,
  resolveQrScheduleConfig,
  type InspectionSchedule,
} from "@/lib/inspection-schedule";
import {
  DEFAULT_VISUAL_DEFECTS,
  extractIpqcConfig,
  isIpqcConfig,
  type IpqcDimensionSpec,
  type IpqcFitmentSpec,
  type IpqcProductSpecs,
} from "@/lib/ipqc-schema";
import {
  downloadStickerPng,
  downloadStickerSvg,
  downloadThemedLabelPng,
  downloadThemedLabelSvg,
  type StudioLayoutPreset,
} from "@/lib/qr-export";
import {
  extractLabelThemeFromConfig,
  type QrDotStyle,
  type QrLabelThemeId,
  type QrThemeColorId,
} from "@/lib/qr-label-themes";
import {
  EMPTY_FOLDER_SUGGESTIONS,
  getDemoQrRecord,
  getDemoSopSteps,
  getLocalFolderSuggestions,
  getLocalInspectionLogs,
  getLocalQrRecord,
  getLocalSopSteps,
  getQrFolder,
  getQrFolderRaw,
  getQrScanUrl,
  saveLocalQrRecord,
  saveLocalSopSteps,
} from "@/lib/qr-utils";
import { createClient } from "@/lib/supabase/client";
import type { PaperFormField, VideoSopChecklistItem } from "@/types/ai";
import type { Json, PlanTier } from "@/types/database";
import type {
  InspectionLogRow,
  IpqcProductRow,
  QrCodeRow,
  SopStepRow,
} from "@/types/qr";

interface StudioClientProps {
  routeId: string;
  initialRecord: QrCodeRow | null;
  initialSteps?: SopStepRow[];
  supabaseConfigured: boolean;
  isAuthenticated: boolean;
  userPlan: PlanTier | null;
  currentUserId: string | null;
  existingFolders?: string[];
}

type LogoMode = "fastcc" | "custom" | "none";
type StudioTab = "sop" | "design" | "folder";

interface EditableSopStep {
  localKey: string;
  id: string | null;
  title: string;
  instruction: string;
  isCritical: boolean;
  timestampSec: number | null;
  originalTitle: string;
  originalInstruction: string;
  translationsJson: Json;
}

interface EditablePaperField {
  id: string;
  label: string;
  originalLabel: string;
  type: PaperFormField["type"];
  required: boolean;
  translations: Record<string, string>;
}

const DEFAULT_SUBTITLE = "Scan for Hindi/English Steps";

const LAYOUT_PRESETS: {
  id: StudioLayoutPreset;
  label: string;
  dimensions: string;
}[] = [
  {
    id: "a4-poster",
    label: "A4 Wall Poster",
    dimensions: "210 × 297 mm",
  },
  {
    id: "equipment-plate",
    label: "Machine Equipment Plate",
    dimensions: "150 × 112 mm",
  },
  {
    id: "thermal-sticker",
    label: "Compact Thermal Sticker",
    dimensions: "58 × 86 mm",
  },
];

const STUDIO_TABS: readonly {
  id: StudioTab;
  label: string;
  icon: typeof ClipboardList;
}[] = [
  { id: "sop", label: "SOP & Details", icon: ClipboardList },
  { id: "design", label: "Design & Logo", icon: Palette },
  { id: "folder", label: "Folder & Alerts", icon: Folder },
];

const subscribeNoop = () => () => {};
const EMPTY_INSPECTION_LOGS: InspectionLogRow[] = [];
const EMPTY_SOP_STEPS: SopStepRow[] = [];
const EMPTY_IPQC_DIMENSIONS: IpqcDimensionSpec[] = [];
const EMPTY_IPQC_FITMENTS: IpqcFitmentSpec[] = [];

function isConfigObject(
  value: unknown,
): value is Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractManagerWhatsapp(config: Json): string {
  if (!isConfigObject(config)) return "";
  return typeof config.manager_whatsapp === "string"
    ? config.manager_whatsapp
    : "";
}

function extractLabelSubtitle(config: Json): string {
  if (!isConfigObject(config)) return DEFAULT_SUBTITLE;
  return typeof config.label_subtitle === "string" &&
    config.label_subtitle.trim()
    ? config.label_subtitle
    : DEFAULT_SUBTITLE;
}

function extractLogoMode(config: Json): LogoMode {
  if (!isConfigObject(config)) return "fastcc";
  const raw = config.logo_mode;
  if (raw === "custom" || raw === "none" || raw === "fastcc") {
    return raw;
  }
  if (
    typeof config.customLogoDataUrl === "string" &&
    config.customLogoDataUrl.startsWith("data:image/")
  ) {
    return "custom";
  }
  return "fastcc";
}

function extractCustomLogoDataUrl(config: Json): string | null {
  if (!isConfigObject(config)) return null;
  const raw = config.customLogoDataUrl;
  if (typeof raw === "string" && raw.startsWith("data:image/")) {
    return raw;
  }
  return null;
}

function compressLogoFileToDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        resolve(null);
        return;
      }
      const rawDataUrl = reader.result;
      if (
        file.type === "image/svg+xml" ||
        rawDataUrl.length <= 45_000
      ) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(
          1,
          maxSide / Math.max(1, img.naturalWidth, img.naturalHeight),
        );
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function extractUrlTarget(record: QrCodeRow): string {
  if (isConfigObject(record.config_json)) {
    if (
      typeof record.config_json.url === "string" &&
      record.config_json.url.trim()
    ) {
      return record.config_json.url.trim();
    }
    if (
      typeof record.config_json.fileUrl === "string" &&
      record.config_json.fileUrl.trim()
    ) {
      return record.config_json.fileUrl.trim();
    }
  }
  return record.description?.trim() ?? "";
}

function extractSummary(record: QrCodeRow): string {
  if (isConfigObject(record.config_json)) {
    if (
      typeof record.config_json.summary === "string" &&
      record.config_json.summary.trim()
    ) {
      return record.config_json.summary.trim();
    }
  }
  return record.description?.trim() ?? "";
}

function extractChecklist(config: Json): VideoSopChecklistItem[] {
  if (!isConfigObject(config) || !Array.isArray(config.checklist)) {
    return [];
  }
  return config.checklist.filter(isConfigObject).map((item) => ({
    label:
      typeof item.label === "string" && item.label.trim()
        ? item.label.trim()
        : "",
    required: typeof item.required === "boolean" ? item.required : true,
  }));
}

function extractPaperFields(config: Json): EditablePaperField[] {
  if (!isConfigObject(config) || !Array.isArray(config.fields)) {
    return [];
  }
  return config.fields.filter(isConfigObject).map((item, idx) => {
    const rawType = item.type;
    const type: PaperFormField["type"] =
      rawType === "pass_fail" ||
      rawType === "text" ||
      rawType === "number" ||
      rawType === "photo"
        ? rawType
        : "pass_fail";

    const translations: Record<string, string> = {};
    if (isConfigObject(item.translations)) {
      for (const [langKey, val] of Object.entries(item.translations)) {
        if (typeof val === "string" && val.trim()) {
          translations[langKey] = val.trim();
        }
      }
    }

    const label =
      typeof item.label === "string" && item.label.trim()
        ? item.label.trim()
        : `Check ${idx + 1}`;

    return {
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `field_${idx + 1}`,
      label,
      originalLabel: label,
      type,
      required: typeof item.required === "boolean" ? item.required : true,
      translations,
    };
  });
}

function toEditableSteps(steps: readonly SopStepRow[]): EditableSopStep[] {
  return steps.map((step, index) => ({
    localKey: step.id || `step-${index + 1}`,
    id: step.id || null,
    title: step.title,
    instruction: step.instruction ?? "",
    isCritical: Boolean(step.is_critical),
    timestampSec: step.timestamp_sec ?? null,
    originalTitle: step.title,
    originalInstruction: step.instruction ?? "",
    translationsJson: step.translations_json ?? {},
  }));
}

function serializeEditableSteps(steps: readonly EditableSopStep[]): string {
  return JSON.stringify(
    steps.map((step) => ({
      title: step.title.trim(),
      instruction: step.instruction.trim(),
      isCritical: step.isCritical,
    })),
  );
}

function normalizeDestinationUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function prepareMasterSampleImage(
  file: File,
): Promise<{ blob: Blob; ext: string; mime: string } | null> {
  return new Promise((resolve) => {
    if (!file.type.startsWith("image/")) {
      resolve(null);
      return;
    }
    const allowedDirect =
      file.type === "image/jpeg" ||
      file.type === "image/png" ||
      file.type === "image/webp";
    if (allowedDirect && file.size <= 1_800_000) {
      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      resolve({ blob: file, ext, mime: file.type });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const maxSide = 1440;
        const scale = Math.min(
          1,
          maxSide / Math.max(1, img.naturalWidth, img.naturalHeight),
        );
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(null);
              return;
            }
            resolve({ blob, ext: "jpg", mime: "image/jpeg" });
          },
          "image/jpeg",
          0.86,
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(blob);
  });
}

export function StudioClient({
  routeId,
  initialRecord,
  initialSteps = EMPTY_SOP_STEPS,
  supabaseConfigured,
  isAuthenticated,
  userPlan,
  currentUserId,
  existingFolders = [],
}: StudioClientProps) {
  const router = useRouter();

  const localRecord = useSyncExternalStore(
    subscribeNoop,
    () => (initialRecord ? null : getLocalQrRecord(routeId)),
    () => null,
  );

  const localSteps = useSyncExternalStore(
    subscribeNoop,
    () => {
      if (initialRecord) return EMPTY_SOP_STEPS;
      const key = localRecord?.short_code ?? routeId;
      const stored = getLocalSopSteps(key);
      return stored.length > 0 ? stored : EMPTY_SOP_STEPS;
    },
    () => EMPTY_SOP_STEPS,
  );

  const demoRecord = useMemo(() => getDemoQrRecord(routeId), [routeId]);
  const demoSteps = useMemo(() => getDemoSopSteps(), []);

  const [savedRecordOverride, setSavedRecordOverride] =
    useState<QrCodeRow | null>(null);
  const [savedStepsOverride, setSavedStepsOverride] = useState<
    SopStepRow[] | null
  >(null);

  const baseRecord = initialRecord ?? localRecord ?? demoRecord;
  const record = savedRecordOverride ?? baseRecord;
  const baseSteps =
    initialSteps.length > 0
      ? initialSteps
      : localSteps.length > 0
        ? localSteps
        : !initialRecord && !localRecord && baseRecord.type === "video_sop"
          ? demoSteps
          : EMPTY_SOP_STEPS;
  const activeSteps = savedStepsOverride ?? baseSteps;

  const isLocalFallback = !initialRecord;
  const isDemoFallback = !initialRecord && !localRecord;
  const safeShortCode = record.short_code || routeId || "demo";
  const isPaidUser = userPlan !== null && isPaidPlan(userPlan);
  const isOwner = Boolean(
    currentUserId &&
      record.user_id &&
      currentUserId === record.user_id &&
      !isLocalFallback,
  );
  const canPersistChanges = isOwner || (isLocalFallback && !isDemoFallback);
  const isUrlQr =
    record.type === "url" ||
    (record.type === "standard" && record.category === "url");
  const isIpqcQr = isIpqcConfig(record.config_json);
  const isPaused = isProductionPaused(record);

  const [activeTab, setActiveTab] = useState<StudioTab>("sop");
  const [preset, setPreset] = useState<StudioLayoutPreset>("equipment-plate");

  // Editable SOP & Details fields (override-based so SSR/localStorage hydration stays clean)
  const [headerTitleOverride, setHeaderTitleOverride] = useState<string | null>(
    null,
  );
  const [subtitleOverride, setSubtitleOverride] = useState<string | null>(null);
  const [urlTargetOverride, setUrlTargetOverride] = useState<string | null>(
    null,
  );
  const [categoryOverride, setCategoryOverride] = useState<string | null>(null);
  const [summaryOverride, setSummaryOverride] = useState<string | null>(null);
  const [stepsOverride, setStepsOverride] = useState<EditableSopStep[] | null>(
    null,
  );
  const [checklistOverride, setChecklistOverride] = useState<
    VideoSopChecklistItem[] | null
  >(null);
  const [paperFieldsOverride, setPaperFieldsOverride] = useState<
    EditablePaperField[] | null
  >(null);
  const [ipqcSpecsOverride, setIpqcSpecsOverride] =
    useState<IpqcProductSpecs | null>(null);
  const [ipqcDimensionsOverride, setIpqcDimensionsOverride] = useState<
    IpqcDimensionSpec[] | null
  >(null);
  const [ipqcFitmentsOverride, setIpqcFitmentsOverride] = useState<
    IpqcFitmentSpec[] | null
  >(null);
  const [uploadingMasterSample, setUploadingMasterSample] = useState(false);
  const [masterSampleError, setMasterSampleError] = useState<string | null>(
    null,
  );
  const [savingPause, setSavingPause] = useState(false);

  // Editable Folder, Schedule & Alert fields
  const [folderOverride, setFolderOverride] = useState<string | null>(null);
  const [scheduleOverride, setScheduleOverride] =
    useState<InspectionSchedule | null>(null);
  const [customIntervalHoursOverride, setCustomIntervalHoursOverride] =
    useState<number | null>(null);
  const [machineModeOverride, setMachineModeOverride] = useState<
    boolean | null
  >(null);
  const [managerWhatsappOverride, setManagerWhatsappOverride] = useState<
    string | null
  >(null);

  // 1-Line AI Workflow Patch Bar
  const [aiPatchInstruction, setAiPatchInstruction] = useState("");
  const [isPatchingWorkflow, setIsPatchingWorkflow] = useState(false);
  const [aiPatchNotice, setAiPatchNotice] = useState<string | null>(null);
  const [aiPatchError, setAiPatchError] = useState<string | null>(null);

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

  // Editable Design & Logo fields
  const [labelThemeOverride, setLabelThemeOverride] =
    useState<QrLabelThemeId | null>(null);
  const [themeColorOverride, setThemeColorOverride] =
    useState<QrThemeColorId | null>(null);
  const [dotStyleOverride, setDotStyleOverride] = useState<QrDotStyle | null>(
    null,
  );

  const initialTitle = record.title || "Operations SOP";
  const initialSubtitle = extractLabelSubtitle(record.config_json);
  const initialUrlTarget = extractUrlTarget(record);
  const initialCategory = record.category || "Operations";
  const initialSummary = extractSummary(record);
  const initialEditableSteps = useMemo(
    () => toEditableSteps(activeSteps),
    [activeSteps],
  );
  const initialChecklist = useMemo(
    () => extractChecklist(record.config_json),
    [record.config_json],
  );
  const initialPaperFields = useMemo(
    () => extractPaperFields(record.config_json),
    [record.config_json],
  );
  const initialIpqcConfig = useMemo(
    () => (isIpqcQr ? extractIpqcConfig(record.config_json) : null),
    [isIpqcQr, record.config_json],
  );
  const initialFolder = getQrFolderRaw(record);
  const initialScheduleConfig = useMemo(
    () => resolveQrScheduleConfig(record.config_json),
    [record.config_json],
  );
  const initialSchedule = initialScheduleConfig.schedule;
  const initialCustomIntervalHours =
    initialScheduleConfig.custom_interval_hours ?? 24;
  const initialMachineMode = useMemo(() => {
    if (
      typeof record.config_json === "object" &&
      record.config_json !== null &&
      !Array.isArray(record.config_json)
    ) {
      const ipqc = (record.config_json as Record<string, unknown>).ipqc;
      if (typeof ipqc === "object" && ipqc !== null && !Array.isArray(ipqc)) {
        return (ipqc as Record<string, unknown>).machine_mode === true;
      }
    }
    return false;
  }, [record.config_json]);
  const initialManagerWhatsapp = extractManagerWhatsapp(record.config_json);
  const initialThemeConfig = extractLabelThemeFromConfig(record.config_json);
  const initialLogoMode = extractLogoMode(record.config_json);
  const initialCustomLogoDataUrl = extractCustomLogoDataUrl(record.config_json);

  const headerTitle = headerTitleOverride ?? initialTitle;
  const subtitle = subtitleOverride ?? initialSubtitle;
  const urlTarget = urlTargetOverride ?? initialUrlTarget;
  const category = categoryOverride ?? initialCategory;
  const summary = summaryOverride ?? initialSummary;
  const editableSteps = stepsOverride ?? initialEditableSteps;
  const editableChecklist = checklistOverride ?? initialChecklist;
  const editablePaperFields = paperFieldsOverride ?? initialPaperFields;
  const ipqcSpecs =
    ipqcSpecsOverride ?? initialIpqcConfig?.ipqc_specs ?? null;
  const ipqcDimensions =
    ipqcDimensionsOverride ??
    initialIpqcConfig?.ipqc_dimensions ??
    EMPTY_IPQC_DIMENSIONS;
  const ipqcFitments =
    ipqcFitmentsOverride ??
    initialIpqcConfig?.ipqc_fitments ??
    EMPTY_IPQC_FITMENTS;
  const folderValue = folderOverride ?? initialFolder;
  const inspectionSchedule = scheduleOverride ?? initialSchedule;
  const customIntervalHours =
    customIntervalHoursOverride ?? initialCustomIntervalHours;
  const machineMode = machineModeOverride ?? initialMachineMode;
  const managerWhatsapp = managerWhatsappOverride ?? initialManagerWhatsapp;
  const labelTheme = labelThemeOverride ?? initialThemeConfig.labelTheme;
  const themeColor = themeColorOverride ?? initialThemeConfig.themeColor;
  const dotStyle = dotStyleOverride ?? initialThemeConfig.dotStyle;

  const activeFolderLabel =
    folderValue.trim() && folderValue.trim().toLowerCase() !== "unassigned"
      ? folderValue.trim()
      : getQrFolder(record);

  const localFolderSuggestions = useSyncExternalStore(
    subscribeNoop,
    getLocalFolderSuggestions,
    () => EMPTY_FOLDER_SUGGESTIONS,
  );
  const [savedFolders, setSavedFolders] = useState<string[]>([]);
  const [newChecklistLabel, setNewChecklistLabel] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [logoModeOverride, setLogoModeOverride] = useState<LogoMode | null>(
    null,
  );
  const [customLogoOverride, setCustomLogoOverride] = useState<string | null>(
    null,
  );
  const logoMode = logoModeOverride ?? initialLogoMode;
  const customLogoDataUrl = customLogoOverride ?? initialCustomLogoDataUrl;
  const [watermarkOverride, setWatermarkOverride] = useState<boolean | null>(
    null,
  );
  const [savingWatermark, setSavingWatermark] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<"png" | "svg" | null>(null);
  const [showProPrompt, setShowProPrompt] = useState(false);
  const [auditDateRange, setAuditDateRange] = useState<AuditDateRange>("all");
  const [remoteAuditLogs, setRemoteAuditLogs] = useState<
    InspectionLogRow[] | null
  >(null);
  const [auditLoadError, setAuditLoadError] = useState(false);
  const [exportingAudit, setExportingAudit] = useState<"pdf" | "csv" | null>(
    null,
  );
  const [auditMessage, setAuditMessage] = useState<{
    text: string;
    tone: "info" | "error";
  } | null>(null);

  const stepsDirty = useMemo(
    () =>
      stepsOverride !== null &&
      serializeEditableSteps(stepsOverride) !==
        serializeEditableSteps(initialEditableSteps),
    [stepsOverride, initialEditableSteps],
  );

  const hasUnsavedChanges = useMemo(() => {
    if (headerTitle.trim() !== initialTitle.trim()) return true;
    if (subtitle.trim() !== initialSubtitle.trim()) return true;
    if (isUrlQr) {
      if (
        normalizeDestinationUrl(urlTarget) !==
        normalizeDestinationUrl(initialUrlTarget)
      ) {
        return true;
      }
    } else {
      if (category.trim() !== initialCategory.trim()) return true;
      if (summary.trim() !== initialSummary.trim()) return true;
      if (stepsDirty) return true;
      if (
        JSON.stringify(editableChecklist) !== JSON.stringify(initialChecklist)
      ) {
        return true;
      }
      if (
        JSON.stringify(
          editablePaperFields.map((f) => ({
            id: f.id,
            label: f.label.trim(),
            required: f.required,
          })),
        ) !==
        JSON.stringify(
          initialPaperFields.map((f) => ({
            id: f.id,
            label: f.label.trim(),
            required: f.required,
          })),
        )
      ) {
        return true;
      }
    }
    if (folderValue.trim() !== initialFolder.trim()) return true;
    if (inspectionSchedule !== initialSchedule) return true;
    if (
      inspectionSchedule === "custom" &&
      customIntervalHours !== initialCustomIntervalHours
    ) {
      return true;
    }
    if (isIpqcQr && machineMode !== initialMachineMode) return true;
    if (managerWhatsapp.trim() !== initialManagerWhatsapp.trim()) return true;
    if (labelTheme !== initialThemeConfig.labelTheme) return true;
    if (themeColor !== initialThemeConfig.themeColor) return true;
    if (dotStyle !== initialThemeConfig.dotStyle) return true;
    if (isPaidUser) {
      if (logoMode !== initialLogoMode) return true;
      if (customLogoDataUrl !== initialCustomLogoDataUrl) return true;
    }
    if (isIpqcQr && initialIpqcConfig && ipqcSpecs) {
      if (
        JSON.stringify(ipqcSpecs) !==
        JSON.stringify(initialIpqcConfig.ipqc_specs)
      ) {
        return true;
      }
      if (
        JSON.stringify(ipqcDimensions) !==
        JSON.stringify(initialIpqcConfig.ipqc_dimensions)
      ) {
        return true;
      }
      if (
        JSON.stringify(ipqcFitments) !==
        JSON.stringify(initialIpqcConfig.ipqc_fitments)
      ) {
        return true;
      }
    }
    return false;
  }, [
    headerTitle,
    initialTitle,
    subtitle,
    initialSubtitle,
    isUrlQr,
    urlTarget,
    initialUrlTarget,
    category,
    initialCategory,
    summary,
    initialSummary,
    stepsDirty,
    editableChecklist,
    initialChecklist,
    editablePaperFields,
    initialPaperFields,
    folderValue,
    initialFolder,
    inspectionSchedule,
    initialSchedule,
    customIntervalHours,
    initialCustomIntervalHours,
    machineMode,
    initialMachineMode,
    managerWhatsapp,
    initialManagerWhatsapp,
    labelTheme,
    initialThemeConfig.labelTheme,
    themeColor,
    initialThemeConfig.themeColor,
    dotStyle,
    initialThemeConfig.dotStyle,
    isPaidUser,
    logoMode,
    initialLogoMode,
    customLogoDataUrl,
    initialCustomLogoDataUrl,
    isIpqcQr,
    initialIpqcConfig,
    ipqcSpecs,
    ipqcDimensions,
    ipqcFitments,
  ]);

  const allLocalLogs = useSyncExternalStore(
    subscribeNoop,
    () =>
      isLocalFallback && !isDemoFallback
        ? getLocalInspectionLogs()
        : EMPTY_INSPECTION_LOGS,
    () => EMPTY_INSPECTION_LOGS,
  );

  const localAuditLogs = useMemo(
    () =>
      isLocalFallback && !isDemoFallback
        ? allLocalLogs.filter((entry) => entry.qr_code_id === record.id)
        : [],
    [allLocalLogs, isLocalFallback, isDemoFallback, record.id],
  );

  useEffect(() => {
    if (!isOwner || !supabaseConfigured) return;
    let cancelled = false;

    async function loadOwnerAuditLogs() {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("inspection_logs")
          .select("*")
          .eq("qr_code_id", record.id)
          .order("created_at", { ascending: false })
          .limit(250);

        if (cancelled) return;
        if (error) {
          setAuditLoadError(true);
          return;
        }
        setRemoteAuditLogs(data ?? []);
      } catch {
        if (!cancelled) {
          setAuditLoadError(true);
        }
      }
    }

    void loadOwnerAuditLogs();
    return () => {
      cancelled = true;
    };
  }, [isOwner, supabaseConfigured, record.id]);

  const effectiveAuditLogs = useMemo(() => {
    if (isOwner && supabaseConfigured) {
      return remoteAuditLogs ?? [];
    }
    if (isLocalFallback && !isDemoFallback) {
      return localAuditLogs;
    }
    return [];
  }, [
    isOwner,
    supabaseConfigured,
    remoteAuditLogs,
    isLocalFallback,
    isDemoFallback,
    localAuditLogs,
  ]);

  const filteredAuditLogs = useMemo(
    () => filterLogsByDateRange(effectiveAuditLogs, auditDateRange),
    [effectiveAuditLogs, auditDateRange],
  );

  const isLoadingOwnerLogs =
    isOwner && supabaseConfigured && remoteAuditLogs === null && !auditLoadError;

  const effectiveWatermark = isPaidUser
    ? (watermarkOverride ?? record.show_watermark)
    : true;

  const activeLogoSrc = !isPaidUser
    ? "/fastcc-logo.png"
    : logoMode === "fastcc"
      ? "/fastcc-logo.png"
      : logoMode === "custom"
        ? customLogoDataUrl
        : null;

  const scanUrl = getQrScanUrl(safeShortCode);

  const folderSuggestions = useMemo(() => {
    const combined = new Set<string>([
      ...existingFolders,
      ...localFolderSuggestions,
      ...savedFolders,
    ]);
    const currentTrimmed = initialFolder.trim();
    if (
      currentTrimmed &&
      currentTrimmed.toLowerCase() !== "unassigned"
    ) {
      combined.add(currentTrimmed);
    }
    return Array.from(combined).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" }),
    );
  }, [existingFolders, localFolderSuggestions, savedFolders, initialFolder]);

  const selectedFolderOption = useMemo(() => {
    const trimmed = folderValue.trim();
    if (!trimmed || trimmed.toLowerCase() === "unassigned") {
      return "";
    }
    const matched = folderSuggestions.find(
      (f) => f.toLowerCase() === trimmed.toLowerCase(),
    );
    return matched ?? "__custom__";
  }, [folderValue, folderSuggestions]);

  function clearSaveNotices() {
    setSaveToast(null);
    setSaveError(null);
  }

  function updateStep(
    index: number,
    patch: Partial<Pick<EditableSopStep, "title" | "instruction" | "isCritical">>,
  ) {
    clearSaveNotices();
    setStepsOverride((prev) => {
      const current = prev ?? initialEditableSteps;
      return current.map((step, idx) =>
        idx === index ? { ...step, ...patch } : step,
      );
    });
  }

  function addStep() {
    clearSaveNotices();
    setStepsOverride((prev) => {
      const current = prev ?? initialEditableSteps;
      return [
        ...current,
        {
          localKey: `new-step-${Date.now()}-${current.length + 1}`,
          id: null,
          title: "",
          instruction: "",
          isCritical: false,
          timestampSec: null,
          originalTitle: "",
          originalInstruction: "",
          translationsJson: {},
        },
      ];
    });
  }

  function removeStep(index: number) {
    clearSaveNotices();
    setStepsOverride((prev) => {
      const current = prev ?? initialEditableSteps;
      return current.filter((_, idx) => idx !== index);
    });
  }

  function moveStep(index: number, direction: -1 | 1) {
    clearSaveNotices();
    setStepsOverride((prev) => {
      const current = [...(prev ?? initialEditableSteps)];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= current.length) return current;
      const [moved] = current.splice(index, 1);
      current.splice(targetIndex, 0, moved);
      return current;
    });
  }

  function addChecklistItem() {
    const trimmed = newChecklistLabel.trim();
    if (!trimmed) return;
    clearSaveNotices();
    setChecklistOverride((prev) => [
      ...(prev ?? initialChecklist),
      { label: trimmed, required: true },
    ]);
    setNewChecklistLabel("");
  }

  function updateChecklistItem(
    index: number,
    patch: Partial<VideoSopChecklistItem>,
  ) {
    clearSaveNotices();
    setChecklistOverride((prev) => {
      const current = prev ?? initialChecklist;
      return current.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item,
      );
    });
  }

  function removeChecklistItem(index: number) {
    clearSaveNotices();
    setChecklistOverride((prev) => {
      const current = prev ?? initialChecklist;
      return current.filter((_, idx) => idx !== index);
    });
  }

  function updatePaperField(
    index: number,
    patch: Partial<Pick<EditablePaperField, "label" | "required">>,
  ) {
    clearSaveNotices();
    setPaperFieldsOverride((prev) => {
      const current = prev ?? initialPaperFields;
      return current.map((field, idx) =>
        idx === index ? { ...field, ...patch } : field,
      );
    });
  }

  function updateIpqcSpecField(key: keyof IpqcProductSpecs, value: string) {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcSpecsOverride((prev) => ({
      ...(prev ?? initialIpqcConfig.ipqc_specs),
      [key]: value,
    }));
  }

  function addIpqcDimension() {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcDimensionsOverride((prev) => [
      ...(prev ?? initialIpqcConfig.ipqc_dimensions),
      { drawing_ref: "", nominal_tol_mm: "", instrument_gauge_id: "" },
    ]);
  }

  function updateIpqcDimension(
    index: number,
    patch: Partial<IpqcDimensionSpec>,
  ) {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcDimensionsOverride((prev) => {
      const current = prev ?? initialIpqcConfig.ipqc_dimensions;
      return current.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row,
      );
    });
  }

  function removeIpqcDimension(index: number) {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcDimensionsOverride((prev) => {
      const current = prev ?? initialIpqcConfig.ipqc_dimensions;
      return current.filter((_, idx) => idx !== index);
    });
  }

  function addIpqcFitment() {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcFitmentsOverride((prev) => [
      ...(prev ?? initialIpqcConfig.ipqc_fitments),
      { check_fixture_id: "", acceptance_criteria: "" },
    ]);
  }

  function updateIpqcFitment(index: number, patch: Partial<IpqcFitmentSpec>) {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcFitmentsOverride((prev) => {
      const current = prev ?? initialIpqcConfig.ipqc_fitments;
      return current.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row,
      );
    });
  }

  function removeIpqcFitment(index: number) {
    if (!initialIpqcConfig) return;
    clearSaveNotices();
    setIpqcFitmentsOverride((prev) => {
      const current = prev ?? initialIpqcConfig.ipqc_fitments;
      return current.filter((_, idx) => idx !== index);
    });
  }

  async function persistMasterSamplePhotoUrl(nextPhotoUrl: string) {
    const baseCfg: Record<string, Json | undefined> = isConfigObject(
      record.config_json,
    )
      ? { ...record.config_json }
      : {};
    const existingSpecs = isConfigObject(baseCfg.ipqc_specs)
      ? { ...baseCfg.ipqc_specs }
      : { ...(initialIpqcConfig?.ipqc_specs ?? {}) };
    existingSpecs.master_sample_photo_url = nextPhotoUrl;
    baseCfg.qc_mode = "ipqc";
    baseCfg.ipqc_specs = existingSpecs as unknown as Json;
    const nextConfigJson = baseCfg as Json;

    if (isOwner && supabaseConfigured) {
      const supabase = createClient();
      const { data: updatedQr, error } = await supabase
        .from("qr_codes")
        .update({ config_json: nextConfigJson })
        .eq("id", record.id)
        .select()
        .single();
      if (error) {
        throw new Error(error.message);
      }
      if (updatedQr) {
        saveLocalQrRecord(updatedQr);
        setSavedRecordOverride(updatedQr);
      }
      router.refresh();
    } else if (canPersistChanges) {
      const updatedLocal: QrCodeRow = {
        ...record,
        config_json: nextConfigJson,
        updated_at: new Date().toISOString(),
      };
      saveLocalQrRecord(updatedLocal);
      setSavedRecordOverride(updatedLocal);
    }

    setIpqcSpecsOverride((prev) =>
      prev ? { ...prev, master_sample_photo_url: nextPhotoUrl } : null,
    );
  }

  async function handleMasterSampleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !initialIpqcConfig) return;

    setMasterSampleError(null);
    clearSaveNotices();

    if (!canPersistChanges) {
      setMasterSampleError(
        isAuthenticated
          ? "Preview only — sign in as the QR owner to upload a Master Sample photo."
          : "Demo preview — sign in and create your own IPQC QR to upload a Master Sample photo.",
      );
      return;
    }

    setUploadingMasterSample(true);
    try {
      const prepared = await prepareMasterSampleImage(file);
      if (!prepared) {
        setMasterSampleError("Please select a valid image file (JPG, PNG, or WebP).");
        return;
      }

      if (isOwner && supabaseConfigured) {
        const form = new FormData();
        form.set(
          "photo",
          new File([prepared.blob], `master-sample.${prepared.ext}`, {
            type: prepared.mime,
          }),
        );
        const res = await fetch(
          `/api/qr/${encodeURIComponent(record.id)}/master-sample`,
          { method: "POST", body: form },
        );
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          masterSamplePhotoUrl?: string;
          qr?: QrCodeRow;
        } | null;
        if (!res.ok || !body?.masterSamplePhotoUrl) {
          setMasterSampleError(
            body?.error || "Could not upload Master Sample photo.",
          );
          return;
        }
        if (body.qr) {
          saveLocalQrRecord(body.qr);
          setSavedRecordOverride(body.qr);
        }
        setIpqcSpecsOverride((prev) =>
          prev
            ? { ...prev, master_sample_photo_url: body.masterSamplePhotoUrl! }
            : null,
        );
        router.refresh();
      } else {
        const dataUrl = await blobToDataUrl(prepared.blob);
        if (!dataUrl) {
          setMasterSampleError("Could not read image preview.");
          return;
        }
        await persistMasterSamplePhotoUrl(dataUrl);
      }
    } catch (err) {
      setMasterSampleError(
        err instanceof Error
          ? err.message
          : "Failed to save Master Sample photo.",
      );
    } finally {
      setUploadingMasterSample(false);
    }
  }

  async function handleRemoveMasterSamplePhoto() {
    setMasterSampleError(null);
    if (!canPersistChanges) return;
    setUploadingMasterSample(true);
    try {
      if (isOwner && supabaseConfigured) {
        const res = await fetch(
          `/api/qr/${encodeURIComponent(record.id)}/master-sample`,
          { method: "DELETE" },
        );
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          qr?: QrCodeRow;
        } | null;
        if (!res.ok) {
          setMasterSampleError(
            body?.error || "Failed to remove Master Sample photo.",
          );
          return;
        }
        if (body?.qr) {
          saveLocalQrRecord(body.qr);
          setSavedRecordOverride(body.qr);
        }
        setIpqcSpecsOverride((prev) =>
          prev ? { ...prev, master_sample_photo_url: "" } : null,
        );
        router.refresh();
      } else {
        await persistMasterSamplePhotoUrl("");
      }
    } catch (err) {
      setMasterSampleError(
        err instanceof Error
          ? err.message
          : "Failed to remove Master Sample photo.",
      );
    } finally {
      setUploadingMasterSample(false);
    }
  }

  async function handleToggleProductionPaused() {
    clearSaveNotices();
    if (!canPersistChanges) {
      setSaveError(
        isAuthenticated
          ? "Preview only — sign in as the owner of this QR code to pause or resume."
          : "Demo preview — sign in and create your own QR to pause or resume.",
      );
      return;
    }

    const nextPaused = !isPaused;
    const nextConfigObj: Record<string, Json | undefined> = isConfigObject(
      record.config_json,
    )
      ? { ...record.config_json }
      : {};
    if (nextPaused) {
      nextConfigObj.production_paused = true;
    } else {
      delete nextConfigObj.production_paused;
    }
    const nextConfigJson = nextConfigObj as Json;

    if (isOwner && supabaseConfigured) {
      setSavingPause(true);
      try {
        const supabase = createClient();
        const { data: updatedQr, error } = await supabase
          .from("qr_codes")
          .update({ config_json: nextConfigJson })
          .eq("id", record.id)
          .select()
          .single();

        if (error) {
          setSaveError(error.message);
          return;
        }
        if (updatedQr) {
          saveLocalQrRecord(updatedQr);
          setSavedRecordOverride(updatedQr);
        }
        router.refresh();
      } finally {
        setSavingPause(false);
      }
    } else {
      const updatedLocal: QrCodeRow = {
        ...record,
        config_json: nextConfigJson,
        updated_at: new Date().toISOString(),
      };
      saveLocalQrRecord(updatedLocal);
      setSavedRecordOverride(updatedLocal);
    }
  }

  async function handleSaveAll() {
    clearSaveNotices();

    if (!canPersistChanges) {
      setSaveError(
        isAuthenticated
          ? "Preview only — sign in as the owner of this QR code to save changes."
          : "Demo preview — sign in and create your own QR to save changes permanently.",
      );
      return;
    }

    const nextTitle = headerTitle.trim() || record.title || "Operations SOP";
    const normalizedUrl = isUrlQr ? normalizeDestinationUrl(urlTarget) : "";
    if (isUrlQr && !normalizedUrl) {
      setSaveError("Destination URL cannot be empty.");
      setActiveTab("sop");
      return;
    }

    setIsSaving(true);

    const baseConfig: Record<string, Json | undefined> = isConfigObject(
      record.config_json,
    )
      ? { ...record.config_json }
      : {};

    const trimmedSubtitle = subtitle.trim();
    if (trimmedSubtitle && trimmedSubtitle !== DEFAULT_SUBTITLE) {
      baseConfig.label_subtitle = trimmedSubtitle;
    } else if (trimmedSubtitle === DEFAULT_SUBTITLE) {
      delete baseConfig.label_subtitle;
    } else {
      baseConfig.label_subtitle = DEFAULT_SUBTITLE;
    }

    const trimmedWhatsapp = managerWhatsapp.trim();
    if (trimmedWhatsapp) {
      baseConfig.manager_whatsapp = trimmedWhatsapp;
    } else {
      delete baseConfig.manager_whatsapp;
    }

    const trimmedFolder = folderValue.trim();
    if (trimmedFolder && trimmedFolder.toLowerCase() !== "unassigned") {
      baseConfig.folder = trimmedFolder;
    } else {
      delete baseConfig.folder;
    }

    if (inspectionSchedule !== "none") {
      baseConfig.inspection_schedule = inspectionSchedule;
      if (inspectionSchedule === "custom") {
        baseConfig.custom_interval_hours =
          normalizeCustomIntervalHours(customIntervalHours) ?? 24;
      } else {
        delete baseConfig.custom_interval_hours;
      }
    } else {
      delete baseConfig.inspection_schedule;
      delete baseConfig.custom_interval_hours;
    }

    baseConfig.label_theme = labelTheme;
    baseConfig.theme_color = themeColor;
    if (dotStyle !== "square") {
      baseConfig.dot_style = dotStyle;
    } else {
      delete baseConfig.dot_style;
    }

    if (isPaidUser) {
      if (logoMode !== "fastcc") {
        baseConfig.logo_mode = logoMode;
      } else {
        delete baseConfig.logo_mode;
      }
      if (logoMode === "custom" && customLogoDataUrl) {
        baseConfig.customLogoDataUrl = customLogoDataUrl;
      } else {
        delete baseConfig.customLogoDataUrl;
      }
    }

    let nextDescription = record.description;
    let nextCategory = record.category;

    if (isUrlQr) {
      nextDescription = normalizedUrl;
      baseConfig.url = normalizedUrl;
    } else {
      nextCategory = category.trim() || record.category || "Operations";
      const trimmedSummary = summary.trim();
      nextDescription = trimmedSummary || null;
      if (trimmedSummary) {
        baseConfig.summary = trimmedSummary;
      } else {
        delete baseConfig.summary;
      }

      const cleanedChecklist = editableChecklist
        .map((item) => ({
          label: item.label.trim(),
          required: item.required,
        }))
        .filter((item) => item.label.length > 0);
      if (cleanedChecklist.length > 0 || Array.isArray(baseConfig.checklist)) {
        baseConfig.checklist = cleanedChecklist as unknown as Json;
      }

      if (record.type === "paper_form" && editablePaperFields.length > 0) {
        baseConfig.fields = editablePaperFields.map((field) => {
          const cleanLabel = field.label.trim() || field.originalLabel;
          const labelChanged = cleanLabel !== field.originalLabel;
          return {
            id: field.id,
            label: cleanLabel,
            type: field.type,
            required: field.required,
            translations: labelChanged ? {} : field.translations,
          };
        }) as unknown as Json;
      }

      if (isIpqcQr && ipqcSpecs) {
        baseConfig.qc_mode = "ipqc";
        baseConfig.ipqc_specs = ipqcSpecs as unknown as Json;
        baseConfig.ipqc_dimensions = ipqcDimensions
          .map((row) => ({
            drawing_ref: row.drawing_ref.trim(),
            nominal_tol_mm: row.nominal_tol_mm.trim(),
            instrument_gauge_id: row.instrument_gauge_id.trim(),
          }))
          .filter(
            (row) =>
              row.drawing_ref.length > 0 ||
              row.nominal_tol_mm.length > 0 ||
              row.instrument_gauge_id.length > 0,
          ) as unknown as Json;
        baseConfig.ipqc_fitments = ipqcFitments
          .map((row) => ({
            check_fixture_id: row.check_fixture_id.trim(),
            acceptance_criteria: row.acceptance_criteria.trim(),
          }))
          .filter(
            (row) =>
              row.check_fixture_id.length > 0 ||
              row.acceptance_criteria.length > 0,
          ) as unknown as Json;
        baseConfig.ipqc_visual_defects = (
          initialIpqcConfig?.ipqc_visual_defects ?? [...DEFAULT_VISUAL_DEFECTS]
        ) as unknown as Json;
        const existingIpqcMeta =
          typeof baseConfig.ipqc === "object" &&
          baseConfig.ipqc !== null &&
          !Array.isArray(baseConfig.ipqc)
            ? (baseConfig.ipqc as Record<string, Json>)
            : {};
        baseConfig.ipqc = {
          ...existingIpqcMeta,
          machine_mode: machineMode,
        } as Json;
      }
    }

    const nextConfigJson = baseConfig as Json;
    const nowIso = new Date().toISOString();

    const cleanedSteps = editableSteps
      .map((step, index) => {
        const cleanTitle = step.title.trim();
        const cleanInstruction = step.instruction.trim();
        return {
          ...step,
          title: cleanTitle || (cleanInstruction ? `Step ${index + 1}` : ""),
          instruction: cleanInstruction,
        };
      })
      .filter((step) => step.title.length > 0);

    try {
      let persistedRecord: QrCodeRow = {
        ...record,
        title: nextTitle,
        description: nextDescription,
        category: nextCategory,
        config_json: nextConfigJson,
        updated_at: nowIso,
      };
      let persistedSteps: SopStepRow[] = activeSteps;

      if (isOwner && supabaseConfigured) {
        const supabase = createClient();

        // Update existing QR record in-place WITHOUT changing short_code
        const { data: updatedQr, error: qrError } = await supabase
          .from("qr_codes")
          .update({
            title: nextTitle,
            description: nextDescription,
            category: nextCategory,
            config_json: nextConfigJson,
          })
          .eq("id", record.id)
          .select()
          .single();

        if (qrError) {
          setSaveError(qrError.message);
          return;
        }
        if (updatedQr) {
          persistedRecord = updatedQr;
        }

        if (!isUrlQr && stepsDirty) {
          const { error: deleteStepsError } = await supabase
            .from("sop_steps")
            .delete()
            .eq("qr_code_id", record.id);

          if (deleteStepsError) {
            setSaveError(
              `Saved QR details, but failed updating SOP steps: ${deleteStepsError.message}`,
            );
            return;
          }

          if (cleanedSteps.length > 0) {
            const stepPayloads = cleanedSteps.map((step, index) => {
              const textChanged =
                step.title !== step.originalTitle ||
                step.instruction !== step.originalInstruction;
              return {
                qr_code_id: record.id,
                step_order: index + 1,
                title: step.title,
                instruction: step.instruction,
                is_critical: step.isCritical,
                timestamp_sec: step.timestampSec,
                translations_json: textChanged
                  ? ({} as Json)
                  : step.translationsJson,
              };
            });

            const { data: insertedSteps, error: insertStepsError } =
              await supabase
                .from("sop_steps")
                .insert(stepPayloads)
                .select();

            if (insertStepsError) {
              setSaveError(
                `Saved QR details, but failed saving SOP steps: ${insertStepsError.message}`,
              );
              return;
            }
            persistedSteps = (insertedSteps ?? []).sort(
              (a, b) => a.step_order - b.step_order,
            );
          } else {
            persistedSteps = [];
          }
        }
      } else if (!isUrlQr && stepsDirty) {
        persistedSteps = cleanedSteps.map((step, index) => {
          const textChanged =
            step.title !== step.originalTitle ||
            step.instruction !== step.originalInstruction;
          return {
            id: step.id ?? `${record.id}-step-${index + 1}`,
            qr_code_id: record.id,
            step_order: index + 1,
            title: step.title,
            instruction: step.instruction,
            is_critical: step.isCritical,
            timestamp_sec: step.timestampSec,
            translations_json: textChanged
              ? ({} as Json)
              : step.translationsJson,
            created_at: nowIso,
          };
        });
      }

      saveLocalQrRecord(persistedRecord);
      if (!isUrlQr && stepsDirty) {
        saveLocalSopSteps(
          [persistedRecord.short_code, persistedRecord.id],
          persistedSteps,
        );
      }

      if (trimmedFolder && trimmedFolder.toLowerCase() !== "unassigned") {
        setSavedFolders((prev) =>
          prev.includes(trimmedFolder) ? prev : [...prev, trimmedFolder],
        );
      }

      // Sync local saved baseline & clear pending overrides
      setSavedRecordOverride(persistedRecord);
      if (!isUrlQr && stepsDirty) {
        setSavedStepsOverride(persistedSteps);
      }
      setHeaderTitleOverride(null);
      setSubtitleOverride(null);
      setUrlTargetOverride(null);
      setCategoryOverride(null);
      setSummaryOverride(null);
      setStepsOverride(null);
      setChecklistOverride(null);
      setPaperFieldsOverride(null);
      setIpqcSpecsOverride(null);
      setIpqcDimensionsOverride(null);
      setIpqcFitmentsOverride(null);
      setFolderOverride(null);
      setScheduleOverride(null);
      setManagerWhatsappOverride(null);
      setLabelThemeOverride(null);
      setThemeColorOverride(null);
      setDotStyleOverride(null);
      setLogoModeOverride(null);
      setCustomLogoOverride(null);

      setSaveToast("Changes saved — live on /q/" + persistedRecord.short_code);
      setTimeout(() => {
        setSaveToast((current) =>
          current?.startsWith("Changes saved") ? null : current,
        );
      }, 3500);

      if (isOwner && supabaseConfigured) {
        router.refresh();
      }
    } catch {
      setSaveError("Could not save changes. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleWatermark() {
    if (!isPaidUser) {
      setShowProPrompt(true);
      return;
    }

    const nextValue = !effectiveWatermark;
    setWatermarkOverride(nextValue);

    if (isOwner && supabaseConfigured) {
      setSavingWatermark(true);
      try {
        const supabase = createClient();
        const { data: updatedQr, error } = await supabase
          .from("qr_codes")
          .update({ show_watermark: nextValue })
          .eq("id", record.id)
          .select()
          .single();

        if (error) {
          setWatermarkOverride(null);
          setSaveError(error.message);
          return;
        }
        if (updatedQr) {
          saveLocalQrRecord(updatedQr);
          setSavedRecordOverride(updatedQr);
        }
        router.refresh();
      } finally {
        setSavingWatermark(false);
      }
    } else {
      const updatedLocal: QrCodeRow = {
        ...record,
        show_watermark: nextValue,
        updated_at: new Date().toISOString(),
      };
      saveLocalQrRecord(updatedLocal);
      setSavedRecordOverride(updatedLocal);
    }
  }

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const dataUrl = await compressLogoFileToDataUrl(file);
    if (dataUrl) {
      clearSaveNotices();
      setCustomLogoOverride(dataUrl);
      setLogoModeOverride("custom");
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(scanUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  async function handleDownloadPng() {
    setExporting("png");
    try {
      if (labelTheme !== "classic") {
        const scheduleLabel =
          inspectionSchedule === "custom"
            ? `Every ${normalizeCustomIntervalHours(customIntervalHours) ?? 24}h`
            : inspectionSchedule !== "none"
              ? (INSPECTION_SCHEDULE_OPTIONS.find(
                  (o) => o.value === inspectionSchedule,
                )?.label ?? "")
              : "";
        await downloadThemedLabelPng(
          {
            qrUrl: scanUrl,
            shortCode: record.short_code,
            title: headerTitle,
            subtitle,
            folder: activeFolderLabel,
            scheduleLabel,
            theme: labelTheme,
            themeColor,
            dotStyle,
            logoSrc: activeLogoSrc,
            showWatermark: effectiveWatermark,
          },
          `fastcc-label-${record.short_code}-${labelTheme}.png`,
        );
      } else {
        await downloadStickerPng(
          {
            qrUrl: scanUrl,
            shortCode: record.short_code,
            title: headerTitle,
            subtitle,
            preset,
            logoSrc: activeLogoSrc,
            showWatermark: effectiveWatermark,
          },
          `fastcc-label-${record.short_code}-${preset}.png`,
        );
      }
    } finally {
      setExporting(null);
    }
  }

  async function handleDownloadSvg() {
    setExporting("svg");
    try {
      if (labelTheme !== "classic") {
        const scheduleLabel =
          inspectionSchedule === "custom"
            ? `Every ${normalizeCustomIntervalHours(customIntervalHours) ?? 24}h`
            : inspectionSchedule !== "none"
              ? (INSPECTION_SCHEDULE_OPTIONS.find(
                  (o) => o.value === inspectionSchedule,
                )?.label ?? "")
              : "";
        await downloadThemedLabelSvg(
          {
            qrUrl: scanUrl,
            shortCode: record.short_code,
            title: headerTitle,
            subtitle,
            folder: activeFolderLabel,
            scheduleLabel,
            theme: labelTheme,
            themeColor,
            dotStyle,
            logoSrc: activeLogoSrc,
            showWatermark: effectiveWatermark,
          },
          `fastcc-label-${record.short_code}-${labelTheme}.svg`,
        );
      } else {
        await downloadStickerSvg(
          {
            qrUrl: scanUrl,
            shortCode: record.short_code,
            title: headerTitle,
            subtitle,
            preset,
            logoSrc: activeLogoSrc,
            showWatermark: effectiveWatermark,
          },
          `fastcc-label-${record.short_code}-${preset}.svg`,
        );
      }
    } finally {
      setExporting(null);
    }
  }

  async function handleExportAudit(format: "pdf" | "csv") {
    const effectivePlan = userPlan ?? "free";
    if (format === "csv" && (!isPaidUser || !canExportCsv(effectivePlan))) {
      setShowProPrompt(true);
      setAuditMessage({
        text: "CSV Audit Export is available on Pro (₹999/mo) and Business plans.",
        tone: "info",
      });
      return;
    }

    setAuditMessage(null);
    setExportingAudit(format);

    try {
      let sourceLogs = effectiveAuditLogs;

      if (isOwner && supabaseConfigured && remoteAuditLogs === null) {
        const supabase = createClient();
        const { data, error } = await supabase
          .from("inspection_logs")
          .select("*")
          .eq("qr_code_id", record.id)
          .order("created_at", { ascending: false })
          .limit(500);

        if (error) {
          setAuditMessage({
            text: "Could not load inspection logs. Please try again.",
            tone: "error",
          });
          return;
        }
        sourceLogs = data ?? [];
        setRemoteAuditLogs(sourceLogs);
      } else if (isLocalFallback && !isDemoFallback) {
        sourceLogs = getLocalInspectionLogs(record.id);
      }

      const filtered = filterLogsByDateRange(sourceLogs, auditDateRange);
      const rangeOptionLabel =
        AUDIT_DATE_RANGE_OPTIONS.find((opt) => opt.id === auditDateRange)
          ?.label ?? "All Time";

      if (filtered.length === 0) {
        setAuditMessage({
          text: `No inspection logs found for "${headerTitle}" (${rangeOptionLabel}).`,
          tone: "info",
        });
        return;
      }

      const exportQr: QrCodeRow = {
        ...record,
        title: headerTitle.trim() || record.title,
      };

      if (format === "pdf") {
        exportAuditReportPdf(exportQr, filtered, userPlan ?? "free", {
          dateRangeLabel: getAuditDateRangeLabel(auditDateRange, filtered),
        });
      } else {
        exportAuditReportCsv(exportQr, filtered);
      }
    } catch {
      setAuditMessage({
        text: `Failed to export ${format.toUpperCase()} audit report.`,
        tone: "error",
      });
    } finally {
      setExportingAudit(null);
    }
  }

  async function handleAiPatchWorkflow() {
    const instruction = aiPatchInstruction.trim();
    if (!instruction) return;
    if (!isOwner || !supabaseConfigured) {
      setAiPatchError("Sign in as the QR owner to patch this workflow with AI.");
      return;
    }

    setIsPatchingWorkflow(true);
    setAiPatchError(null);
    setAiPatchNotice(null);

    try {
      const res = await fetch("/api/ai/patch-workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrId: record.id, instruction }),
      });
      const body = (await res.json().catch(() => null)) as {
        qr?: QrCodeRow;
        blocks_used?: string[];
        error?: string;
      } | null;

      if (!res.ok || !body?.qr) {
        setAiPatchError(body?.error || "Could not patch workflow.");
        return;
      }

      saveLocalQrRecord(body.qr);
      setSavedRecordOverride(body.qr);
      setHeaderTitleOverride(null);
      setSubtitleOverride(null);
      setCategoryOverride(null);
      setSummaryOverride(null);
      setStepsOverride(null);
      setChecklistOverride(null);
      setPaperFieldsOverride(null);
      setIpqcSpecsOverride(null);
      setIpqcDimensionsOverride(null);
      setIpqcFitmentsOverride(null);
      setScheduleOverride(null);
      setCustomIntervalHoursOverride(null);
      setMachineModeOverride(null);
      setAiPatchInstruction("");
      setAiPatchNotice(
        `Workflow updated live (${body.blocks_used?.length ?? 0} blocks active).`,
      );
      router.refresh();
    } catch {
      setAiPatchError("Network error while patching workflow.");
    } finally {
      setIsPatchingWorkflow(false);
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
    if (!isOwner || !supabaseConfigured) {
      setProductLibraryError(
        "Sign in as the QR owner to upload a Master Sample photo.",
      );
      return;
    }

    setUploadingProdPhoto(true);
    setProductLibraryError(null);
    try {
      const prepared = await prepareMasterSampleImage(file);
      if (!prepared) {
        setProductLibraryError("Please select a valid JPG, PNG, or WebP image.");
        return;
      }
      const form = new FormData();
      form.set(
        "photo",
        new File([prepared.blob], `master-sample.${prepared.ext}`, {
          type: prepared.mime,
        }),
      );
      const res = await fetch(
        `/api/qr/${encodeURIComponent(record.id)}/master-sample`,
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

  const presetContainerClasses: Record<StudioLayoutPreset, string> = {
    "a4-poster":
      "w-full max-w-[460px] aspect-[210/297] p-8 justify-between border-slate-300",
    "equipment-plate":
      "w-full max-w-[500px] aspect-[4/3] p-6 justify-between border-2 border-ink",
    "thermal-sticker":
      "w-full max-w-[290px] aspect-[2/3] p-5 justify-between border-ink/80",
  };

  const qrSizeByPreset: Record<StudioLayoutPreset, number> = {
    "a4-poster": 240,
    "equipment-plate": 180,
    "thermal-sticker": 168,
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Studio Bar (hidden on print) */}
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold text-ink sm:text-lg">
                QR Label &amp; SOP Studio
              </h1>
              <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-xs text-ink">
                {record.short_code}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                <Folder className="h-3 w-3 text-utility-blue" />
                {activeFolderLabel}
              </span>
              {inspectionSchedule !== "none" ? (
                <>
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${
                      isPaused
                        ? "border-amber-500/35 bg-amber-500/10 text-amber-700"
                        : "border-action-green/30 bg-action-green/10 text-action-green"
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {inspectionSchedule === "custom"
                      ? `Every ${normalizeCustomIntervalHours(customIntervalHours) ?? 24}h`
                      : (INSPECTION_SCHEDULE_OPTIONS.find(
                          (o) => o.value === inspectionSchedule,
                        )?.shortLabel ?? inspectionSchedule)}
                    {isPaused ? " • Paused" : ""}
                  </span>
                  <button
                    type="button"
                    disabled={savingPause}
                    onClick={handleToggleProductionPaused}
                    title={
                      isPaused
                        ? "Production paused — click to resume schedule alerts"
                        : "Production running — click to pause schedule alerts"
                    }
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                      isPaused
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15"
                        : "border-border bg-surface text-ink hover:bg-canvas-muted"
                    }`}
                  >
                    {savingPause ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isPaused ? (
                      <Play className="h-3 w-3 text-action-green" />
                    ) : (
                      <Pause className="h-3 w-3 text-amber-600" />
                    )}
                    {isPaused ? "Resume Run" : "Pause Run"}
                  </button>
                </>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">
              Edit SOP content, sticker design, folder, and inspection alerts
              without changing your printed QR ID.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-action-green" />
                Copied URL
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-ink-muted" />
                Copy /q/{record.short_code}
              </>
            )}
          </button>
          <Link
            href={`/q/${record.short_code}`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-utility-blue transition-colors hover:bg-canvas-muted"
          >
            Worker View
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* 1-Line Ask AI to Edit Workflow Bar */}
      <div className="no-print mb-5 rounded-xl border border-utility-blue/30 bg-utility-blue/[0.03] px-3.5 py-2.5 print:hidden">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAiPatchWorkflow();
          }}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-utility-blue shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ask AI to Edit Workflow</span>
          </div>
          <input
            type="text"
            value={aiPatchInstruction}
            onChange={(e) => {
              setAiPatchInstruction(e.target.value);
              setAiPatchError(null);
            }}
            placeholder='e.g., "Add 4h custom schedule, add Silver Streaks defect, and enable Machine Mode"'
            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
          />
          <button
            type="submit"
            disabled={isPatchingWorkflow || !aiPatchInstruction.trim()}
            className="inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-utility-blue px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {isPatchingWorkflow ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isPatchingWorkflow ? "Patching..." : "Apply Patch"}
          </button>
        </form>
        {aiPatchError ? (
          <p className="mt-1.5 text-[11px] text-alert-red">{aiPatchError}</p>
        ) : null}
        {aiPatchNotice ? (
          <p className="mt-1.5 text-[11px] font-medium text-action-green">
            {aiPatchNotice}
          </p>
        ) : null}
      </div>

      {/* Guest Mode Banner */}
      {!isAuthenticated ? (
        <div className="no-print mb-5 flex flex-col gap-3 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between print:hidden">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 shrink-0 text-utility-blue" />
            <span>
              Guest Mode — Sign in to save this QR permanently, upload a custom
              logo, and track scans.
            </span>
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-9 w-fit shrink-0 items-center justify-center gap-1.5 rounded-lg bg-ink px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            Sign In
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Subtle Fallback Banner */}
      {isLocalFallback ? (
        <div className="no-print mb-5 flex items-center gap-2.5 rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-ink-muted print:hidden">
          <AlertCircle className="h-4 w-4 shrink-0 text-utility-blue" />
          <span>
            {supabaseConfigured
              ? `Record "${routeId}" not found in Supabase — showing local/demo label preview.`
              : "Supabase env vars not configured — running Label Studio in local preview mode."}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Controls Panel (hidden on print) */}
        <aside className="no-print space-y-4 lg:col-span-5 print:hidden">
          {/* Sticky Save Bar + 3 Clean Tabs */}
          <div className="sticky top-3 z-20 rounded-xl border border-border bg-surface/95 p-3 shadow-xs backdrop-blur-sm space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                {hasUnsavedChanges ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-medium text-amber-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    Unsaved changes
                  </span>
                ) : saveToast ? (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1.5 rounded-full border border-action-green/30 bg-action-green/10 px-2.5 py-1 font-medium text-action-green"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {saveToast}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-canvas px-2.5 py-1 font-medium text-ink-muted">
                    <Check className="h-3.5 w-3.5 text-action-green" />
                    Saved
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAll}
                className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all disabled:opacity-60 ${
                  hasUnsavedChanges
                    ? "bg-action-green text-white shadow-xs hover:opacity-95"
                    : "border border-border bg-canvas text-ink hover:bg-canvas-muted"
                }`}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    Save Changes
                  </>
                )}
              </button>
            </div>

            {saveError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red"
              >
                <span>{saveError}</span>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss error"
                  className="rounded p-0.5 hover:bg-alert-red/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}

            <div
              role="tablist"
              aria-label="Studio editor sections"
              className="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-canvas p-1"
            >
              {STUDIO_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`studio-tab-${tab.id}`}
                    aria-selected={active}
                    aria-controls={`studio-panel-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-ink text-white shadow-2xs"
                        : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: SOP & Details */}
          {activeTab === "sop" ? (
            <div
              role="tabpanel"
              id="studio-panel-sop"
              aria-labelledby="studio-tab-sop"
              className="space-y-4"
            >
              <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink">
                    {isUrlQr ? "QR Link & Label Details" : "Asset & Label Details"}
                  </h2>
                  <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                    ID: {record.short_code}
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="studio-title"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Title
                  </label>
                  <input
                    id="studio-title"
                    type="text"
                    value={headerTitle}
                    onChange={(e) => {
                      setHeaderTitleOverride(e.target.value);
                      clearSaveNotices();
                    }}
                    placeholder="e.g., CNC Lathe #04 — Daily Check"
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                  />
                </div>

                <div>
                  <label
                    htmlFor="studio-subtitle"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Sticker Subtitle / Instruction Line
                  </label>
                  <input
                    id="studio-subtitle"
                    type="text"
                    value={subtitle}
                    onChange={(e) => {
                      setSubtitleOverride(e.target.value);
                      clearSaveNotices();
                    }}
                    placeholder="e.g., Scan for Hindi/English Steps"
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                  />
                </div>

                {isUrlQr ? (
                  <div>
                    <label
                      htmlFor="studio-destination-url"
                      className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      <Link2 className="h-3.5 w-3.5 text-utility-blue" />
                      Destination URL
                    </label>
                    <input
                      id="studio-destination-url"
                      type="url"
                      value={urlTarget}
                      onChange={(e) => {
                        setUrlTargetOverride(e.target.value);
                        clearSaveNotices();
                      }}
                      placeholder="https://example.com/sop"
                      className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-ink outline-none focus:border-utility-blue"
                    />
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Dynamic link: updating this URL updates{" "}
                      <code className="font-mono">/q/{record.short_code}</code>{" "}
                      without changing printed stickers.
                    </p>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="studio-category"
                        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                      >
                        Asset / Equipment Category
                      </label>
                      <input
                        id="studio-category"
                        type="text"
                        value={category}
                        onChange={(e) => {
                          setCategoryOverride(e.target.value);
                          clearSaveNotices();
                        }}
                        placeholder="e.g., Food & Hospitality, Facility & Power"
                        className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="studio-summary"
                        className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                      >
                        SOP Overview / Equipment Notes
                      </label>
                      <textarea
                        id="studio-summary"
                        rows={2}
                        value={summary}
                        onChange={(e) => {
                          setSummaryOverride(e.target.value);
                          clearSaveNotices();
                        }}
                        placeholder="Brief scope, safety PPE note, or machine model details shown to workers"
                        className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                      />
                    </div>
                  </>
                )}
              </section>

              {!isUrlQr ? (
                <>
                  {isIpqcQr && ipqcSpecs ? (
                    <section className="rounded-xl border border-utility-blue/35 bg-surface p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-utility-blue" />
                          <h2 className="text-sm font-semibold text-ink">
                            IPQC Product Specs &amp; Master Sample
                          </h2>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowProductLibraryModal(true);
                              void loadProductLibrary();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-utility-blue/35 bg-utility-blue/10 px-2.5 py-1 text-[11px] font-semibold text-utility-blue hover:bg-utility-blue/15"
                          >
                            <ClipboardList className="h-3.5 w-3.5" />
                            Product Library
                          </button>
                          <span className="rounded border border-utility-blue/30 bg-utility-blue/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-utility-blue">
                            Injection Moulding IPQC
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3 py-2.5">
                        <div>
                          <p className="text-xs font-semibold text-ink">
                            Machine Mode (Allow Product Switching on Scan)
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Keep one QR sticker on the machine and let operators
                            switch parts from your Product Library on scan.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={machineMode}
                          onClick={() => {
                            setMachineModeOverride(!machineMode);
                            clearSaveNotices();
                          }}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            machineMode
                              ? "border-action-green/40 bg-action-green/10 text-action-green"
                              : "border-border bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          {machineMode ? "Enabled" : "Disabled"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="studio-ipqc-company"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Company / Plant
                          </label>
                          <input
                            id="studio-ipqc-company"
                            type="text"
                            value={ipqcSpecs.company_name}
                            onChange={(e) =>
                              updateIpqcSpecField("company_name", e.target.value)
                            }
                            placeholder="e.g., Apex Polymers Pvt. Ltd."
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-part"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Product Name / Part No.
                          </label>
                          <input
                            id="studio-ipqc-part"
                            type="text"
                            value={ipqcSpecs.product_name_part_no}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "product_name_part_no",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-material"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Material Grade
                          </label>
                          <input
                            id="studio-ipqc-material"
                            type="text"
                            value={ipqcSpecs.material_grade}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "material_grade",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-colour"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Colour / Masterbatch
                          </label>
                          <input
                            id="studio-ipqc-colour"
                            type="text"
                            value={ipqcSpecs.colour_masterbatch}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "colour_masterbatch",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-machine"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Machine Type &amp; Tonnage
                          </label>
                          <input
                            id="studio-ipqc-machine"
                            type="text"
                            value={ipqcSpecs.machine_type_tonnage}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "machine_type_tonnage",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-mould"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Machine / Mould No.
                          </label>
                          <input
                            id="studio-ipqc-mould"
                            type="text"
                            value={ipqcSpecs.machine_mould_no}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "machine_mould_no",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-weight"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Std Weight (g)
                          </label>
                          <input
                            id="studio-ipqc-weight"
                            type="text"
                            value={ipqcSpecs.std_weight_g}
                            onChange={(e) =>
                              updateIpqcSpecField("std_weight_g", e.target.value)
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-wt-tol"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Weight Tolerance
                          </label>
                          <input
                            id="studio-ipqc-wt-tol"
                            type="text"
                            value={ipqcSpecs.weight_tolerance}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "weight_tolerance",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-cavities"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Cavity Nos.
                          </label>
                          <input
                            id="studio-ipqc-cavities"
                            type="text"
                            value={ipqcSpecs.cavity_nos}
                            onChange={(e) =>
                              updateIpqcSpecField("cavity_nos", e.target.value)
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-rev"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Drawing Revision
                          </label>
                          <input
                            id="studio-ipqc-rev"
                            type="text"
                            value={ipqcSpecs.drawing_revision}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "drawing_revision",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-freq"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Inspection Frequency
                          </label>
                          <input
                            id="studio-ipqc-freq"
                            type="text"
                            value={ipqcSpecs.inspection_frequency}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "inspection_frequency",
                                e.target.value,
                              )
                            }
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="studio-ipqc-sample-ref"
                            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                          >
                            Master Sample Ref ID
                          </label>
                          <input
                            id="studio-ipqc-sample-ref"
                            type="text"
                            value={ipqcSpecs.master_sample_ref}
                            onChange={(e) =>
                              updateIpqcSpecField(
                                "master_sample_ref",
                                e.target.value,
                              )
                            }
                            placeholder="e.g., GS-001"
                            className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                          />
                        </div>
                      </div>

                      {/* Approved Master Sample Reference Photo */}
                      <div className="rounded-lg border border-border bg-canvas p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-ink">
                              Approved Master Sample Photo
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              Shown side-by-side to operators on{" "}
                              <code className="font-mono">
                                /q/{record.short_code}
                              </code>{" "}
                              as visual golden standard.
                            </p>
                          </div>
                          <label className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted">
                            {uploadingMasterSample ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-utility-blue" />
                                Uploading...
                              </>
                            ) : (
                              <>
                                <Upload className="h-3.5 w-3.5 text-utility-blue" />
                                {ipqcSpecs.master_sample_photo_url
                                  ? "Replace Photo"
                                  : "Upload Photo"}
                              </>
                            )}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={uploadingMasterSample}
                              onChange={handleMasterSampleUpload}
                              className="sr-only"
                            />
                          </label>
                        </div>

                        {ipqcSpecs.master_sample_photo_url ? (
                          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={ipqcSpecs.master_sample_photo_url}
                                alt="Approved Master Sample"
                                className="h-14 w-14 shrink-0 rounded-md border border-border object-cover"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-ink">
                                  Master Sample{" "}
                                  {ipqcSpecs.master_sample_ref || "Reference"}
                                </p>
                                <p className="truncate font-mono text-[10px] text-action-green">
                                  Stored &amp; linked to QR
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={uploadingMasterSample}
                              onClick={handleRemoveMasterSamplePhoto}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-alert-red/30 px-2 py-1 text-[11px] font-medium text-alert-red hover:bg-alert-red/5 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        ) : (
                          <p className="rounded-md border border-dashed border-border bg-surface px-3 py-2 text-[11px] text-ink-muted">
                            No Master Sample photo uploaded yet (JPG / PNG / WebP).
                          </p>
                        )}

                        {masterSampleError ? (
                          <p className="text-xs text-alert-red">
                            {masterSampleError}
                          </p>
                        ) : null}
                      </div>

                      {/* Dimensional Checkpoints */}
                      <div className="space-y-2.5 border-t border-border pt-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">
                              Dimensional Checkpoints ({ipqcDimensions.length})
                            </h3>
                            <p className="text-[11px] text-ink-muted">
                              Drawing refs, tolerances (mm), and gauge IDs.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addIpqcDimension}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 text-xs font-semibold text-ink hover:bg-canvas-muted"
                          >
                            <Plus className="h-3.5 w-3.5 text-action-green" />
                            Add Dim
                          </button>
                        </div>

                        {ipqcDimensions.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border bg-canvas p-3 text-center text-xs text-ink-muted">
                            No dimensional checkpoints configured.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {ipqcDimensions.map((dim, idx) => (
                              <div
                                key={`dim-${idx}`}
                                className="rounded-lg border border-border bg-canvas p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[10px] font-bold uppercase text-ink-muted">
                                    Dim #{idx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeIpqcDimension(idx)}
                                    aria-label={`Remove dimension ${idx + 1}`}
                                    className="rounded p-1 text-alert-red hover:bg-alert-red/10"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  value={dim.drawing_ref}
                                  onChange={(e) =>
                                    updateIpqcDimension(idx, {
                                      drawing_ref: e.target.value,
                                    })
                                  }
                                  placeholder="Drawing Ref (e.g., Dim A — Outer Dia)"
                                  className="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={dim.nominal_tol_mm}
                                    onChange={(e) =>
                                      updateIpqcDimension(idx, {
                                        nominal_tol_mm: e.target.value,
                                      })
                                    }
                                    placeholder="Nominal ± Tol (mm)"
                                    className="w-full rounded border border-border bg-surface px-2 py-1 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                                  />
                                  <input
                                    type="text"
                                    value={dim.instrument_gauge_id}
                                    onChange={(e) =>
                                      updateIpqcDimension(idx, {
                                        instrument_gauge_id: e.target.value,
                                      })
                                    }
                                    placeholder="Gauge ID (e.g., V-01)"
                                    className="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Fitment / Functional Checkpoints */}
                      <div className="space-y-2.5 border-t border-border pt-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">
                              Fitment / Gauge Checkpoints ({ipqcFitments.length})
                            </h3>
                            <p className="text-[11px] text-ink-muted">
                              Fixtures and functional acceptance criteria.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addIpqcFitment}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 text-xs font-semibold text-ink hover:bg-canvas-muted"
                          >
                            <Plus className="h-3.5 w-3.5 text-action-green" />
                            Add Fitment
                          </button>
                        </div>

                        {ipqcFitments.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border bg-canvas p-3 text-center text-xs text-ink-muted">
                            No fitment checkpoints configured.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {ipqcFitments.map((fit, idx) => (
                              <div
                                key={`fit-${idx}`}
                                className="rounded-lg border border-border bg-canvas p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[10px] font-bold uppercase text-ink-muted">
                                    Fitment #{idx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => removeIpqcFitment(idx)}
                                    aria-label={`Remove fitment ${idx + 1}`}
                                    className="rounded p-1 text-alert-red hover:bg-alert-red/10"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  value={fit.check_fixture_id}
                                  onChange={(e) =>
                                    updateIpqcFitment(idx, {
                                      check_fixture_id: e.target.value,
                                    })
                                  }
                                  placeholder="Check / Fixture ID (e.g., Go/No-Go GF-01)"
                                  className="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                                />
                                <input
                                  type="text"
                                  value={fit.acceptance_criteria}
                                  onChange={(e) =>
                                    updateIpqcFitment(idx, {
                                      acceptance_criteria: e.target.value,
                                    })
                                  }
                                  placeholder="Acceptance Criteria"
                                  className="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Standard Visual Defects Preview */}
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                          Active Visual Defects Checklist ({DEFAULT_VISUAL_DEFECTS.length})
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {DEFAULT_VISUAL_DEFECTS.map((defect) => (
                            <span
                              key={defect}
                              className="rounded border border-border bg-canvas px-2 py-0.5 text-[11px] text-ink-muted"
                            >
                              {defect}
                            </span>
                          ))}
                        </div>
                      </div>
                    </section>
                  ) : null}

                  {/* SOP Steps Editor */}
                  <section className="rounded-xl border border-border bg-surface p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-ink">
                          SOP Steps ({editableSteps.length})
                        </h2>
                        <p className="text-[11px] text-ink-muted">
                          Auto-translated to 5 worker languages on{" "}
                          <code className="font-mono">/q/{record.short_code}</code>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addStep}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-canvas px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
                      >
                        <Plus className="h-3.5 w-3.5 text-action-green" />
                        Add Step
                      </button>
                    </div>

                    {editableSteps.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-canvas p-4 text-center text-xs text-ink-muted">
                        No SOP steps yet. Add step-by-step instructions for
                        frontline workers.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {editableSteps.map((step, index) => (
                          <div
                            key={step.localKey}
                            className={`rounded-lg border p-3 space-y-2 ${
                              step.isCritical
                                ? "border-alert-red/40 bg-alert-red/[0.03]"
                                : "border-border bg-canvas"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-ink">
                                <span className="flex h-5 w-5 items-center justify-center rounded bg-ink text-[10px] text-white">
                                  {index + 1}
                                </span>
                                Step {index + 1}
                              </span>
                              <div className="flex items-center gap-1">
                                <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink">
                                  <input
                                    type="checkbox"
                                    checked={step.isCritical}
                                    onChange={(e) =>
                                      updateStep(index, {
                                        isCritical: e.target.checked,
                                      })
                                    }
                                    className="h-3 w-3 accent-alert-red"
                                  />
                                  Critical
                                </label>
                                <button
                                  type="button"
                                  onClick={() => moveStep(index, -1)}
                                  disabled={index === 0}
                                  aria-label={`Move step ${index + 1} up`}
                                  className="rounded border border-border bg-surface p-1 text-ink-muted hover:text-ink disabled:opacity-40"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveStep(index, 1)}
                                  disabled={index === editableSteps.length - 1}
                                  aria-label={`Move step ${index + 1} down`}
                                  className="rounded border border-border bg-surface p-1 text-ink-muted hover:text-ink disabled:opacity-40"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeStep(index)}
                                  aria-label={`Remove step ${index + 1}`}
                                  className="rounded border border-alert-red/30 bg-surface p-1 text-alert-red hover:bg-alert-red/5"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={step.title}
                              onChange={(e) =>
                                updateStep(index, { title: e.target.value })
                              }
                              placeholder={`Step ${index + 1} title`}
                              className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink outline-none focus:border-utility-blue"
                            />
                            <textarea
                              rows={2}
                              value={step.instruction}
                              onChange={(e) =>
                                updateStep(index, {
                                  instruction: e.target.value,
                                })
                              }
                              placeholder="Detailed instruction for worker"
                              className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Worker Checklist Editor */}
                  <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-ink">
                        Worker Checklist ({editableChecklist.length})
                      </h2>
                      <span className="text-[11px] text-ink-muted">
                        Checked on scan
                      </span>
                    </div>

                    {editableChecklist.length > 0 ? (
                      <div className="space-y-2">
                        {editableChecklist.map((item, idx) => (
                          <div
                            key={`chk-${idx}`}
                            className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 py-2"
                          >
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) =>
                                updateChecklistItem(idx, {
                                  label: e.target.value,
                                })
                              }
                              placeholder="Checklist item"
                              className="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                            />
                            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-ink-muted">
                              <input
                                type="checkbox"
                                checked={item.required}
                                onChange={(e) =>
                                  updateChecklistItem(idx, {
                                    required: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 accent-action-green"
                              />
                              Req
                            </label>
                            <button
                              type="button"
                              onClick={() => removeChecklistItem(idx)}
                              aria-label={`Remove checklist item ${idx + 1}`}
                              className="rounded p-1 text-alert-red hover:bg-alert-red/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newChecklistLabel}
                        onChange={(e) => setNewChecklistLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addChecklistItem();
                          }
                        }}
                        placeholder="Add checklist check (e.g., PPE gloves worn)"
                        className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink outline-none focus:border-utility-blue"
                      />
                      <button
                        type="button"
                        onClick={addChecklistItem}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas-muted"
                      >
                        <Plus className="h-3.5 w-3.5 text-action-green" />
                        Add
                      </button>
                    </div>
                  </section>

                  {/* Paper Form Fields Editor (when type === "paper_form") */}
                  {record.type === "paper_form" &&
                  editablePaperFields.length > 0 ? (
                    <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
                      <h2 className="text-sm font-semibold text-ink">
                        Digital Form Fields ({editablePaperFields.length})
                      </h2>
                      <div className="space-y-2">
                        {editablePaperFields.map((field, idx) => (
                          <div
                            key={field.id}
                            className="flex items-center gap-2 rounded-lg border border-border bg-canvas px-2.5 py-2"
                          >
                            <span className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-muted">
                              {field.type}
                            </span>
                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) =>
                                updatePaperField(idx, { label: e.target.value })
                              }
                              className="min-w-0 flex-1 rounded border border-border bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-utility-blue"
                            />
                            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-medium text-ink-muted">
                              <input
                                type="checkbox"
                                checked={field.required}
                                onChange={(e) =>
                                  updatePaperField(idx, {
                                    required: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 accent-action-green"
                              />
                              Req
                            </label>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          {/* TAB 2: Design & Logo */}
          {activeTab === "design" ? (
            <div
              role="tabpanel"
              id="studio-panel-design"
              aria-labelledby="studio-tab-design"
              className="space-y-4"
            >
              {/* Label Theme & Color (Free for All Users) */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4 text-utility-blue" />
                    <h2 className="text-sm font-semibold text-ink">
                      Label Theme &amp; Color
                    </h2>
                  </div>
                  <span className="rounded border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                    All Plans
                  </span>
                </div>

                <QrLabelThemeGrid
                  selectedTheme={labelTheme}
                  themeColor={themeColor}
                  onSelectTheme={(theme) => {
                    setLabelThemeOverride(theme);
                    clearSaveNotices();
                  }}
                />

                <QrBeautifyControls
                  themeColor={themeColor}
                  dotStyle={dotStyle}
                  onSelectColor={(color) => {
                    setThemeColorOverride(color);
                    clearSaveNotices();
                  }}
                  onSelectDotStyle={(style) => {
                    setDotStyleOverride(style);
                    clearSaveNotices();
                  }}
                />
              </section>

              {/* Layout Presets (for Plain QR) */}
              {labelTheme === "classic" ? (
                <section className="rounded-xl border border-border bg-surface p-5">
                  <div className="flex items-center gap-2">
                    <LayoutTemplate className="h-4 w-4 text-utility-blue" />
                    <h2 className="text-sm font-semibold text-ink">
                      Plain QR Sheet Size
                    </h2>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-2">
                    {LAYOUT_PRESETS.map((item) => {
                      const selected = preset === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setPreset(item.id)}
                          className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                            selected
                              ? "border-utility-blue bg-utility-blue/5 text-ink"
                              : "border-border bg-surface text-ink-muted hover:bg-canvas-muted/60 hover:text-ink"
                          }`}
                        >
                          <span className="text-sm font-medium">
                            {item.label}
                          </span>
                          <span className="font-mono text-xs text-ink-muted">
                            {item.dimensions}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* Logo Overlay & Watermark */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink">
                    Center Logo Overlay (ECC Level H)
                  </h2>
                  {!isPaidUser ? (
                    <Link
                      href="/pricing"
                      className="inline-flex items-center gap-1 rounded border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green hover:bg-action-green/15"
                    >
                      <Lock className="h-3 w-3" />
                      Pro
                    </Link>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearSaveNotices();
                      setLogoModeOverride("fastcc");
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      logoMode === "fastcc"
                        ? "border-utility-blue bg-utility-blue/5 text-ink"
                        : "border-border text-ink-muted hover:text-ink"
                    }`}
                  >
                    FastCC Logo
                  </button>
                  {isPaidUser ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearSaveNotices();
                        setLogoModeOverride("none");
                      }}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                        logoMode === "none"
                          ? "border-utility-blue bg-utility-blue/5 text-ink"
                          : "border-border text-ink-muted hover:text-ink"
                      }`}
                    >
                      No Logo
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowProPrompt(true)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-border bg-canvas-muted/60 px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-utility-blue/50 hover:text-ink"
                    >
                      <Lock className="h-3.5 w-3.5 text-utility-blue" />
                      No Logo
                    </button>
                  )}
                  {isPaidUser ? (
                    <label
                      className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                        logoMode === "custom"
                          ? "border-utility-blue bg-utility-blue/5 text-ink"
                          : "border-border text-ink-muted hover:text-ink"
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="sr-only"
                      />
                    </label>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowProPrompt(true)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-border bg-canvas-muted/60 px-2.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-utility-blue/50 hover:text-ink"
                    >
                      <Lock className="h-3.5 w-3.5 text-utility-blue" />
                      Upload
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      &ldquo;Powered by qrfast.cc&rdquo; Footer
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {isPaidUser
                        ? effectiveWatermark
                          ? "Shown on sticker footer"
                          : "Removed for clean white-label print"
                        : "Included on Free plan stickers"}
                    </p>
                  </div>
                  {isPaidUser ? (
                    <button
                      type="button"
                      disabled={savingWatermark}
                      onClick={handleToggleWatermark}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        effectiveWatermark
                          ? "border-border bg-surface text-ink hover:bg-canvas-muted"
                          : "border-action-green/30 bg-action-green/10 text-action-green hover:bg-action-green/15"
                      }`}
                    >
                      {savingWatermark
                        ? "Saving..."
                        : effectiveWatermark
                          ? "Remove"
                          : "Removed"}
                    </button>
                  ) : (
                    <Link
                      href="/pricing"
                      className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2.5 py-1 text-xs font-semibold text-action-green hover:bg-action-green/15"
                    >
                      <Lock className="h-3 w-3" />
                      Pro
                    </Link>
                  )}
                </div>

                {!isPaidUser && showProPrompt ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-3 py-2 text-xs text-ink">
                    <span>
                      {isAuthenticated
                        ? "Upgrade to Pro to remove the qrfast.cc footer or upload a custom logo."
                        : "Sign in and upgrade to Pro to remove the qrfast.cc footer & upload logos."}
                    </span>
                    <Link
                      href="/pricing"
                      className="shrink-0 font-semibold text-utility-blue hover:underline"
                    >
                      Upgrade
                    </Link>
                  </div>
                ) : null}
              </section>

              {/* Export Controls */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Export &amp; Print
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={handleDownloadPng}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
                  >
                    <Download className="h-4 w-4 text-utility-blue" />
                    {exporting === "png" ? "Rendering..." : "Download PNG"}
                  </button>
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={handleDownloadSvg}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
                  >
                    <Download className="h-4 w-4 text-utility-blue" />
                    {exporting === "svg" ? "Rendering..." : "Download SVG"}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-action-green px-4 text-sm font-semibold text-white transition-opacity hover:opacity-95"
                >
                  <Printer className="h-4 w-4" />
                  Print / Save as PDF
                </button>
              </section>
            </div>
          ) : null}

          {/* TAB 3: Folder & Alerts */}
          {activeTab === "folder" ? (
            <div
              role="tabpanel"
              id="studio-panel-folder"
              aria-labelledby="studio-tab-folder"
              className="space-y-4"
            >
              {/* Location / Site Folder & Inspection Schedule */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Location &amp; Inspection Schedule
                  </h2>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Updates your live QR record without changing{" "}
                    <code className="font-mono">/q/{record.short_code}</code>.
                  </p>
                </div>

                {/* Location / Site Folder (Dropdown + Custom Input) */}
                <div className="space-y-2">
                  <label
                    htmlFor="studio-site-folder-select"
                    className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    <Folder className="h-3.5 w-3.5 text-utility-blue" />
                    Location / Site Folder
                  </label>

                  <select
                    id="studio-site-folder-select"
                    value={selectedFolderOption}
                    onChange={(e) => {
                      const val = e.target.value;
                      clearSaveNotices();
                      if (val === "__custom__") {
                        return;
                      }
                      setFolderOverride(val);
                    }}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                  >
                    <option value="">Unassigned (No site folder)</option>
                    {folderSuggestions.map((folder) => (
                      <option key={folder} value={folder}>
                        {folder}
                      </option>
                    ))}
                    {selectedFolderOption === "__custom__" ? (
                      <option value="__custom__">
                        Custom: {folderValue.trim()}
                      </option>
                    ) : null}
                  </select>

                  <input
                    id="studio-site-folder"
                    type="text"
                    value={folderValue}
                    onChange={(e) => {
                      setFolderOverride(e.target.value);
                      clearSaveNotices();
                    }}
                    placeholder="Or type a site / folder (e.g., Main Kitchen, Floor 2)"
                    aria-label="Type a custom location or site folder"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                  />
                </div>

                {/* Inspection Schedule */}
                <div>
                  <label
                    htmlFor="studio-inspection-schedule"
                    className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    <Clock className="h-3.5 w-3.5 text-utility-blue" />
                    Inspection Schedule
                  </label>
                  <select
                    id="studio-inspection-schedule"
                    value={inspectionSchedule}
                    onChange={(e) => {
                      setScheduleOverride(
                        normalizeInspectionSchedule(e.target.value),
                      );
                      clearSaveNotices();
                    }}
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-utility-blue"
                  >
                    {INSPECTION_SCHEDULE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {inspectionSchedule === "custom" ? (
                    <div className="mt-2 flex items-center gap-2">
                      <label
                        htmlFor="studio-custom-interval-hours"
                        className="text-[11px] font-medium text-ink-muted whitespace-nowrap"
                      >
                        Every (hours):
                      </label>
                      <input
                        id="studio-custom-interval-hours"
                        type="number"
                        min={MIN_CUSTOM_INTERVAL_HOURS}
                        max={MAX_CUSTOM_INTERVAL_HOURS}
                        value={customIntervalHours}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          if (Number.isFinite(parsed)) {
                            setCustomIntervalHoursOverride(
                              Math.min(
                                MAX_CUSTOM_INTERVAL_HOURS,
                                Math.max(
                                  MIN_CUSTOM_INTERVAL_HOURS,
                                  Math.round(parsed),
                                ),
                              ),
                            );
                          }
                          clearSaveNotices();
                        }}
                        className="w-24 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                      />
                      <span className="text-[11px] text-ink-muted">1–720h</span>
                    </div>
                  ) : null}
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Overdue assets highlight automatically on the Dashboard and{" "}
                    <code className="font-mono">/q/{record.short_code}</code>.
                  </p>
                </div>

                {inspectionSchedule !== "none" ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3 py-2.5">
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        Production Run Status
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {isPaused
                          ? "Paused — overdue schedule alerts are suppressed while idle."
                          : "Running — overdue alerts trigger on schedule."}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingPause}
                      onClick={handleToggleProductionPaused}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        isPaused
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15"
                          : "border-action-green/35 bg-action-green/10 text-action-green hover:bg-action-green/15"
                      }`}
                    >
                      {savingPause ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isPaused ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Pause className="h-3.5 w-3.5" />
                      )}
                      {isPaused ? "Paused (Resume)" : "Running (Pause)"}
                    </button>
                  </div>
                ) : null}
              </section>

              {/* Manager WhatsApp Faulty Alert Configuration */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-action-green" />
                  <h2 className="text-sm font-semibold text-ink">
                    Faulty Alert Settings (WhatsApp)
                  </h2>
                </div>

                <div>
                  <label
                    htmlFor="studio-manager-whatsapp"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Manager WhatsApp Number
                  </label>
                  <input
                    id="studio-manager-whatsapp"
                    type="tel"
                    value={managerWhatsapp}
                    onChange={(e) => {
                      setManagerWhatsappOverride(e.target.value);
                      clearSaveNotices();
                    }}
                    placeholder="+91 9876543210 (Optional)"
                    className="mt-1.5 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-ink outline-none focus:border-utility-blue"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Workers reporting Faulty or Needs Maintenance see a 1-tap
                    WhatsApp alert button pre-addressed to this number.
                  </p>
                </div>
              </section>

              {/* Compliance Audit Report & Inspection Logs */}
              <section className="rounded-xl border border-border bg-surface p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-utility-blue" />
                    <h2 className="text-sm font-semibold text-ink">
                      Worker Inspection Logs &amp; Audit
                    </h2>
                  </div>
                  {canPersistChanges ? (
                    <span className="font-mono text-[11px] text-ink-muted">
                      {isLoadingOwnerLogs
                        ? "Loading..."
                        : `${filteredAuditLogs.length} ${
                            filteredAuditLogs.length === 1 ? "log" : "logs"
                          }`}
                    </span>
                  ) : null}
                </div>

                {!canPersistChanges ? (
                  <p className="rounded-lg border border-border bg-canvas px-3 py-2.5 text-xs text-ink-muted">
                    Sign in as the QR owner to view private frontline inspection
                    logs and download inspection reports.
                  </p>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        <Calendar className="h-3.5 w-3.5 text-utility-blue" />
                        Date Range
                      </span>
                      <div
                        role="group"
                        aria-label="Studio audit report date range"
                        className="grid grid-cols-3 gap-1.5"
                      >
                        {AUDIT_DATE_RANGE_OPTIONS.map((option) => {
                          const active = auditDateRange === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => {
                                setAuditDateRange(option.id);
                                setAuditMessage(null);
                              }}
                              aria-pressed={active}
                              className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                                active
                                  ? "border-ink bg-ink text-white"
                                  : "border-border bg-canvas text-ink-muted hover:bg-canvas-muted hover:text-ink"
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={exportingAudit !== null}
                        onClick={() => handleExportAudit("pdf")}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
                      >
                        {exportingAudit === "pdf" ? (
                          <Loader2 className="h-4 w-4 animate-spin text-utility-blue" />
                        ) : (
                          <FileText className="h-4 w-4 text-utility-blue" />
                        )}
                        <span>
                          {exportingAudit === "pdf"
                            ? "Generating..."
                            : "Export Audit PDF"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingAudit !== null}
                        onClick={() => handleExportAudit("csv")}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
                      >
                        {exportingAudit === "csv" ? (
                          <Loader2 className="h-4 w-4 animate-spin text-action-green" />
                        ) : isPaidUser ? (
                          <Download className="h-4 w-4 text-action-green" />
                        ) : (
                          <Lock className="h-4 w-4 text-utility-blue" />
                        )}
                        <span>
                          {exportingAudit === "csv"
                            ? "Exporting..."
                            : "Export CSV"}
                        </span>
                        {!isPaidUser ? (
                          <span className="rounded bg-action-green/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-action-green">
                            Pro
                          </span>
                        ) : null}
                      </button>
                    </div>

                    {!isPaidUser && showProPrompt ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-utility-blue/30 bg-utility-blue/5 px-3 py-2 text-xs text-ink">
                        <span>
                          {isAuthenticated
                            ? "Upgrade to Pro to export CSV audit logs and unlock full PDF history."
                            : "Sign in and upgrade to Pro to export CSV audit logs."}
                        </span>
                        <Link
                          href="/pricing"
                          className="shrink-0 font-semibold text-utility-blue hover:underline"
                        >
                          Upgrade
                        </Link>
                      </div>
                    ) : null}

                    {auditMessage ? (
                      <div
                        role="status"
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                          auditMessage.tone === "error"
                            ? "border-alert-red/30 bg-alert-red/5 text-alert-red"
                            : "border-border bg-canvas text-ink-muted"
                        }`}
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{auditMessage.text}</span>
                      </div>
                    ) : null}

                    {filteredAuditLogs.length > 0 ? (
                      <div className="space-y-2 border-t border-border pt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                          Recent Inspections
                        </p>
                        <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
                          {filteredAuditLogs.slice(0, 5).map((log) => {
                            const eqStatus = resolveLogEquipmentStatus(log);
                            const sigUrl = extractSignatureDataUrl(
                              log.step_results,
                            );
                            return (
                              <div
                                key={log.id}
                                className="rounded-lg border border-border bg-canvas p-2.5 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-ink">
                                    {log.inspector_name}
                                  </span>
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                      eqStatus === "faulty"
                                        ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                                        : eqStatus === "maintenance"
                                          ? "border-amber-500/30 bg-amber-500/10 text-amber-700"
                                          : "border-action-green/30 bg-action-green/10 text-action-green"
                                    }`}
                                  >
                                    {eqStatus}
                                  </span>
                                </div>
                                <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
                                  {new Date(log.created_at).toLocaleString()}
                                </p>
                                {log.notes ? (
                                  <p className="mt-1 text-xs text-ink-muted">
                                    {log.notes}
                                  </p>
                                ) : null}
                                {sigUrl ? (
                                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/70 pt-1.5">
                                    <span className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                                      Signature
                                    </span>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={sigUrl}
                                      alt={`Signature of ${log.inspector_name}`}
                                      className="h-7 w-24 rounded border border-border bg-white object-contain p-0.5"
                                    />
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            </div>
          ) : null}
        </aside>

        {/* Right Live Printable Sticker Preview */}
        <section
          aria-label="Printable Sticker Preview"
          className="flex flex-col items-center justify-center rounded-xl border border-border bg-canvas-muted/60 p-4 sm:p-8 lg:sticky lg:top-4 lg:col-span-7 print:col-span-12 print:border-0 print:bg-white print:p-0"
        >
          {labelTheme !== "classic" ? (
            <div
              id="printable-sticker"
              className="flex w-full items-center justify-center py-4"
            >
              <QrCodePreview
                value={scanUrl}
                size={210}
                logoSrc={activeLogoSrc}
                showWatermark={effectiveWatermark}
                theme={labelTheme}
                themeColor={themeColor}
                dotStyle={dotStyle}
                title={headerTitle || "Operations SOP"}
                subtitle={subtitle || "Scan for step-by-step instructions"}
                folder={activeFolderLabel}
                shortCode={record.short_code}
                scheduleLabel={
                  inspectionSchedule === "custom"
                    ? `Every ${normalizeCustomIntervalHours(customIntervalHours) ?? 24}h`
                    : inspectionSchedule !== "none"
                      ? (INSPECTION_SCHEDULE_OPTIONS.find(
                          (o) => o.value === inspectionSchedule,
                        )?.label ?? "")
                      : ""
                }
              />
            </div>
          ) : (
            <div
              id="printable-sticker"
              data-preset={preset}
              className={`relative flex flex-col items-center rounded-xl border bg-white text-center ${presetContainerClasses[preset]}`}
            >
              {/* Equipment Plate / Poster Top Bar */}
              {preset !== "thermal-sticker" ? (
                <div className="w-full border-b border-border pb-3">
                  <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-ink" />
                  <h2
                    className={`font-bold tracking-tight text-ink ${
                      preset === "a4-poster" ? "text-2xl" : "text-xl"
                    }`}
                  >
                    {headerTitle || "Operations SOP"}
                  </h2>
                  <p
                    className={`mt-1 font-medium text-ink-muted ${
                      preset === "a4-poster" ? "text-sm" : "text-xs"
                    }`}
                  >
                    {subtitle || "Scan for step-by-step instructions"}
                  </p>
                </div>
              ) : (
                <div className="w-full pb-2">
                  <h2 className="text-base font-bold leading-tight text-ink">
                    {headerTitle || "Operations SOP"}
                  </h2>
                  <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                    {subtitle || "Scan for instructions"}
                  </p>
                </div>
              )}

              {/* High-ECC QR Code with Optional Center Logo & Tight Anti-Crop Watermark */}
              <div className="my-2 flex flex-col items-center">
                <QrCodePreview
                  value={scanUrl}
                  size={qrSizeByPreset[preset]}
                  logoSrc={activeLogoSrc}
                  showWatermark={effectiveWatermark}
                  dotStyle={dotStyle}
                />
                <div className="mt-3 inline-flex items-center gap-1.5 rounded border border-border bg-canvas-muted px-2.5 py-1 font-mono text-xs font-semibold text-ink">
                  ID: {record.short_code}
                </div>
              </div>

              <div className="w-full pt-1">
                <span className="sr-only">
                  {effectiveWatermark
                    ? "Powered by qrfast.cc"
                    : "Watermark disabled"}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Product Library Manager Modal */}
      {showProductLibraryModal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="IPQC Product Library Manager"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden"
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

            {/* Add / Edit Product Form */}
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
                  placeholder="Material Grade (e.g., PP Homo)"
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
                  placeholder="Cavity Nos (e.g., 1-4)"
                  className="rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-xs text-ink outline-none focus:border-utility-blue"
                />
                <input
                  type="text"
                  value={prodMasterRef}
                  onChange={(e) => setProdMasterRef(e.target.value)}
                  placeholder="Master Sample Ref (e.g., GS-01)"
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

            {/* CSV Bulk Import */}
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

            {/* Existing Products List */}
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
