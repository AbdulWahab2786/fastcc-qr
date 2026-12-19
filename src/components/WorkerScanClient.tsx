"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Delete,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { IpqcScanForm } from "@/components/IpqcScanForm";
import { SignaturePad } from "@/components/SignaturePad";
import { trackEvent } from "@/components/AnalyticsProvider";
import { getScheduleStatus } from "@/lib/inspection-schedule";
import { isIpqcConfig } from "@/lib/ipqc-schema";
import { stampInspectionPhoto } from "@/lib/photo-watermark";
import { createClient } from "@/lib/supabase/client";
import { buildFaultyWhatsAppAlertUrl } from "@/lib/whatsapp";
import {
  getWorkerStrings,
  isWorkerLang,
  WORKER_LANGS,
  type WorkerLang,
  type WorkerStrings,
} from "@/lib/worker-i18n";
import {
  getDemoQrRecord,
  getDemoSopSteps,
  getLocalQrRecord,
  getLocalSopSteps,
  getQrScanUrl,
  saveLocalInspectionLog,
  saveLocalQrRecord,
  uploadInspectionPhoto,
} from "@/lib/qr-utils";
import type { PaperFormField, VideoSopChecklistItem } from "@/types/ai";
import type { EquipmentStatus, InspectionStatus, Json } from "@/types/database";
import type { QrCodeRow, SopStepRow } from "@/types/qr";

const WORKER_LANG_STORAGE_KEY = "fastcc_worker_lang";
const workerLangListeners = new Set<() => void>();

function subscribeWorkerLang(listener: () => void): () => void {
  workerLangListeners.add(listener);
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === WORKER_LANG_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    workerLangListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getWorkerLangSnapshot(): WorkerLang {
  if (typeof window === "undefined") return "en";
  try {
    const stored = window.localStorage.getItem(WORKER_LANG_STORAGE_KEY);
    return isWorkerLang(stored) ? stored : "en";
  } catch {
    return "en";
  }
}

function getWorkerLangServerSnapshot(): WorkerLang {
  return "en";
}

function setStoredWorkerLang(nextLang: WorkerLang): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WORKER_LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage errors (e.g. private browsing).
    }
  }
  workerLangListeners.forEach((listener) => listener());
}

interface CachedWorkerTranslation {
  title: string;
  items: string[];
}

export interface WorkerPinLockState {
  required: boolean;
  unlocked: boolean;
  staffName: string | null;
}

interface WorkerScanClientProps {
  routeId: string;
  initialRecord: QrCodeRow | null;
  initialSteps: SopStepRow[];
  supabaseConfigured: boolean;
  initialPinLock?: WorkerPinLockState;
}

interface ParsedConfig {
  summary?: string;
  checklist: VideoSopChecklistItem[];
  fields: PaperFormField[];
  url?: string;
  fileUrl?: string;
  managerWhatsapp?: string;
}

interface SubmittedConfirmation {
  inspectorName: string;
  status: InspectionStatus;
  equipmentStatus: EquipmentStatus;
  submittedAt: string;
  savedLocally: boolean;
  photoName: string | null;
  photoUrl: string | null;
  isDuplicatePhoto: boolean;
  signatureDataUrl: string | null;
  notes: string;
}

function formatLastInspected(iso: string, justNowLabel: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return justNowLabel;
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getLiveStatusMeta(
  status: EquipmentStatus,
  t: WorkerStrings,
): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  switch (status) {
    case "maintenance":
      return {
        label: t.statusMaintenanceBadge,
        badgeClass:
          "border-amber-500/40 bg-amber-500/10 text-amber-700",
        dotClass: "bg-amber-500",
      };
    case "faulty":
      return {
        label: t.statusFaultyBadge,
        badgeClass:
          "border-alert-red/40 bg-alert-red/10 text-alert-red",
        dotClass: "bg-alert-red",
      };
    case "ok":
    default:
      return {
        label: t.statusOkBadge,
        badgeClass:
          "border-action-green/40 bg-action-green/10 text-action-green",
        dotClass: "bg-action-green",
      };
  }
}

const subscribeNoop = () => () => {};

function isRecord(value: unknown): value is Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseConfigJson(config: Json): ParsedConfig {
  if (!isRecord(config)) {
    return { checklist: [], fields: [] };
  }

  const summary =
    typeof config.summary === "string" && config.summary.trim()
      ? config.summary.trim()
      : undefined;

  const checklist: VideoSopChecklistItem[] = Array.isArray(config.checklist)
    ? config.checklist
        .filter(isRecord)
        .map((item) => ({
          label:
            typeof item.label === "string" && item.label.trim()
              ? item.label.trim()
              : "Verify step completed",
          required: typeof item.required === "boolean" ? item.required : true,
        }))
    : [];

  const fields: PaperFormField[] = Array.isArray(config.fields)
    ? config.fields
        .filter(isRecord)
        .map((item, idx) => {
          const rawType = item.type;
          const type =
            rawType === "pass_fail" ||
            rawType === "text" ||
            rawType === "number" ||
            rawType === "photo"
              ? rawType
              : "pass_fail";

          const translations: Record<string, string> = {};
          if (isRecord(item.translations)) {
            for (const [lang, val] of Object.entries(item.translations)) {
              if (typeof val === "string" && val.trim()) {
                translations[lang] = val.trim();
              }
            }
          }

          return {
            id:
              typeof item.id === "string" && item.id.trim()
                ? item.id.trim()
                : `field_${idx + 1}`,
            label:
              typeof item.label === "string" && item.label.trim()
                ? item.label.trim()
                : `Check ${idx + 1}`,
            type,
            required: typeof item.required === "boolean" ? item.required : true,
            translations,
          };
        })
    : [];

  const url =
    typeof config.url === "string" && config.url.trim()
      ? config.url.trim()
      : undefined;
  const fileUrl =
    typeof config.fileUrl === "string" && config.fileUrl.trim()
      ? config.fileUrl.trim()
      : undefined;
  const managerWhatsapp =
    typeof config.manager_whatsapp === "string" && config.manager_whatsapp.trim()
      ? config.manager_whatsapp.trim()
      : undefined;

  return { summary, checklist, fields, url, fileUrl, managerWhatsapp };
}

function formatTimestampSec(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getStepLocalizedText(
  step: SopStepRow,
  legacyLanguageKey: string,
  fallbackTitle?: string,
  fallbackInstruction?: string,
): { title: string; instruction: string } {
  if (isRecord(step.translations_json)) {
    const entry = step.translations_json[legacyLanguageKey];
    if (isRecord(entry)) {
      const trTitle =
        typeof entry.title === "string" && entry.title.trim()
          ? entry.title.trim()
          : fallbackTitle || step.title;
      const trDesc =
        typeof entry.description === "string" && entry.description.trim()
          ? entry.description.trim()
          : fallbackInstruction || step.instruction;
      return { title: trTitle, instruction: trDesc };
    }
  }
  return {
    title: fallbackTitle || step.title,
    instruction: fallbackInstruction || step.instruction,
  };
}

function getSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function splitNoteSegments(notes: string): string[] {
  return notes
    .split(",")
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function hasIssueChipInNotes(notes: string, chip: string): boolean {
  const target = chip.trim().toLowerCase();
  return splitNoteSegments(notes).some(
    (segment) => segment.toLowerCase() === target,
  );
}

function toggleIssueChipInNotes(notes: string, chip: string): string {
  const target = chip.trim().toLowerCase();
  const segments = splitNoteSegments(notes);
  const exists = segments.some((segment) => segment.toLowerCase() === target);
  if (exists) {
    return segments
      .filter((segment) => segment.toLowerCase() !== target)
      .join(", ");
  }
  return [...segments, chip.trim()].join(", ");
}

export function WorkerScanClient({
  routeId,
  initialRecord,
  initialSteps,
  supabaseConfigured,
  initialPinLock = { required: false, unlocked: true, staffName: null },
}: WorkerScanClientProps) {
  const router = useRouter();
  const localRecord = useSyncExternalStore(
    subscribeNoop,
    () => (initialRecord ? null : getLocalQrRecord(routeId)),
    () => null,
  );

  const localSteps = useSyncExternalStore(
    subscribeNoop,
    () =>
      initialSteps.length > 0
        ? initialSteps
        : getLocalSopSteps(localRecord?.short_code ?? routeId),
    () => initialSteps,
  );

  const demoRecord = useMemo(() => getDemoQrRecord(routeId), [routeId]);
  const demoSteps = useMemo(() => getDemoSopSteps(), []);

  const isDemoFallback = !initialRecord && !localRecord;
  const record = initialRecord ?? localRecord ?? demoRecord;
  const steps =
    initialSteps.length > 0
      ? initialSteps
      : localSteps.length > 0
        ? localSteps
        : isDemoFallback && record.type === "video_sop"
          ? demoSteps
          : [];

  const isLocalFallback = !initialRecord;
  const isIpqcMode = isIpqcConfig(record.config_json);
  const parsedConfig = parseConfigJson(record.config_json);

  const hasSopOrChecklist =
    record.type === "video_sop" ||
    record.type === "sop" ||
    parsedConfig.checklist.length > 0 ||
    steps.length > 0;

  const effectiveType: "video_sop" | "sop" | "paper_form" | "url" | "file" =
    record.type === "video_sop"
      ? "video_sop"
      : record.type === "paper_form"
        ? "paper_form"
        : hasSopOrChecklist
          ? "sop"
          : record.type === "url" ||
              (record.type === "standard" && record.category === "url")
            ? "url"
            : "file";

  const isSopChecklistMode =
    effectiveType === "video_sop" || effectiveType === "sop";

  const lang = useSyncExternalStore(
    subscribeWorkerLang,
    getWorkerLangSnapshot,
    getWorkerLangServerSnapshot,
  );
  const t = getWorkerStrings(lang);
  const activeLangMeta =
    WORKER_LANGS.find((entry) => entry.code === lang) ?? WORKER_LANGS[0];
  const [translatedCache, setTranslatedCache] = useState<
    Record<string, CachedWorkerTranslation>
  >({});
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [fieldPhotoNames, setFieldPhotoNames] = useState<Record<string, string>>(
    {},
  );
  const [workerName, setWorkerName] = useState(
    initialPinLock.staffName ?? "",
  );
  const [isPinUnlocked, setIsPinUnlocked] = useState(
    !initialPinLock.required || initialPinLock.unlocked,
  );
  const [verifiedStaffName, setVerifiedStaffName] = useState<string | null>(
    initialPinLock.staffName ?? null,
  );
  const [pinDigits, setPinDigits] = useState("");
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [equipmentStatus, setEquipmentStatus] = useState<EquipmentStatus>("ok");
  const [reportedStatus, setReportedStatus] = useState<EquipmentStatus | null>(
    null,
  );
  const [reportedInspectedAt, setReportedInspectedAt] = useState<string | null>(
    null,
  );
  const [proofPhotoName, setProofPhotoName] = useState<string | null>(null);
  const [proofPhotoFile, setProofPhotoFile] = useState<File | null>(null);
  const [rawPhotoHash, setRawPhotoHash] = useState<string | null>(null);
  const [proofPhotoPreview, setProofPhotoPreview] = useState<string | null>(
    null,
  );
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [signaturePadKey, setSignaturePadKey] = useState(0);
  const [isStampingPhoto, setIsStampingPhoto] = useState(false);
  const stampGenerationRef = useRef(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] =
    useState<SubmittedConfirmation | null>(null);
  const [nowMs] = useState<number>(() => Date.now());

  const liveEquipmentStatus: EquipmentStatus =
    reportedStatus ?? record.current_status ?? "ok";
  const liveLastInspectedAt =
    reportedInspectedAt ?? record.last_inspected_at ?? null;
  const liveStatusMeta = getLiveStatusMeta(liveEquipmentStatus, t);
  const scheduleStatus = getScheduleStatus(
    {
      config_json: record.config_json,
      last_inspected_at: liveLastInspectedAt,
      created_at: record.created_at,
    },
    nowMs,
  );

  const checklistItems: VideoSopChecklistItem[] =
    parsedConfig.checklist.length > 0
      ? parsedConfig.checklist
      : steps.map((s) => ({ label: s.title, required: s.is_critical }));

  const summaryText = parsedConfig.summary ?? record.description ?? "";

  const translationSourceItems: string[] = [summaryText];
  for (const step of steps) {
    translationSourceItems.push(step.title, step.instruction ?? "");
  }
  for (const item of checklistItems) {
    translationSourceItems.push(item.label);
  }
  if (effectiveType === "paper_form") {
    for (const field of parsedConfig.fields) {
      translationSourceItems.push(field.label);
    }
  }
  const translationRequestBody = JSON.stringify({
    qrCodeId: record.id,
    targetLang: lang,
    title: record.title,
    items: translationSourceItems.slice(0, 40),
  });
  const hasTranslatableContent =
    Boolean(record.title.trim()) ||
    translationSourceItems.some((item) => item.trim().length > 0);

  const activeCacheKey = `${record.id}:${lang}`;
  const activeTranslation =
    lang === "en" ? undefined : translatedCache[activeCacheKey];
  const isTranslatingSop = lang !== "en" && translatingKey === activeCacheKey;

  useEffect(() => {
    if (lang === "en") return;
    const cacheKey = `${record.id}:${lang}`;
    if (translatedCache[cacheKey]) return;
    if (!hasTranslatableContent) return;

    let cancelled = false;
    const controller = new AbortController();
    const storageKey = `fastcc_tr_${record.id}_${lang}`;

    async function loadTranslation() {
      try {
        const cachedRaw = window.sessionStorage.getItem(storageKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as unknown;
          if (
            isRecord(parsed) &&
            typeof parsed.title === "string" &&
            Array.isArray(parsed.items)
          ) {
            if (!cancelled) {
              setTranslatedCache((prev) => ({
                ...prev,
                [cacheKey]: {
                  title: parsed.title as string,
                  items: (parsed.items as unknown[]).map((entry) =>
                    typeof entry === "string" ? entry : "",
                  ),
                },
              }));
            }
            return;
          }
        }
      } catch {
        // Ignore sessionStorage read errors.
      }

      if (!cancelled) {
        setTranslatingKey(cacheKey);
      }

      try {
        const res = await fetch("/api/ai/translate-worker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: translationRequestBody,
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as unknown;
        if (
          !cancelled &&
          isRecord(data) &&
          data.fallback !== true &&
          typeof data.title === "string" &&
          Array.isArray(data.items)
        ) {
          const entry: CachedWorkerTranslation = {
            title: data.title,
            items: data.items.map((item) =>
              typeof item === "string" ? item : "",
            ),
          };
          setTranslatedCache((prev) => ({ ...prev, [cacheKey]: entry }));
          try {
            window.sessionStorage.setItem(storageKey, JSON.stringify(entry));
          } catch {
            // Ignore sessionStorage write errors.
          }
        }
      } catch {
        // Silent fallback to English (including request aborts).
      } finally {
        if (!cancelled) {
          setTranslatingKey((prev) => (prev === cacheKey ? null : prev));
        }
      }
    }

    void loadTranslation();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    lang,
    record.id,
    translatedCache,
    hasTranslatableContent,
    translationRequestBody,
  ]);

  const displayTitle = activeTranslation?.title || record.title;
  const displaySummary =
    (activeTranslation?.items[0] || summaryText).trim() || null;

  const checklistOffset = 1 + steps.length * 2;
  const fieldsOffset = checklistOffset + checklistItems.length;

  function getChecklistDisplayLabel(idx: number, fallbackLabel: string): string {
    if (lang === "en") return fallbackLabel;
    return activeTranslation?.items[checklistOffset + idx] || fallbackLabel;
  }

  function getFieldDisplayLabel(field: PaperFormField, idx: number): string {
    if (lang === "en") return field.label;
    return (
      field.translations[activeLangMeta.legacyKey] ??
      activeTranslation?.items[fieldsOffset + idx] ??
      field.label
    );
  }

  function toggleChecklistItem(idx: number) {
    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  async function handleVerifyPin(candidatePin?: string) {
    const pinToVerify = candidatePin ?? pinDigits;
    if (!record.user_id || pinToVerify.length !== 4 || isVerifyingPin) return;

    setPinError(null);
    setIsVerifyingPin(true);
    try {
      const res = await fetch("/api/worker/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: record.user_id,
          pin: pinToVerify,
          qrCodeId: record.id,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        staffName?: string;
        error?: string;
        locked?: boolean;
      };

      if (!res.ok || !data.ok) {
        setPinDigits("");
        setPinError(
          res.status === 429 || data.locked
            ? t.tooManyAttemptsError
            : data.error || t.invalidPinError,
        );
        return;
      }

      const resolvedName = data.staffName?.trim() || "Verified Staff";
      setVerifiedStaffName(resolvedName);
      setWorkerName(resolvedName);
      setIsPinUnlocked(true);
      setPinDigits("");
      setPinError(null);
      router.refresh();
    } catch {
      setPinDigits("");
      setPinError(t.invalidPinError);
    } finally {
      setIsVerifyingPin(false);
    }
  }

  function handlePinKeypadDigit(digit: string) {
    if (isVerifyingPin) return;
    setPinError(null);
    const next = (pinDigits + digit).slice(0, 4);
    setPinDigits(next);
    if (next.length === 4) {
      void handleVerifyPin(next);
    }
  }

  async function handleProofPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const generation = ++stampGenerationRef.current;
    setIsStampingPhoto(true);
    setProofPhotoName(file.name);

    const { stampedFile, rawHash } = await stampInspectionPhoto(file, {
      assetTitle: record.title,
      staffName: verifiedStaffName || workerName.trim() || undefined,
    });
    if (stampGenerationRef.current !== generation) return;

    setProofPhotoName(stampedFile.name);
    setProofPhotoFile(stampedFile);
    setRawPhotoHash(rawHash);
    setIsStampingPhoto(false);

    const reader = new FileReader();
    reader.onload = () => {
      if (
        stampGenerationRef.current === generation &&
        typeof reader.result === "string"
      ) {
        setProofPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(stampedFile);
  }

  function handleFieldPhotoChange(
    fieldId: string,
    e: ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFieldPhotoNames((prev) => ({ ...prev, [fieldId]: file.name }));
    setFormValues((prev) => ({ ...prev, [fieldId]: `photo:${file.name}` }));
  }

  async function handleSubmitLog(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const trimmedName = workerName.trim();
    if (!trimmedName) {
      setSubmitError(t.errWorkerNameRequired);
      return;
    }

    if (isSopChecklistMode) {
      const missingRequired = checklistItems.some(
        (item, idx) => item.required && !checkedItems[idx],
      );
      if (missingRequired) {
        setSubmitError(t.errChecklistRequired);
        return;
      }
    }

    if (effectiveType === "paper_form") {
      const missingFieldIndex = parsedConfig.fields.findIndex(
        (field) => field.required && !formValues[field.id]?.trim(),
      );
      if (missingFieldIndex !== -1) {
        const missingField = parsedConfig.fields[missingFieldIndex];
        const localizedLabel = getFieldDisplayLabel(
          missingField,
          missingFieldIndex,
        );
        setSubmitError(`${t.errFieldRequiredPrefix} "${localizedLabel}".`);
        return;
      }
    }

    let status: InspectionStatus = "pass";
    if (effectiveType === "paper_form") {
      const hasFail = parsedConfig.fields.some(
        (f) => f.type === "pass_fail" && formValues[f.id] === "fail",
      );
      if (hasFail) status = "fail";
    }
    if (equipmentStatus === "faulty") {
      status = "fail";
    } else if (equipmentStatus === "maintenance" && status === "pass") {
      status = "issue";
    }

    const stepResultsPayload = {
      language: activeLangMeta.legacyKey,
      checklist_results:
        isSopChecklistMode
          ? checklistItems.map((item, idx) => ({
              label: item.label,
              required: item.required,
              checked: Boolean(checkedItems[idx]),
            }))
          : undefined,
      form_values: effectiveType === "paper_form" ? formValues : undefined,
      field_photos:
        effectiveType === "paper_form" && Object.keys(fieldPhotoNames).length > 0
          ? fieldPhotoNames
          : undefined,
      photo_proof_name: proofPhotoName,
      ...(signatureDataUrl ? { _signature_data_url: signatureDataUrl } : {}),
    } as unknown as Json;

    setIsSubmitting(true);
    let savedLocally = isLocalFallback || !supabaseConfigured;
    let submittedAt = new Date().toISOString();
    const trimmedNotes = notes.trim();
    let uploadedPhotoUrl: string | null = null;
    let isDuplicatePhoto = false;
    let finalInspectorName = trimmedName;

    if (!savedLocally) {
      try {
        const supabase = createClient();
        uploadedPhotoUrl = proofPhotoFile
          ? await uploadInspectionPhoto(
              supabase,
              record.short_code,
              proofPhotoFile,
            )
          : null;

        const submitRes = await fetch("/api/worker/submit-inspection", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            qrCodeId: record.id,
            inspectorName: trimmedName,
            status,
            equipmentStatus,
            notes: trimmedNotes || null,
            photoUrl: uploadedPhotoUrl,
            photoHash: rawPhotoHash,
            stepResults: stepResultsPayload,
          }),
        });

        if (submitRes.status === 401) {
          const errBody = (await submitRes.json().catch(() => ({}))) as {
            error?: string;
            pinRequired?: boolean;
          };
          setIsSubmitting(false);
          if (errBody.pinRequired) {
            setIsPinUnlocked(false);
          }
          setSubmitError(
            errBody.error || t.pinGateTitle,
          );
          return;
        }

        if (!submitRes.ok) {
          if (initialPinLock.required) {
            setIsSubmitting(false);
            setSubmitError("Could not submit inspection. Please try again.");
            return;
          }
          savedLocally = true;
        } else {
          const okBody = (await submitRes.json()) as {
            inspectorName?: string;
            isDuplicatePhoto?: boolean;
            submittedAt?: string;
          };
          if (okBody.inspectorName) {
            finalInspectorName = okBody.inspectorName;
          }
          if (okBody.isDuplicatePhoto) {
            isDuplicatePhoto = true;
          }
          if (okBody.submittedAt) {
            submittedAt = okBody.submittedAt;
          }
        }
      } catch {
        if (initialPinLock.required) {
          setIsSubmitting(false);
          setSubmitError("Network error while submitting. Please try again.");
          return;
        }
        savedLocally = true;
      }
    }

    if (savedLocally) {
      saveLocalInspectionLog({
        qr_code_id: record.id,
        inspector_name: finalInspectorName,
        status,
        equipment_status: equipmentStatus,
        notes: trimmedNotes || null,
        step_results: stepResultsPayload,
        created_at: submittedAt,
      });
      if (!isDemoFallback) {
        saveLocalQrRecord({
          ...record,
          current_status: equipmentStatus,
          last_inspected_at: submittedAt,
        });
      }
    }

    setReportedStatus(equipmentStatus);
    setReportedInspectedAt(submittedAt);
    setIsSubmitting(false);
    setConfirmation({
      inspectorName: finalInspectorName,
      status,
      equipmentStatus,
      submittedAt,
      savedLocally,
      photoName: proofPhotoName,
      photoUrl: uploadedPhotoUrl,
      isDuplicatePhoto,
      signatureDataUrl,
      notes: trimmedNotes,
    });
    trackEvent("scan_submitted", {
      status,
      equipmentStatus,
      savedLocally,
      qrType: record.type,
    });
  }

  function handleResetConfirmation() {
    setConfirmation(null);
    setCheckedItems({});
    setFormValues({});
    setFieldPhotoNames({});
    setEquipmentStatus("ok");
    setNotes("");
    setIsNotesOpen(false);
    setProofPhotoName(null);
    setProofPhotoFile(null);
    setRawPhotoHash(null);
    setProofPhotoPreview(null);
    setSignatureDataUrl(null);
    setSignaturePadKey((prev) => prev + 1);
    setSubmitError(null);
  }

  const safeExternalUrl = getSafeExternalUrl(
    parsedConfig.url ?? parsedConfig.fileUrl ?? record.description,
  );
  const schedulePillText = scheduleStatus.isPaused
    ? `${scheduleStatus.scheduleLabel} • Paused`
    : scheduleStatus.isOverdue
      ? t.inspectionOverdue
      : scheduleStatus.schedule === "daily"
        ? t.dailyCheck
        : scheduleStatus.schedule === "weekly"
          ? t.weeklyCheck
          : scheduleStatus.schedule === "monthly"
            ? t.monthlyCheck
            : `${scheduleStatus.scheduleLabel} Check`;

  return (
    <main className="min-h-screen bg-canvas text-ink">
      <div className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-lg items-center gap-1.5 overflow-x-auto px-4 py-2">
          <span className="inline-flex shrink-0 items-center text-ink-muted">
            <Globe className="h-4 w-4" />
          </span>
          {WORKER_LANGS.map((entry) => {
            const active = lang === entry.code;
            return (
              <button
                key={entry.code}
                type="button"
                onClick={() => setStoredWorkerLang(entry.code)}
                aria-pressed={active}
                className={`min-h-11 shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors sm:text-sm ${
                  active
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                }`}
              >
                {entry.shortLabel}
              </button>
            );
          })}
          {isTranslatingSop ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1 text-[11px] font-semibold text-utility-blue">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t.translatingSop}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mx-auto flex max-w-lg flex-col gap-5 px-4 py-6">
        <header className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-action-green">
              <ClipboardCheck className="h-4 w-4" />
              {isIpqcMode
                ? t.ipqcBadge
                : effectiveType === "video_sop"
                  ? t.videoSop
                  : effectiveType === "sop"
                    ? t.sopAndChecklist
                    : effectiveType === "paper_form"
                      ? t.digitalForm
                      : effectiveType === "url"
                        ? t.operationalLink
                        : t.shopFloorReference}
            </span>
            <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-xs text-ink-muted">
              {record.short_code}
            </span>
          </div>

          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-ink">
            {displayTitle}
          </h1>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2.5">
            <span
              className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-xs font-bold tracking-wide ${liveStatusMeta.badgeClass}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${liveStatusMeta.dotClass}`}
              />
              {liveStatusMeta.label}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {scheduleStatus.schedule !== "none" ? (
                <span
                  suppressHydrationWarning
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    scheduleStatus.isOverdue
                      ? "border-alert-red/40 bg-alert-red/10 text-alert-red"
                      : "border-border bg-surface text-ink-muted"
                  }`}
                >
                  <Clock
                    className={`h-3 w-3 ${
                      scheduleStatus.isOverdue
                        ? "text-alert-red"
                        : "text-action-green"
                    }`}
                  />
                  {schedulePillText}
                </span>
              ) : null}
              {liveLastInspectedAt ? (
                <span className="font-mono text-xs text-ink-muted">
                  {t.lastInspected}:{" "}
                  {formatLastInspected(liveLastInspectedAt, t.justNow)}
                </span>
              ) : null}
            </div>
          </div>

          {displaySummary ? (
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
              {displaySummary}
            </p>
          ) : null}

          {isLocalFallback ? (
            <div className="mt-3 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-muted">
              Preview mode: loaded from{" "}
              {isDemoFallback ? "built-in demo SOP" : "local device storage"}.
            </div>
          ) : null}
        </header>

        {isIpqcMode && isPinUnlocked ? (
          <IpqcScanForm
            record={record}
            isLocalFallback={isLocalFallback}
            isDemoFallback={isDemoFallback}
            supabaseConfigured={supabaseConfigured}
            verifiedStaffName={verifiedStaffName}
            pinLockRequired={initialPinLock.required}
            managerWhatsapp={parsedConfig.managerWhatsapp}
            langLegacyKey={activeLangMeta.legacyKey}
            t={t}
            onPinRequired={() => setIsPinUnlocked(false)}
            onSubmittedSuccess={(nextStatus, nextAt) => {
              setReportedStatus(nextStatus);
              setReportedInspectedAt(nextAt);
            }}
          />
        ) : confirmation ? (
          <section className="rounded-xl border-2 border-action-green bg-surface p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-action-green/10 text-action-green">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="mt-3 text-xl font-bold text-ink">
              {t.loggedSuccessfully}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t.inspectionRecordedFor}{" "}
              <span className="font-semibold text-ink">
                {confirmation.inspectorName}
              </span>
              .
            </p>

            <div className="mt-4 space-y-2 rounded-lg border border-border bg-canvas p-4 text-left text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t.statusLabel}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                    confirmation.status === "fail"
                      ? "bg-alert-red/10 text-alert-red"
                      : "bg-action-green/10 text-action-green"
                  }`}
                >
                  {confirmation.status}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t.equipmentStatus}</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs font-semibold ${getLiveStatusMeta(confirmation.equipmentStatus, t).badgeClass}`}
                >
                  {getLiveStatusMeta(confirmation.equipmentStatus, t).label}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t.timestampLabel}</span>
                <span className="font-mono text-xs text-ink">
                  {new Date(confirmation.submittedAt).toLocaleString()}
                </span>
              </div>
              {confirmation.photoName ? (
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">{t.photoProof}</span>
                  <span className="truncate font-mono text-xs text-ink">
                    {confirmation.photoName}
                  </span>
                </div>
              ) : null}
              {confirmation.isDuplicatePhoto ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>{t.duplicatePhotoWarning}</span>
                </div>
              ) : null}
              {confirmation.signatureDataUrl ? (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-ink-muted">{t.workerSignatureLabel}</span>
                  <div className="rounded border border-border bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={confirmation.signatureDataUrl}
                      alt={`Signature of ${confirmation.inspectorName}`}
                      className="h-10 w-28 object-contain"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {confirmation.equipmentStatus === "faulty" ||
            confirmation.equipmentStatus === "maintenance" ? (
              <div
                className={`mt-4 rounded-xl border p-4 text-left ${
                  confirmation.equipmentStatus === "faulty"
                    ? "border-alert-red/40 bg-alert-red/5"
                    : "border-amber-500/40 bg-amber-500/10"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      confirmation.equipmentStatus === "faulty"
                        ? "text-alert-red"
                        : "text-amber-700"
                    }`}
                  />
                  <div>
                    <p className="text-sm font-bold text-ink">
                      {confirmation.equipmentStatus === "faulty"
                        ? t.faultReportedTitle
                        : t.maintenanceNeededTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {parsedConfig.managerWhatsapp
                        ? `Pre-filled alert ready for ${parsedConfig.managerWhatsapp}.`
                        : "Opens WhatsApp with a pre-filled report so you can pick your manager or operations group."}
                    </p>
                  </div>
                </div>
                <a
                  href={buildFaultyWhatsAppAlertUrl({
                    managerWhatsapp: parsedConfig.managerWhatsapp,
                    equipmentStatus: confirmation.equipmentStatus,
                    machineTitle: record.title,
                    workerName: confirmation.inspectorName,
                    timestampIso: confirmation.submittedAt,
                    notes: confirmation.notes,
                    photoUrl: confirmation.photoUrl,
                    viewLogUrl: getQrScanUrl(record.short_code),
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-action-green px-4 text-sm font-bold text-white transition-opacity hover:opacity-95"
                >
                  <MessageCircle className="h-5 w-5 shrink-0" />
                  {t.sendWhatsappAlert}
                </a>
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleResetConfirmation}
              className="mt-5 min-h-12 w-full rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted"
            >
              {t.submitAnotherLog}
            </button>
          </section>
        ) : (
          <>
            {!isIpqcMode && isSopChecklistMode ? (
              <>
                <section className="space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {t.sopInstructions} ({steps.length})
                  </h2>
                  {steps.length === 0 ? (
                    <div className="rounded-xl border border-border bg-surface p-5 text-sm text-ink-muted">
                      {t.noSopSteps}
                    </div>
                  ) : (
                    steps.map((step, stepIdx) => {
                      const fallbackStepTitle =
                        lang === "en"
                          ? step.title
                          : activeTranslation?.items[1 + stepIdx * 2] ||
                            step.title;
                      const fallbackStepInstruction =
                        lang === "en"
                          ? step.instruction
                          : activeTranslation?.items[1 + stepIdx * 2 + 1] ||
                            step.instruction;
                      const localized = getStepLocalizedText(
                        step,
                        activeLangMeta.legacyKey,
                        fallbackStepTitle,
                        fallbackStepInstruction,
                      );
                      const timeLabel = formatTimestampSec(step.timestamp_sec);
                      return (
                        <article
                          key={step.id}
                          className={`rounded-xl border p-4 ${
                            step.is_critical
                              ? "border-alert-red/50 bg-alert-red/5"
                              : "border-border bg-surface"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink font-mono text-sm font-bold text-white">
                                {step.step_order}
                              </span>
                              <h3 className="text-base font-semibold leading-snug text-ink">
                                {localized.title}
                              </h3>
                            </div>
                            {timeLabel ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-1 font-mono text-xs font-medium text-ink-muted">
                                <Clock className="h-3.5 w-3.5" />
                                {timeLabel}
                              </span>
                            ) : null}
                          </div>

                          {localized.instruction ? (
                            <p className="mt-2.5 pl-10.5 text-sm leading-relaxed text-ink-muted">
                              {localized.instruction}
                            </p>
                          ) : null}

                          {step.is_critical ? (
                            <div className="mt-3 flex items-center gap-1.5 pl-10.5 text-xs font-semibold text-alert-red">
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                              {t.criticalStep}
                            </div>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </section>

                <section className="rounded-xl border border-border bg-surface p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-ink">
                      {t.checklist}
                    </h2>
                    <span className="font-mono text-xs text-ink-muted">
                      {
                        checklistItems.filter((_, idx) => checkedItems[idx])
                          .length
                      }
                      /{checklistItems.length} {t.checkedCountSuffix}
                    </span>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    {checklistItems.map((item, idx) => {
                      const isChecked = Boolean(checkedItems[idx]);
                      const displayLabel = getChecklistDisplayLabel(
                        idx,
                        item.label,
                      );
                      return (
                        <button
                          key={`${item.label}-${idx}`}
                          type="button"
                          onClick={() => toggleChecklistItem(idx)}
                          aria-pressed={isChecked}
                          className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                            isChecked
                              ? "border-action-green bg-action-green/10 text-ink"
                              : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${
                                isChecked
                                  ? "border-action-green bg-action-green text-white"
                                  : "border-border bg-surface"
                              }`}
                            >
                              {isChecked ? <Check className="h-4 w-4" /> : null}
                            </span>
                            <span className="text-sm font-medium">
                              {displayLabel}
                            </span>
                          </div>
                          {item.required ? (
                            <span className="shrink-0 rounded bg-canvas-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                              {t.required}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : null}

            {effectiveType === "paper_form" ? (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t.inspectionFields} ({parsedConfig.fields.length})
                </h2>

                {parsedConfig.fields.map((field, fieldIdx) => {
                  const localizedLabel = getFieldDisplayLabel(field, fieldIdx);
                  const value = formValues[field.id] ?? "";

                  return (
                    <div
                      key={field.id}
                      className="rounded-xl border border-border bg-surface p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label
                          htmlFor={`field-${field.id}`}
                          className="text-sm font-semibold text-ink"
                        >
                          {localizedLabel}
                        </label>
                        {field.required ? (
                          <span className="shrink-0 rounded bg-canvas-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                            {t.required}
                          </span>
                        ) : null}
                      </div>

                      {field.type === "pass_fail" ? (
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setFormValues((prev) => ({
                                ...prev,
                                [field.id]: "pass",
                              }))
                            }
                            className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border text-sm font-bold transition-colors ${
                              value === "pass"
                                ? "border-action-green bg-action-green text-white"
                                : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                            }`}
                          >
                            <CheckCircle2 className="h-5 w-5" />
                            {t.passLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormValues((prev) => ({
                                ...prev,
                                [field.id]: "fail",
                              }))
                            }
                            className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border text-sm font-bold transition-colors ${
                              value === "fail"
                                ? "border-alert-red bg-alert-red text-white"
                                : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                            }`}
                          >
                            <XCircle className="h-5 w-5" />
                            {t.failLabel}
                          </button>
                        </div>
                      ) : null}

                      {field.type === "text" ? (
                        <input
                          id={`field-${field.id}`}
                          type="text"
                          value={value}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.id]: e.target.value,
                            }))
                          }
                          placeholder={t.enterObservation}
                          className="mt-2.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                        />
                      ) : null}

                      {field.type === "number" ? (
                        <input
                          id={`field-${field.id}`}
                          type="number"
                          inputMode="decimal"
                          value={value}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.id]: e.target.value,
                            }))
                          }
                          placeholder="0.00"
                          className="mt-2.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                        />
                      ) : null}

                      {field.type === "photo" ? (
                        <label className="mt-2.5 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted">
                          <Camera className="h-5 w-5 text-utility-blue" />
                          <span className="truncate">
                            {fieldPhotoNames[field.id]
                              ? `${t.capturedPrefix} ${fieldPhotoNames[field.id]}`
                              : t.tapToCapturePhoto}
                          </span>
                          <input
                            id={`field-${field.id}`}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(e) =>
                              handleFieldPhotoChange(field.id, e)
                            }
                            className="sr-only"
                          />
                        </label>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ) : null}

            {effectiveType === "url" ? (
              <section className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-utility-blue">
                  <ShieldCheck className="h-4 w-4" />
                  {t.verifiedOperationalDest}
                </div>
                {safeExternalUrl ? (
                  <>
                    <p className="mt-2 break-all rounded-lg border border-border bg-canvas px-3 py-2.5 font-mono text-xs text-ink-muted">
                      {safeExternalUrl}
                    </p>
                    <a
                      href={safeExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-utility-blue px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                    >
                      {t.openLink}
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-ink-muted">
                    {displaySummary || "No destination URL provided."}
                  </p>
                )}
              </section>
            ) : null}

            {effectiveType === "file" ? (
              <section className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <FileText className="h-4 w-4" />
                  {t.documentInstructions}
                </div>
                <div className="mt-3 whitespace-pre-wrap rounded-lg border border-border bg-canvas p-4 text-sm leading-relaxed text-ink">
                  {displaySummary || "No instructions added to this QR yet."}
                </div>
                {safeExternalUrl ? (
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-utility-blue px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {t.openFile}
                    <ExternalLink className="h-4 w-4" />
                  </a>
                ) : null}
              </section>
            ) : null}

            {isSopChecklistMode || effectiveType === "paper_form" || isIpqcMode ? (
              !isPinUnlocked ? (
                <section
                  aria-label={t.pinGateTitle}
                  className="rounded-xl border border-border bg-surface p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-utility-blue/10 text-utility-blue">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-ink">
                        {t.pinGateTitle}
                      </h2>
                      <p className="text-xs text-ink-muted">
                        {t.pinGateSubtitle}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-muted">
                    {t.pinGateReadOnlyNotice}
                  </p>

                  <div
                    aria-label="Entered PIN"
                    className="mt-4 flex items-center justify-center gap-3"
                  >
                    {[0, 1, 2, 3].map((idx) => {
                      const filled = idx < pinDigits.length;
                      return (
                        <span
                          key={idx}
                          className={`flex h-12 w-12 items-center justify-center rounded-xl border-2 font-mono text-xl font-bold transition-colors ${
                            filled
                              ? "border-ink bg-ink text-white"
                              : "border-border bg-canvas text-ink-muted"
                          }`}
                        >
                          {filled ? "•" : ""}
                        </span>
                      );
                    })}
                  </div>

                  {pinError ? (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 p-3 text-xs font-medium text-alert-red"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{pinError}</span>
                    </div>
                  ) : null}

                  <div className="mt-4 grid grid-cols-3 gap-2.5">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(
                      (digit) => (
                        <button
                          key={digit}
                          type="button"
                          disabled={isVerifyingPin}
                          onClick={() => handlePinKeypadDigit(digit)}
                          className="flex min-h-12 items-center justify-center rounded-xl border border-border bg-canvas font-mono text-lg font-bold text-ink transition-colors hover:bg-canvas-muted active:bg-ink active:text-white disabled:opacity-50"
                        >
                          {digit}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      disabled={isVerifyingPin || pinDigits.length === 0}
                      onClick={() => {
                        setPinDigits("");
                        setPinError(null);
                      }}
                      className="flex min-h-12 items-center justify-center rounded-xl border border-border bg-canvas px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-canvas-muted disabled:opacity-40"
                    >
                      {t.clearPin}
                    </button>
                    <button
                      type="button"
                      disabled={isVerifyingPin}
                      onClick={() => handlePinKeypadDigit("0")}
                      className="flex min-h-12 items-center justify-center rounded-xl border border-border bg-canvas font-mono text-lg font-bold text-ink transition-colors hover:bg-canvas-muted active:bg-ink active:text-white disabled:opacity-50"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      disabled={isVerifyingPin || pinDigits.length === 0}
                      onClick={() =>
                        setPinDigits((prev) => prev.slice(0, -1))
                      }
                      aria-label="Backspace"
                      className="flex min-h-12 items-center justify-center rounded-xl border border-border bg-canvas text-ink-muted transition-colors hover:bg-canvas-muted disabled:opacity-40"
                    >
                      <Delete className="h-5 w-5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isVerifyingPin || pinDigits.length !== 4}
                    onClick={() => void handleVerifyPin()}
                    className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-action-green px-4 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                  >
                    {isVerifyingPin ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t.verifyingPin}
                      </>
                    ) : (
                      <>
                        <KeyRound className="h-4 w-4" />
                        {t.unlockWithPin}
                      </>
                    )}
                  </button>
                </section>
              ) : (
              <form
                onSubmit={handleSubmitLog}
                className="rounded-xl border border-border bg-surface p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">
                      {t.submitInspection}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {t.zeroLoginSignoff}
                    </p>
                  </div>
                  {verifiedStaffName ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2.5 py-1 text-xs font-semibold text-action-green">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {t.verifiedStaffBadge}: {verifiedStaffName}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <label
                      htmlFor="worker-name"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      {t.workerName} *
                    </label>
                    <input
                      id="worker-name"
                      type="text"
                      required
                      readOnly={Boolean(verifiedStaffName)}
                      value={workerName}
                      onChange={(e) => {
                        if (!verifiedStaffName) setWorkerName(e.target.value);
                      }}
                      placeholder={t.workerNamePlaceholder}
                      className={`mt-1.5 min-h-12 w-full rounded-lg border border-border px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none ${
                        verifiedStaffName
                          ? "bg-canvas-muted font-semibold"
                          : "bg-canvas"
                      }`}
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {t.equipmentStatus} *
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Equipment status"
                      className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={equipmentStatus === "ok"}
                        onClick={() => setEquipmentStatus("ok")}
                        className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors ${
                          equipmentStatus === "ok"
                            ? "border-action-green bg-action-green text-white"
                            : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{t.ok}</span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={equipmentStatus === "maintenance"}
                        onClick={() => setEquipmentStatus("maintenance")}
                        className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors ${
                          equipmentStatus === "maintenance"
                            ? "border-amber-500 bg-amber-500 text-white"
                            : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                        }`}
                      >
                        <Wrench className="h-4 w-4 shrink-0" />
                        <span>{t.needsMaintenance}</span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={equipmentStatus === "faulty"}
                        onClick={() => setEquipmentStatus("faulty")}
                        className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors ${
                          equipmentStatus === "faulty"
                            ? "border-alert-red bg-alert-red text-white"
                            : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                        }`}
                      >
                        <XCircle className="h-4 w-4 shrink-0" />
                        <span>{t.faulty}</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-muted">
                    Submitting this inspection records your name, device GPS
                    coordinates, camera photo proof, and digital signature for
                    workplace safety &amp; audit logs.{" "}
                    <Link
                      href="/privacy"
                      className="font-medium text-ink underline hover:text-utility-blue"
                    >
                      Privacy Policy
                    </Link>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t.photoProof}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-utility-blue/30 bg-utility-blue/10 px-2 py-0.5 text-[11px] font-medium text-utility-blue">
                        <ShieldCheck className="h-3 w-3" />
                        {t.liveCameraProofBadge}
                      </span>
                    </div>
                    <label className="mt-1.5 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted">
                      {isStampingPhoto ? (
                        <Loader2 className="h-5 w-5 animate-spin text-utility-blue" />
                      ) : (
                        <Camera className="h-5 w-5 text-utility-blue" />
                      )}
                      <span className="truncate">
                        {isStampingPhoto
                          ? t.stampingTimeGps
                          : proofPhotoName
                            ? `${t.photoAttachedPrefix} ${proofPhotoName}`
                            : t.takePhotoProof}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleProofPhotoChange}
                        className="sr-only"
                      />
                    </label>
                    {proofPhotoPreview ? (
                      <div className="mt-2 overflow-hidden rounded-lg border border-border">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={proofPhotoPreview}
                          alt="Captured inspection proof"
                          className="max-h-56 w-full object-cover"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="worker-notes"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      {t.notesObservations}
                    </label>
                    {equipmentStatus === "maintenance" ||
                    equipmentStatus === "faulty" ||
                    isNotesOpen ? (
                      <div
                        role="group"
                        aria-label="Quick-select issue chips"
                        className="mt-2 flex flex-wrap gap-1.5"
                      >
                        {t.quickIssueChips.map((chip) => {
                          const selected = hasIssueChipInNotes(notes, chip);
                          return (
                            <button
                              key={chip}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setNotes((prev) =>
                                  toggleIssueChipInNotes(prev, chip),
                                )
                              }
                              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                selected
                                  ? "border-ink bg-ink text-white"
                                  : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                              }`}
                            >
                              {selected ? (
                                <Check className="h-3 w-3 shrink-0" />
                              ) : null}
                              <span>{chip}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                    <input
                      id="worker-notes"
                      type="text"
                      value={notes}
                      onFocus={() => setIsNotesOpen(true)}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t.notesPlaceholder}
                      className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </div>

                  <SignaturePad
                    key={signaturePadKey}
                    onChange={setSignatureDataUrl}
                    disabled={isSubmitting}
                    labels={{
                      title: t.workerDigitalSignature,
                      signed: t.signedBadge,
                      clear: t.clear,
                      hint: t.signHereHint,
                    }}
                  />

                  {submitError ? (
                    <div className="flex items-start gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 p-3 text-sm text-alert-red">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={isSubmitting || isStampingPhoto}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-action-green px-4 text-base font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        {t.submitting}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-5 w-5" />
                        {t.submitInspection}
                      </>
                    )}
                  </button>
                </div>
              </form>
              )
            ) : null}
          </>
        )}

        {record.show_watermark ? (
          <footer className="pt-2 pb-6">
            <Link
              href="/"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-xs font-semibold text-ink-muted transition-colors hover:border-ink hover:text-ink"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/fastcc-logo.png"
                alt="FastCC QR"
                width={20}
                height={20}
                className="h-5 w-5 rounded border border-border bg-white object-contain p-0.5"
              />
              <span>Powered by FastCC QR — Create Free Operational QRs</span>
            </Link>
          </footer>
        ) : null}
      </div>
    </main>
  );
}
