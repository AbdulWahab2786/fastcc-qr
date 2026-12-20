"use client";

import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ImageIcon,
  Loader2,
  MessageCircle,
  Minus,
  Package,
  PauseCircle,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { trackEvent } from "@/components/AnalyticsProvider";
import { SignaturePad } from "@/components/SignaturePad";
import { getScheduleStatus } from "@/lib/inspection-schedule";
import {
  calculateIpqcSummary,
  evaluateWeightTolerance,
  extractIpqcConfig,
  generateIpqcReportNo,
  mapDispositionToEquipmentStatus,
  resolveActiveProductContext,
  sanitizeIpqcPayload,
  type CustomProductInput,
  type IpqcCheckStatus,
  type IpqcDimensionRow,
  type IpqcFitmentCheckRow,
  type IpqcProductLibraryItem,
  type IpqcSubmissionPayload,
  type IpqcVisualDefectEntry,
} from "@/lib/ipqc-schema";
import { stampInspectionPhoto } from "@/lib/photo-watermark";
import {
  getQrScanUrl,
  saveLocalInspectionLog,
  saveLocalQrRecord,
} from "@/lib/qr-utils";
import { buildIpqcWhatsAppAlertUrl } from "@/lib/whatsapp";
import type { WorkerStrings } from "@/lib/worker-i18n";
import type {
  EquipmentStatus,
  IpqcDisposition,
  Json,
} from "@/types/database";
import type { QrCodeRow } from "@/types/qr";

interface IpqcScanFormProps {
  record: QrCodeRow;
  productLibrary?: IpqcProductLibraryItem[];
  allowPhoto?: boolean;
  isLocalFallback: boolean;
  isDemoFallback: boolean;
  supabaseConfigured: boolean;
  verifiedStaffName: string | null;
  pinLockRequired: boolean;
  managerWhatsapp?: string;
  langLegacyKey: string;
  t: WorkerStrings;
  onPinRequired: () => void;
  onSubmittedSuccess: (
    equipmentStatus: EquipmentStatus,
    submittedAt: string,
  ) => void;
}

interface StoredProductSelection {
  mode: "library" | "custom" | "qr_default";
  productId?: string | null;
  customInput?: CustomProductInput | null;
}

function getActiveProductStorageKey(qrId: string): string {
  return `fastcc_ipqc_active_product_${qrId}`;
}

const productSelectionListeners = new Set<() => void>();

function subscribeProductSelection(listener: () => void): () => void {
  productSelectionListeners.add(listener);
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("fastcc_ipqc_active_product_")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    productSelectionListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getProductSelectionServerSnapshot(): string | null {
  return null;
}

function parseStoredProductSelection(
  raw: string | null,
): StoredProductSelection | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredProductSelection;
    if (
      parsed &&
      (parsed.mode === "library" ||
        parsed.mode === "custom" ||
        parsed.mode === "qr_default")
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

interface EditableDimensionRow extends IpqcDimensionRow {
  id: string;
  isCustom: boolean;
}

interface IpqcConfirmationState {
  reportNo: string;
  batchLotNo: string;
  disposition: IpqcDisposition;
  rejectionPct: number;
  acceptedPcs: number;
  inspectedPcs: number;
  heldQty: number;
  inspectorName: string;
  submittedAt: string;
  savedLocally: boolean;
  photoName: string | null;
  isDuplicatePhoto: boolean;
  signatureDataUrl: string | null;
}

const SHIFT_OPTIONS = ["Shift A", "Shift B", "Shift C"] as const;

function getDefaultShift(): string {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 14) return "Shift A";
  if (hour >= 14 && hour < 22) return "Shift B";
  return "Shift C";
}

function buildInitialVisualDefects(
  names: readonly string[],
): IpqcVisualDefectEntry[] {
  return names.map((name) => ({
    name,
    status: "ok",
    affected_pcs: 0,
    observation: "",
  }));
}

function buildInitialDimensions(
  specs: ReturnType<typeof extractIpqcConfig>["ipqc_dimensions"],
): EditableDimensionRow[] {
  return specs.map((spec, idx) => ({
    id: `dim-preset-${idx}`,
    drawing_ref: spec.drawing_ref,
    nominal_tol_mm: spec.nominal_tol_mm,
    instrument_gauge_id: spec.instrument_gauge_id,
    s1: "",
    s2: "",
    s3: "",
    status: "na",
    isCustom: false,
  }));
}

function buildInitialFitments(
  specs: ReturnType<typeof extractIpqcConfig>["ipqc_fitments"],
): IpqcFitmentCheckRow[] {
  return specs.map((spec) => ({
    check_fixture_id: spec.check_fixture_id,
    acceptance_criteria: spec.acceptance_criteria,
    status: "na",
    observation: "",
  }));
}

function getDispositionMeta(disposition: IpqcDisposition): {
  label: string;
  badgeClass: string;
} {
  switch (disposition) {
    case "accepted":
      return {
        label: "ACCEPTED",
        badgeClass:
          "border-action-green/40 bg-action-green/10 text-action-green",
      };
    case "hold":
      return {
        label: "HOLD",
        badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-800",
      };
    case "rejected":
      return {
        label: "REJECTED",
        badgeClass: "border-alert-red/40 bg-alert-red/10 text-alert-red",
      };
  }
}

function CheckStatusToggle({
  value,
  onChange,
  compact = false,
}: {
  value: IpqcCheckStatus;
  onChange: (next: IpqcCheckStatus) => void;
  compact?: boolean;
}) {
  const options: {
    val: IpqcCheckStatus;
    label: string;
    activeClass: string;
  }[] = [
    {
      val: "ok",
      label: "OK",
      activeClass: "border-action-green bg-action-green text-white",
    },
    {
      val: "ng",
      label: "NG",
      activeClass: "border-alert-red bg-alert-red text-white",
    },
    {
      val: "na",
      label: "N/A",
      activeClass: "border-ink bg-ink text-white",
    },
  ];

  return (
    <div
      role="group"
      className={`grid grid-cols-3 gap-2 ${compact ? "w-full" : ""}`}
    >
      {options.map((opt) => {
        const active = value === opt.val;
        return (
          <button
            key={opt.val}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.val)}
            className={`min-h-12 rounded-lg border px-2 text-xs font-bold tracking-wide transition-colors ${
              active
                ? opt.activeClass
                : "border-border bg-canvas text-ink hover:bg-canvas-muted"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function IpqcScanForm({
  record,
  productLibrary = [],
  allowPhoto = true,
  isLocalFallback,
  isDemoFallback,
  supabaseConfigured,
  verifiedStaffName,
  managerWhatsapp,
  langLegacyKey,
  t,
  onPinRequired,
  onSubmittedSuccess,
}: IpqcScanFormProps) {
  const ipqcConfig = useMemo(
    () => extractIpqcConfig(record.config_json),
    [record.config_json],
  );
  const scheduleStatus = useMemo(
    () =>
      getScheduleStatus({
        config_json: record.config_json,
        last_inspected_at: record.last_inspected_at,
        created_at: record.created_at,
      }),
    [record.config_json, record.last_inspected_at, record.created_at],
  );

  // Sticky Active Product Selection (localStorage per QR + config_json.ipqc.active_product_id default)
  const storedProductRaw = useSyncExternalStore(
    subscribeProductSelection,
    () => {
      if (typeof window === "undefined") return null;
      try {
        return window.localStorage.getItem(getActiveProductStorageKey(record.id));
      } catch {
        return null;
      }
    },
    getProductSelectionServerSnapshot,
  );
  const storedProduct = useMemo(
    () => parseStoredProductSelection(storedProductRaw),
    [storedProductRaw],
  );
  const [isProductDrawerOpen, setIsProductDrawerOpen] = useState(false);
  const [isCustomModeTab, setIsCustomModeTab] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [customNameDraft, setCustomNameDraft] = useState("");
  const [customPartNoDraft, setCustomPartNoDraft] = useState("");
  const [customMaterialDraft, setCustomMaterialDraft] = useState("");
  const [customWeightDraft, setCustomWeightDraft] = useState("");
  const [customTolDraft, setCustomTolDraft] = useState("");
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  const effectiveSelection = useMemo(() => {
    if (storedProduct?.mode === "custom" && storedProduct.customInput?.name?.trim()) {
      return {
        selectedId: null as string | null | undefined,
        customInput: storedProduct.customInput,
      };
    }
    if (
      storedProduct?.mode === "library" &&
      storedProduct.productId &&
      productLibrary.some((p) => p.id === storedProduct.productId)
    ) {
      return {
        selectedId: storedProduct.productId,
        customInput: null,
      };
    }
    if (storedProduct?.mode === "qr_default") {
      return {
        selectedId: null as string | null | undefined,
        customInput: null,
      };
    }
    return {
      selectedId: undefined,
      customInput: null,
    };
  }, [storedProduct, productLibrary]);

  const resolvedProduct = useMemo(
    () =>
      resolveActiveProductContext(
        record.config_json,
        productLibrary,
        effectiveSelection.selectedId,
        effectiveSelection.customInput,
      ),
    [
      record.config_json,
      productLibrary,
      effectiveSelection.selectedId,
      effectiveSelection.customInput,
    ],
  );
  const specs = resolvedProduct.ipqc_specs;
  const activeProductKey = `${resolvedProduct.mode}:${resolvedProduct.product_id ?? resolvedProduct.product_name}`;

  // Accordion states (Product Master, Dimensions, Fitment collapsible so checks stay fast)
  const [isMasterOpen, setIsMasterOpen] = useState(false);
  const [isDimensionsOpen, setIsDimensionsOpen] = useState(false);
  const [isFitmentOpen, setIsFitmentOpen] = useState(false);

  // Section 1: Run-Time Production Details
  const [batchLotNo, setBatchLotNo] = useState("");
  const [shift, setShift] = useState<string>(() => getDefaultShift());
  const [actualWeightRaw, setActualWeightRaw] = useState("");
  const [sampleQtyRaw, setSampleQtyRaw] = useState("");
  const [operatorName, setOperatorName] = useState(verifiedStaffName ?? "");
  const effectiveOperatorName = verifiedStaffName ?? operatorName;

  // Section 2: Visual Moulding Defects (12 rows)
  const [visualDefects, setVisualDefects] = useState<IpqcVisualDefectEntry[]>(
    () => buildInitialVisualDefects(ipqcConfig.ipqc_visual_defects),
  );

  // Section 3: Defect Summary
  const [inspectedOverrideRaw, setInspectedOverrideRaw] = useState<
    string | null
  >(null);
  const [rejectedPcsRaw, setRejectedPcsRaw] = useState("0");

  // Section 4: Critical Dimensions (keyed by activeProductKey so product switches reset cleanly)
  const [dimOverride, setDimOverride] = useState<{
    key: string;
    rows: EditableDimensionRow[];
  } | null>(null);
  const dimensions = useMemo(
    () =>
      dimOverride?.key === activeProductKey
        ? dimOverride.rows
        : buildInitialDimensions(resolvedProduct.ipqc_dimensions),
    [dimOverride, activeProductKey, resolvedProduct.ipqc_dimensions],
  );
  const setDimensions = (
    updater:
      | EditableDimensionRow[]
      | ((prev: EditableDimensionRow[]) => EditableDimensionRow[]),
  ) => {
    setDimOverride((prev) => {
      const currentRows =
        prev?.key === activeProductKey
          ? prev.rows
          : buildInitialDimensions(resolvedProduct.ipqc_dimensions);
      const nextRows =
        typeof updater === "function" ? updater(currentRows) : updater;
      return { key: activeProductKey, rows: nextRows };
    });
  };
  const customRowCounterRef = useRef(0);

  // Section 5: Assembly / Fitment / Gauge Checks (keyed by activeProductKey)
  const [fitmentOverride, setFitmentOverride] = useState<{
    key: string;
    rows: IpqcFitmentCheckRow[];
  } | null>(null);
  const fitmentChecks = useMemo(
    () =>
      fitmentOverride?.key === activeProductKey
        ? fitmentOverride.rows
        : buildInitialFitments(resolvedProduct.ipqc_fitments),
    [fitmentOverride, activeProductKey, resolvedProduct.ipqc_fitments],
  );
  const setFitmentChecks = (
    updater:
      | IpqcFitmentCheckRow[]
      | ((prev: IpqcFitmentCheckRow[]) => IpqcFitmentCheckRow[]),
  ) => {
    setFitmentOverride((prev) => {
      const currentRows =
        prev?.key === activeProductKey
          ? prev.rows
          : buildInitialFitments(resolvedProduct.ipqc_fitments);
      const nextRows =
        typeof updater === "function" ? updater(currentRows) : updater;
      return { key: activeProductKey, rows: nextRows };
    });
  };

  function persistProductSelection(selection: StoredProductSelection) {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          getActiveProductStorageKey(record.id),
          JSON.stringify(selection),
        );
      } catch {
        // Ignore storage quota / privacy mode errors.
      }
    }
    productSelectionListeners.forEach((listener) => listener());
  }

  function handleSelectLibraryProduct(productId: string | null) {
    setDimOverride(null);
    setFitmentOverride(null);
    persistProductSelection(
      productId
        ? { mode: "library", productId }
        : { mode: "qr_default", productId: null },
    );
    setIsProductDrawerOpen(false);
    setIsCustomModeTab(false);
    setProductSearch("");
  }

  function handleApplyCustomProduct() {
    const cleanName = customNameDraft.trim();
    if (!cleanName) {
      setCustomFormError("Please enter a Custom Product Name.");
      return;
    }
    const nextCustom: CustomProductInput = {
      name: cleanName,
      part_no: customPartNoDraft.trim() || undefined,
      material_grade: customMaterialDraft.trim() || undefined,
      std_weight_g: customWeightDraft.trim() || undefined,
      weight_tolerance: customTolDraft.trim() || undefined,
    };
    setDimOverride(null);
    setFitmentOverride(null);
    persistProductSelection({ mode: "custom", customInput: nextCustom });
    setCustomFormError(null);
    setIsProductDrawerOpen(false);
    setIsCustomModeTab(false);
  }

  const filteredProductLibrary = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return productLibrary;
    return productLibrary.filter((item) => {
      const haystack = [item.name, item.part_no ?? "", item.client_name ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [productLibrary, productSearch]);

  // Section 6: Master Sample vs Live Production Photo
  const [actualPhotoLocation, setActualPhotoLocation] = useState("");
  const [proofPhotoName, setProofPhotoName] = useState<string | null>(null);
  const [proofPhotoFile, setProofPhotoFile] = useState<File | null>(null);
  const [proofPhotoPreview, setProofPhotoPreview] = useState<string | null>(
    null,
  );
  const [isStampingPhoto, setIsStampingPhoto] = useState(false);
  const stampGenerationRef = useRef(0);

  // Section 7: Remarks & Corrective Action
  const [observationActionTaken, setObservationActionTaken] = useState("");
  const [reinspectionResult, setReinspectionResult] = useState("");
  const [heldQtyRaw, setHeldQtyRaw] = useState("0");

  // Section 8: Disposition & Signature
  const [disposition, setDisposition] = useState<IpqcDisposition | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [signaturePadKey, setSignaturePadKey] = useState(0);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] =
    useState<IpqcConfirmationState | null>(null);

  const parsedActualWeight = useMemo(() => {
    const trimmed = actualWeightRaw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [actualWeightRaw]);

  const weightEval = useMemo(
    () =>
      evaluateWeightTolerance(
        parsedActualWeight,
        specs.std_weight_g,
        specs.weight_tolerance,
      ),
    [parsedActualWeight, specs.std_weight_g, specs.weight_tolerance],
  );

  const effectiveInspectedRaw = inspectedOverrideRaw ?? sampleQtyRaw;
  const parsedInspected = useMemo(() => {
    const n = Number(effectiveInspectedRaw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }, [effectiveInspectedRaw]);

  const parsedRejected = useMemo(() => {
    const n = Number(rejectedPcsRaw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }, [rejectedPcsRaw]);

  const summary = useMemo(
    () => calculateIpqcSummary(parsedInspected, parsedRejected),
    [parsedInspected, parsedRejected],
  );

  const activeDefectBars = useMemo(() => {
    const items = visualDefects
      .filter((d) => d.status === "ng" && d.affected_pcs > 0)
      .sort((a, b) => b.affected_pcs - a.affected_pcs);
    const maxCount = items.reduce(
      (max, item) => Math.max(max, item.affected_pcs),
      0,
    );
    return { items, maxCount };
  }, [visualDefects]);

  const ngDefectCount = useMemo(
    () => visualDefects.filter((d) => d.status === "ng").length,
    [visualDefects],
  );

  const ngDimensionCount = useMemo(
    () => dimensions.filter((d) => d.status === "ng").length,
    [dimensions],
  );

  const ngFitmentCount = useMemo(
    () => fitmentChecks.filter((f) => f.status === "ng").length,
    [fitmentChecks],
  );

  function handleMarkAllVisualOk() {
    setVisualDefects((prev) =>
      prev.map((row) => ({
        ...row,
        status: "ok",
        affected_pcs: 0,
        observation: "",
      })),
    );
  }

  function handleVisualStatusChange(index: number, nextStatus: IpqcCheckStatus) {
    setVisualDefects((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (nextStatus === "ng") {
          return {
            ...row,
            status: "ng",
            affected_pcs: row.affected_pcs > 0 ? row.affected_pcs : 1,
          };
        }
        return {
          ...row,
          status: nextStatus,
          affected_pcs: 0,
        };
      }),
    );
  }

  function handleVisualAffectedDelta(index: number, delta: number) {
    setVisualDefects((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const nextVal = Math.max(0, row.affected_pcs + delta);
        return { ...row, affected_pcs: nextVal };
      }),
    );
  }

  function handleAddDimensionRow() {
    customRowCounterRef.current += 1;
    const nextIdx = customRowCounterRef.current;
    setDimensions((prev) => [
      ...prev,
      {
        id: `dim-custom-${nextIdx}`,
        drawing_ref: "",
        nominal_tol_mm: "",
        instrument_gauge_id: "",
        s1: "",
        s2: "",
        s3: "",
        status: "na",
        isCustom: true,
      },
    ]);
    setIsDimensionsOpen(true);
  }

  function handleRemoveDimensionRow(id: string) {
    setDimensions((prev) => prev.filter((row) => row.id !== id));
  }

  async function handleProofPhotoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const generation = ++stampGenerationRef.current;
    setIsStampingPhoto(true);
    setProofPhotoName(file.name);

    const { stampedFile } = await stampInspectionPhoto(file, {
      assetTitle: specs.product_name_part_no || record.title,
      staffName: effectiveOperatorName.trim() || undefined,
    });
    if (stampGenerationRef.current !== generation) return;

    setProofPhotoName(stampedFile.name);
    setProofPhotoFile(stampedFile);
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const trimmedBatchLot = batchLotNo.trim();
    if (!trimmedBatchLot) {
      setSubmitError(t.ipqcErrBatchRequired);
      return;
    }

    const trimmedOperator = effectiveOperatorName.trim();
    if (!trimmedOperator) {
      setSubmitError(t.errWorkerNameRequired);
      return;
    }

    if (!disposition) {
      setSubmitError(t.ipqcErrDispositionRequired);
      return;
    }

    const sampleQty = (() => {
      const n = Number(sampleQtyRaw);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    })();
    const heldQty = (() => {
      const n = Number(heldQtyRaw);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    })();

    const rawPayload: IpqcSubmissionPayload = {
      production: {
        shift,
        date_time: new Date().toISOString(),
        actual_weight_g: parsedActualWeight,
        sample_qty: sampleQty,
        operator_inspector: trimmedOperator,
        machine_mould_no: specs.machine_mould_no,
        cavity_nos: specs.cavity_nos,
      },
      visual_defects: visualDefects,
      summary: {
        inspected_pcs: summary.inspectedPcs,
        accepted_pcs: summary.acceptedPcs,
        rejected_pcs: summary.rejectedPcs,
        rejection_pct: summary.rejectionPct,
      },
      dimensions: dimensions.map((row) => ({
        drawing_ref: row.drawing_ref,
        nominal_tol_mm: row.nominal_tol_mm,
        instrument_gauge_id: row.instrument_gauge_id,
        s1: row.s1,
        s2: row.s2,
        s3: row.s3,
        status: row.status,
      })),
      fitment_checks: fitmentChecks,
      photo_meta: {
        master_sample_photo_url: specs.master_sample_photo_url,
        master_sample_ref: specs.master_sample_ref,
        actual_photo_location: actualPhotoLocation.trim(),
      },
      remarks: {
        observation_action_taken: observationActionTaken.trim(),
        reinspection_result: reinspectionResult.trim(),
        held_qty: heldQty,
      },
    };

    const sanitizedPayload = sanitizeIpqcPayload(rawPayload);
    const payloadWithSnapshot = {
      ...sanitizedPayload,
      product_snapshot: {
        mode: resolvedProduct.mode,
        product_id: resolvedProduct.product_id,
        product_name: resolvedProduct.product_name,
        ipqc_specs: specs,
      },
    };
    const mapped = mapDispositionToEquipmentStatus(disposition);
    const stepResultsPayload = {
      language: langLegacyKey,
      photo_proof_name: proofPhotoName,
      ...(signatureDataUrl ? { _signature_data_url: signatureDataUrl } : {}),
    } as unknown as Json;

    setIsSubmitting(true);
    const savedLocally = isLocalFallback || !supabaseConfigured;
    let submittedAt = new Date().toISOString();
    let reportNo = generateIpqcReportNo();
    let isDuplicatePhoto = false;
    let finalInspectorName = trimmedOperator;

    if (!savedLocally) {
      try {
        const form = new FormData();
        form.set(
          "inspection",
          JSON.stringify({
            qrCodeId: record.id,
            inspectorName: trimmedOperator,
            status: mapped.status,
            equipmentStatus: mapped.equipment_status,
            notes: sanitizedPayload.remarks.observation_action_taken || null,
            stepResults: stepResultsPayload,
            batch_lot_no: trimmedBatchLot,
            disposition,
            product_name: resolvedProduct.product_name,
            selected_product_id:
              resolvedProduct.mode === "library"
                ? resolvedProduct.product_id
                : null,
            ipqc_payload: payloadWithSnapshot,
            report_no: reportNo,
          }),
        );
        if (allowPhoto && proofPhotoFile) form.set("photo", proofPhotoFile);

        const submitRes = await fetch("/api/worker/submit-inspection", {
          method: "POST",
          body: form,
        });

        if (submitRes.status === 401) {
          const errBody = (await submitRes.json().catch(() => ({}))) as {
            error?: string;
            pinRequired?: boolean;
          };
          setIsSubmitting(false);
          if (errBody.pinRequired) {
            onPinRequired();
            window.location.reload();
          }
          setSubmitError(errBody.error || t.pinGateTitle);
          return;
        }

        if (!submitRes.ok) {
          setIsSubmitting(false);
          const failure = await submitRes.json().catch(() => null);
          const reference =
            typeof failure?.reference === "string"
              ? " Reference: " + failure.reference
              : "";
          const message =
            submitRes.status === 413
              ? "Photo too large. Choose a smaller image and retry."
              : submitRes.status === 422
                ? "Guest QRs cannot store photos. Submit without a photo or ask for a workspace QR."
                : submitRes.status === 409
                  ? "Workspace deletion is in progress. Submissions are disabled."
                  : "IPQC report not confirmed. Check with your supervisor before retrying.";
          setSubmitError(message + reference);
          return;
        } else {
          const okBody = (await submitRes.json()) as {
            inspectorName?: string;
            isDuplicatePhoto?: boolean;
            submittedAt?: string;
            report_no?: string;
          };
          if (okBody.inspectorName) finalInspectorName = okBody.inspectorName;
          if (okBody.isDuplicatePhoto) isDuplicatePhoto = true;
          if (okBody.submittedAt) submittedAt = okBody.submittedAt;
          if (okBody.report_no) reportNo = okBody.report_no;
        }
      } catch {
        setIsSubmitting(false);
        setSubmitError(
          "Network error. Check with your supervisor before retrying.",
        );
        return;
      }
    }

    if (savedLocally) {
      saveLocalInspectionLog({
        qr_code_id: record.id,
        inspector_name: finalInspectorName,
        status: mapped.status,
        equipment_status: mapped.equipment_status,
        notes: sanitizedPayload.remarks.observation_action_taken || null,
        step_results: stepResultsPayload,
        report_no: reportNo,
        batch_lot_no: trimmedBatchLot,
        disposition,
        product_name: resolvedProduct.product_name,
        ipqc_payload: payloadWithSnapshot as unknown as Json,
        created_at: submittedAt,
      });
      if (!isDemoFallback) {
        saveLocalQrRecord({
          ...record,
          current_status: mapped.equipment_status,
          last_inspected_at: submittedAt,
        });
      }
    }

    onSubmittedSuccess(mapped.equipment_status, submittedAt);
    setIsSubmitting(false);
    setConfirmation({
      reportNo,
      batchLotNo: trimmedBatchLot,
      disposition,
      rejectionPct: sanitizedPayload.summary.rejection_pct,
      acceptedPcs: sanitizedPayload.summary.accepted_pcs,
      inspectedPcs: sanitizedPayload.summary.inspected_pcs,
      heldQty: sanitizedPayload.remarks.held_qty,
      inspectorName: finalInspectorName,
      submittedAt,
      savedLocally,
      photoName: proofPhotoName,
      isDuplicatePhoto,
      signatureDataUrl,
    });
    trackEvent("scan_submitted", {
      status: mapped.status,
      equipmentStatus: mapped.equipment_status,
      savedLocally,
      qrType: "ipqc",
    });
  }

  function handleResetForm() {
    setConfirmation(null);
    setBatchLotNo("");
    setShift(getDefaultShift());
    setActualWeightRaw("");
    setSampleQtyRaw("");
    setVisualDefects(buildInitialVisualDefects(ipqcConfig.ipqc_visual_defects));
    setInspectedOverrideRaw(null);
    setRejectedPcsRaw("0");
    setDimensions(buildInitialDimensions(resolvedProduct.ipqc_dimensions));
    setFitmentChecks(buildInitialFitments(resolvedProduct.ipqc_fitments));
    setActualPhotoLocation("");
    setProofPhotoName(null);
    setProofPhotoFile(null);
    setProofPhotoPreview(null);
    setObservationActionTaken("");
    setReinspectionResult("");
    setHeldQtyRaw("0");
    setDisposition(null);
    setSignatureDataUrl(null);
    setSignaturePadKey((prev) => prev + 1);
    setSubmitError(null);
  }

  if (confirmation) {
    const dispMeta = getDispositionMeta(confirmation.disposition);
    const showWhatsappEscalation =
      confirmation.disposition === "hold" ||
      confirmation.disposition === "rejected";

    return (
      <section className="rounded-xl border-2 border-action-green bg-surface p-5 text-center">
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

        <div className="mt-4 space-y-2.5 rounded-lg border border-border bg-canvas p-4 text-left text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{t.ipqcReportNoLabel}</span>
            <span className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-xs font-bold text-ink">
              {confirmation.reportNo}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{t.ipqcBatchLotNo}</span>
            <span className="font-mono text-xs font-semibold text-ink">
              {confirmation.batchLotNo}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{t.statusLabel}</span>
            <span
              className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-bold ${dispMeta.badgeClass}`}
            >
              {dispMeta.label}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{t.ipqcRejectionPct}</span>
            <span className="font-mono text-xs font-bold text-ink">
              {confirmation.rejectionPct}% ({confirmation.acceptedPcs}/
              {confirmation.inspectedPcs} {t.ipqcAcceptedPcs})
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">{t.timestampLabel}</span>
            <span className="font-mono text-xs text-ink">
              {new Date(confirmation.submittedAt).toLocaleString()}
            </span>
          </div>
          {confirmation.photoName ? (
            <div className="flex items-center justify-between gap-2">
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
              <span className="text-ink-muted">{t.ipqcCheckedBySig}</span>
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

        {showWhatsappEscalation &&
        (confirmation.disposition === "hold" ||
          confirmation.disposition === "rejected") ? (
          <div
            className={`mt-4 rounded-xl border p-4 text-left ${
              confirmation.disposition === "rejected"
                ? "border-alert-red/40 bg-alert-red/5"
                : "border-amber-500/40 bg-amber-500/10"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  confirmation.disposition === "rejected"
                    ? "text-alert-red"
                    : "text-amber-700"
                }`}
              />
              <div>
                <p className="text-sm font-bold text-ink">
                  {confirmation.disposition === "rejected"
                    ? t.faultReportedTitle
                    : t.maintenanceNeededTitle}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {managerWhatsapp
                    ? `Pre-filled IPQC alert ready for ${managerWhatsapp}.`
                    : "Opens WhatsApp with a pre-filled IPQC report so you can pick your supervisor or QA group."}
                </p>
              </div>
            </div>
            <a
              href={buildIpqcWhatsAppAlertUrl({
                managerWhatsapp,
                disposition: confirmation.disposition,
                productTitle: specs.product_name_part_no || record.title,
                reportNo: confirmation.reportNo,
                batchLotNo: confirmation.batchLotNo,
                rejectionPct: confirmation.rejectionPct,
                heldQty: confirmation.heldQty,
                workerName: confirmation.inspectorName,
                timestampIso: confirmation.submittedAt,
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
          onClick={handleResetForm}
          className="mt-5 min-h-12 w-full rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted"
        >
          {t.submitAnotherLog}
        </button>
      </section>
    );
  }

  return (
    <>
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Sticky Active Product Bar + 1-Tap Switcher */}
      <section className="sticky top-[52px] z-10 rounded-xl border border-utility-blue/30 bg-surface/95 p-3 shadow-sm backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-utility-blue">
                <Package className="h-3.5 w-3.5 shrink-0" />
                {t.ipqcActiveProduct}
              </span>
              {resolvedProduct.mode === "custom" ? (
                <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                  {t.ipqcCustomProduct}
                </span>
              ) : resolvedProduct.mode === "library" ? (
                <span className="rounded border border-action-green/30 bg-action-green/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-action-green">
                  Library
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-sm font-bold text-ink">
              {specs.product_name_part_no || resolvedProduct.product_name || record.title}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsCustomModeTab(false);
              setCustomFormError(null);
              setIsProductDrawerOpen(true);
            }}
            className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-lg border border-utility-blue/40 bg-utility-blue/10 px-3 text-xs font-bold text-utility-blue transition-colors hover:bg-utility-blue hover:text-white"
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0" />
            <span>{t.ipqcSwitchProduct}</span>
          </button>
        </div>
      </section>

      {/* Fixed Product Master Header (Collapsible) */}
      <section className="rounded-xl border border-border bg-surface">
        <button
          type="button"
          onClick={() => setIsMasterOpen((prev) => !prev)}
          aria-expanded={isMasterOpen}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-utility-blue">
                <ClipboardList className="h-4 w-4 shrink-0" />
                {t.ipqcProductMaster}
              </span>
              {scheduleStatus.schedule !== "none" ? (
                <span className="rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
                  {scheduleStatus.scheduleLabel}
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-xs text-ink-muted">
              {specs.product_name_part_no || record.title} •{" "}
              {specs.machine_mould_no || "Mould"} • {specs.std_weight_g || "—"}{" "}
              g ({specs.weight_tolerance || "—"})
            </p>
          </div>
          {isMasterOpen ? (
            <ChevronUp className="h-5 w-5 shrink-0 text-ink-muted" />
          ) : (
            <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted" />
          )}
        </button>

        {isMasterOpen ? (
          <div className="grid grid-cols-2 gap-2.5 border-t border-border bg-canvas/60 p-4 text-xs">
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Company
              </span>
              <span className="mt-0.5 block break-words font-medium text-ink">
                {specs.company_name || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Product / Part No.
              </span>
              <span className="mt-0.5 block break-words font-medium text-ink">
                {specs.product_name_part_no || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Material / Grade
              </span>
              <span className="mt-0.5 block break-words font-medium text-ink">
                {specs.material_grade || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Colour / Masterbatch
              </span>
              <span className="mt-0.5 block break-words font-medium text-ink">
                {specs.colour_masterbatch || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Machine / Tonnage
              </span>
              <span className="mt-0.5 block break-words font-medium text-ink">
                {specs.machine_type_tonnage || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Mould No.
              </span>
              <span className="mt-0.5 block break-words font-mono font-medium text-ink">
                {specs.machine_mould_no || "—"}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Std. Weight &amp; Tol
              </span>
              <span className="mt-0.5 block font-mono font-medium text-ink">
                {specs.std_weight_g ? `${specs.std_weight_g} g` : "—"}{" "}
                {specs.weight_tolerance ? `(${specs.weight_tolerance})` : ""}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Cavity Nos.
              </span>
              <span className="mt-0.5 block font-mono font-medium text-ink">
                {specs.cavity_nos || "—"}
              </span>
            </div>
            <div className="col-span-2 min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Drawing / Rev
              </span>
              <span className="mt-0.5 block font-mono font-medium text-ink">
                {specs.drawing_revision || "—"}
              </span>
            </div>
          </div>
        ) : null}
      </section>

      {/* Section 1: Run-Time Production Details */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">
            1. {t.ipqcProductionDetails}
          </h2>
          {verifiedStaffName ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-action-green/30 bg-action-green/10 px-2.5 py-1 text-xs font-semibold text-action-green">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t.verifiedStaffBadge}: {verifiedStaffName}
            </span>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="ipqc-batch-lot"
            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            {t.ipqcBatchLotNo} *
          </label>
          <input
            id="ipqc-batch-lot"
            type="text"
            required
            value={batchLotNo}
            onChange={(e) => setBatchLotNo(e.target.value)}
            placeholder="e.g. LOT-20261219-A1"
            className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t.ipqcShift}
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {SHIFT_OPTIONS.map((option) => {
              const active = shift === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setShift(option)}
                  className={`min-h-12 rounded-lg border px-2 text-xs font-bold transition-colors ${
                    active
                      ? "border-ink bg-ink text-white"
                      : "border-border bg-canvas text-ink hover:bg-canvas-muted"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="ipqc-actual-weight"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              {t.ipqcActualWeight}
            </label>
            <input
              id="ipqc-actual-weight"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={actualWeightRaw}
              onChange={(e) => setActualWeightRaw(e.target.value)}
              placeholder={specs.std_weight_g || "42.5"}
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="ipqc-sample-qty"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              {t.ipqcSampleQty}
            </label>
            <input
              id="ipqc-sample-qty"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={sampleQtyRaw}
              onChange={(e) => setSampleQtyRaw(e.target.value)}
              placeholder="e.g. 20"
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
          </div>
        </div>

        {specs.std_weight_g ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs">
            <span className="text-ink-muted">
              Std: <strong className="font-mono text-ink">{specs.std_weight_g} g</strong>{" "}
              {specs.weight_tolerance ? `(${specs.weight_tolerance})` : ""}
            </span>
            {weightEval.status === "ok" ? (
              <span className="inline-flex items-center gap-1 rounded border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[11px] font-bold text-action-green">
                <CheckCircle2 className="h-3.5 w-3.5" />
                OK ({weightEval.minG}–{weightEval.maxG} g)
              </span>
            ) : weightEval.status === "out_of_tol" ? (
              <span className="inline-flex items-center gap-1 rounded border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-bold text-alert-red">
                <AlertTriangle className="h-3.5 w-3.5" />
                Out of Tol (
                {weightEval.deltaG !== undefined && weightEval.deltaG >= 0
                  ? `+${weightEval.deltaG}`
                  : weightEval.deltaG}{" "}
                g)
              </span>
            ) : null}
          </div>
        ) : null}

        <div>
          <label
            htmlFor="ipqc-operator-name"
            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            {t.ipqcOperatorName} *
          </label>
          <input
            id="ipqc-operator-name"
            type="text"
            required
            readOnly={Boolean(verifiedStaffName)}
            value={effectiveOperatorName}
            onChange={(e) => {
              if (!verifiedStaffName) setOperatorName(e.target.value);
            }}
            placeholder={t.workerNamePlaceholder}
            className={`mt-1.5 min-h-12 w-full rounded-lg border border-border px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none ${
              verifiedStaffName ? "bg-canvas-muted font-semibold" : "bg-canvas"
            }`}
          />
        </div>
      </section>

      {/* Section 2: Visual Moulding Defects (12 Rows) */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">
              2. {t.ipqcVisualDefects} ({visualDefects.length})
            </h2>
            <p className="text-xs text-ink-muted">
              {ngDefectCount > 0
                ? `${ngDefectCount} defect type(s) flagged NG`
                : "Tap NG on any defect to log affected pcs"}
            </p>
          </div>
          <button
            type="button"
            onClick={handleMarkAllVisualOk}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-lg border border-action-green/40 bg-action-green/10 px-3 text-xs font-bold text-action-green transition-colors hover:bg-action-green hover:text-white"
          >
            <Check className="h-4 w-4 shrink-0" />
            {t.ipqcMarkAllOk}
          </button>
        </div>

        <div className="space-y-2.5">
          {visualDefects.map((defect, idx) => (
            <div
              key={`${defect.name}-${idx}`}
              className={`rounded-xl border p-3 transition-colors ${
                defect.status === "ng"
                  ? "border-alert-red/50 bg-alert-red/5"
                  : "border-border bg-canvas/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">
                  {idx + 1}. {defect.name}
                </span>
                {defect.status === "ng" && defect.affected_pcs > 0 ? (
                  <span className="rounded bg-alert-red/15 px-2 py-0.5 font-mono text-xs font-bold text-alert-red">
                    {defect.affected_pcs} pcs
                  </span>
                ) : null}
              </div>

              <div className="mt-2.5">
                <CheckStatusToggle
                  value={defect.status}
                  onChange={(next) => handleVisualStatusChange(idx, next)}
                />
              </div>

              {defect.status === "ng" ? (
                <div className="mt-3 space-y-2.5 border-t border-alert-red/20 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {t.ipqcAffectedPcs}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Decrease ${defect.name} affected pcs`}
                        onClick={() => handleVisualAffectedDelta(idx, -1)}
                        className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border bg-surface text-ink hover:bg-canvas-muted"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        aria-label={`${defect.name} affected pcs`}
                        value={defect.affected_pcs}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          const safeVal =
                            Number.isFinite(parsed) && parsed >= 0
                              ? Math.floor(parsed)
                              : 0;
                          setVisualDefects((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, affected_pcs: safeVal }
                                : row,
                            ),
                          );
                        }}
                        className="min-h-12 w-20 rounded-lg border border-border bg-surface px-2 text-center font-mono text-sm font-bold text-ink focus:border-ink focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`Increase ${defect.name} affected pcs`}
                        onClick={() => handleVisualAffectedDelta(idx, 1)}
                        className="flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-border bg-surface text-ink hover:bg-canvas-muted"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={defect.observation}
                    onChange={(e) =>
                      setVisualDefects((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx
                            ? { ...row, observation: e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder="Observation / Cavity / Location..."
                    className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Live Defect Summary & Bar Chart */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-utility-blue" />
          <h2 className="text-sm font-bold text-ink">
            3. {t.ipqcDefectSummary}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="ipqc-inspected-pcs"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              {t.ipqcInspectedPcs}
            </label>
            <input
              id="ipqc-inspected-pcs"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={effectiveInspectedRaw}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  setInspectedOverrideRaw("");
                  return;
                }
                const n = Number(raw);
                setInspectedOverrideRaw(
                  Number.isFinite(n) && n < 0 ? "0" : raw,
                );
              }}
              placeholder="0"
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm font-semibold text-ink focus:border-ink focus:outline-none"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="ipqc-rejected-pcs"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              {t.ipqcRejectedPcs}
            </label>
            <input
              id="ipqc-rejected-pcs"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={rejectedPcsRaw}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  setRejectedPcsRaw("");
                  return;
                }
                const n = Number(raw);
                setRejectedPcsRaw(Number.isFinite(n) && n < 0 ? "0" : raw);
              }}
              placeholder="0"
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm font-semibold text-ink focus:border-ink focus:outline-none"
            />
          </div>
        </div>

        <p className="text-xs text-ink-muted">
          Note: <span className="font-medium text-ink">Count each rejected piece once</span>{" "}
          (even if it has multiple visual defects).
        </p>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-canvas p-3">
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {t.ipqcAcceptedPcs}
            </span>
            <span className="mt-0.5 block font-mono text-xl font-bold text-action-green">
              {summary.acceptedPcs}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {t.ipqcRejectionPct}
            </span>
            <span
              className={`mt-0.5 block font-mono text-xl font-bold ${
                summary.rejectionPct > 0 ? "text-alert-red" : "text-ink"
              }`}
            >
              {summary.rejectionPct}%
            </span>
          </div>
        </div>

        {/* Inline Horizontal Bar Chart: Affected Pcs by Defect Type */}
        <div className="rounded-xl border border-border bg-canvas/70 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Defect Breakdown (Affected pcs)</span>
            <span className="font-mono">
              {activeDefectBars.items.length} active
            </span>
          </div>
          {activeDefectBars.items.length === 0 ? (
            <p className="py-2 text-xs text-ink-muted">
              No NG defects logged yet.
            </p>
          ) : (
            <div className="space-y-2">
              {activeDefectBars.items.map((item) => {
                const widthPct =
                  activeDefectBars.maxCount > 0
                    ? Math.max(
                        8,
                        Math.round(
                          (item.affected_pcs / activeDefectBars.maxCount) * 100,
                        ),
                      )
                    : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-ink">
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono font-bold text-alert-red">
                        {item.affected_pcs}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-canvas-muted">
                      <div
                        className="h-full rounded-full bg-alert-red transition-all duration-200"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Section 4: Critical Dimensional Inspection (Collapsible) */}
      <section className="rounded-xl border border-border bg-surface">
        <button
          type="button"
          onClick={() => setIsDimensionsOpen((prev) => !prev)}
          aria-expanded={isDimensionsOpen}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Ruler className="h-4 w-4 shrink-0 text-utility-blue" />
            <span className="text-sm font-bold text-ink">
              4. {t.ipqcDimensions} ({dimensions.length})
            </span>
            {ngDimensionCount > 0 ? (
              <span className="rounded bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-bold text-alert-red">
                {ngDimensionCount} NG
              </span>
            ) : null}
          </div>
          {isDimensionsOpen ? (
            <ChevronUp className="h-5 w-5 shrink-0 text-ink-muted" />
          ) : (
            <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted" />
          )}
        </button>

        {isDimensionsOpen ? (
          <div className="space-y-3 border-t border-border p-4">
            {dimensions.map((row, idx) => (
              <div
                key={row.id}
                className="space-y-3 rounded-xl border border-border bg-canvas/60 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  {row.isCustom ? (
                    <div className="flex-1 space-y-2">
                      <input
                        type="text"
                        value={row.drawing_ref}
                        onChange={(e) =>
                          setDimensions((prev) =>
                            prev.map((item) =>
                              item.id === row.id
                                ? { ...item, drawing_ref: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="Drawing Ref / Cavity (e.g. Cav 2 OD)"
                        className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink focus:border-ink focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={row.nominal_tol_mm}
                          onChange={(e) =>
                            setDimensions((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? { ...item, nominal_tol_mm: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Nominal ± Tol"
                          className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                        />
                        <input
                          type="text"
                          value={row.instrument_gauge_id}
                          onChange={(e) =>
                            setDimensions((prev) =>
                              prev.map((item) =>
                                item.id === row.id
                                  ? {
                                      ...item,
                                      instrument_gauge_id: e.target.value,
                                    }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Gauge ID"
                          className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-xs text-ink focus:border-ink focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {idx + 1}. {row.drawing_ref || `Dim ${idx + 1}`}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        {row.nominal_tol_mm || "—"} •{" "}
                        {row.instrument_gauge_id || "Gauge"}
                      </p>
                    </div>
                  )}

                  {row.isCustom ? (
                    <button
                      type="button"
                      aria-label="Remove dimension row"
                      onClick={() => handleRemoveDimensionRow(row.id)}
                      className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted hover:text-alert-red"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(["s1", "s2", "s3"] as const).map((sampleKey, sIdx) => (
                    <div key={sampleKey} className="min-w-0">
                      <label className="block text-[11px] font-semibold uppercase text-ink-muted">
                        S{sIdx + 1}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        value={row[sampleKey]}
                        onChange={(e) =>
                          setDimensions((prev) =>
                            prev.map((item) =>
                              item.id === row.id
                                ? { ...item, [sampleKey]: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="0.00"
                        className="mt-1 min-h-12 w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-sm text-ink focus:border-ink focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                <CheckStatusToggle
                  value={row.status}
                  onChange={(next) =>
                    setDimensions((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, status: next } : item,
                      ),
                    )
                  }
                />
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddDimensionRow}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-canvas px-4 text-xs font-bold text-ink transition-colors hover:bg-canvas-muted"
            >
              <Plus className="h-4 w-4" />
              Add Cavity / Sample Row
            </button>
          </div>
        ) : null}
      </section>

      {/* Section 5: Assembly / Fitment / Gauge Check (Collapsible) */}
      <section className="rounded-xl border border-border bg-surface">
        <button
          type="button"
          onClick={() => setIsFitmentOpen((prev) => !prev)}
          aria-expanded={isFitmentOpen}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Wrench className="h-4 w-4 shrink-0 text-utility-blue" />
            <span className="text-sm font-bold text-ink">
              5. {t.ipqcFitmentChecks} ({fitmentChecks.length})
            </span>
            {ngFitmentCount > 0 ? (
              <span className="rounded bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-bold text-alert-red">
                {ngFitmentCount} NG
              </span>
            ) : null}
          </div>
          {isFitmentOpen ? (
            <ChevronUp className="h-5 w-5 shrink-0 text-ink-muted" />
          ) : (
            <ChevronDown className="h-5 w-5 shrink-0 text-ink-muted" />
          )}
        </button>

        {isFitmentOpen ? (
          <div className="space-y-3 border-t border-border p-4">
            {fitmentChecks.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No fitment fixtures configured in Product Master.
              </p>
            ) : (
              fitmentChecks.map((fitment, idx) => (
                <div
                  key={`${fitment.check_fixture_id}-${idx}`}
                  className="space-y-2.5 rounded-xl border border-border bg-canvas/60 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      {fitment.check_fixture_id || `Fixture ${idx + 1}`}
                    </p>
                    {fitment.acceptance_criteria ? (
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {fitment.acceptance_criteria}
                      </p>
                    ) : null}
                  </div>

                  <CheckStatusToggle
                    value={fitment.status}
                    onChange={(next) =>
                      setFitmentChecks((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, status: next } : row,
                        ),
                      )
                    }
                  />

                  <input
                    type="text"
                    value={fitment.observation}
                    onChange={(e) =>
                      setFitmentChecks((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx
                            ? { ...row, observation: e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder={t.enterObservation}
                    className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                  />
                </div>
              ))
            )}
          </div>
        ) : null}
      </section>

      {/* Section 6: Master Sample vs. Live Production Photo */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">
            6. {t.ipqcPhotoCompare}
          </h2>
          <span className="inline-flex items-center gap-1 rounded border border-utility-blue/30 bg-utility-blue/10 px-2 py-0.5 text-[11px] font-medium text-utility-blue">
            <ShieldCheck className="h-3 w-3" />
            GPS + SHA-256
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {/* Approved Master Sample */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-canvas">
            <div className="flex items-center justify-between border-b border-border bg-canvas-muted px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              <span>Master</span>
              {specs.master_sample_ref ? (
                <span className="truncate font-mono text-ink">
                  {specs.master_sample_ref}
                </span>
              ) : null}
            </div>
            <div className="flex aspect-square items-center justify-center bg-white p-1.5">
              {specs.master_sample_photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={specs.master_sample_photo_url}
                  alt={`Master sample ${specs.master_sample_ref || ""}`}
                  className="h-full w-full rounded object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 px-2 text-center text-[11px] text-ink-muted">
                  <ImageIcon className="h-6 w-6 opacity-50" />
                  <span>No master photo uploaded</span>
                </div>
              )}
            </div>
          </div>

          {/* Live Production Photo */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-canvas">
            <div className="flex items-center justify-between border-b border-border bg-canvas-muted px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              <span>Live Shot</span>
              {proofPhotoName ? (
                <span className="font-mono text-action-green">Stamped</span>
              ) : null}
            </div>
            <div className="flex aspect-square items-center justify-center bg-white p-1.5">
              {proofPhotoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={proofPhotoPreview}
                  alt="Live production inspection shot"
                  className="h-full w-full rounded object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 px-2 text-center text-[11px] text-ink-muted">
                  <Camera className="h-6 w-6 text-utility-blue opacity-70" />
                  <span>Tap below to capture</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-muted">
          This inspection records your name, responses and any signature you provide.{" "}
          {allowPhoto
            ? "Optional photo proof may include your location if you allow GPS."
            : "Photo capture is unavailable for guest QRs."}{" "}
          <Link
            href="/privacy"
            className="font-medium text-ink underline hover:text-utility-blue"
          >
            Privacy Policy
          </Link>
        </div>

        {allowPhoto ? (
        <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted">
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
        ) : (
          <p className="text-xs text-ink-muted">
            Photo capture requires a workspace QR. Ask your supervisor for one if photo proof is required.
          </p>
        )}

        <div>
          <label
            htmlFor="ipqc-photo-location"
            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            Cavity / Sample / Location
          </label>
          <input
            id="ipqc-photo-location"
            type="text"
            value={actualPhotoLocation}
            onChange={(e) => setActualPhotoLocation(e.target.value)}
            placeholder="e.g. Cavity #2 — Gate area"
            className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>
      </section>

      {/* Section 7: Remarks & Corrective Action */}
      <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-bold text-ink">
          7. {t.ipqcRemarksSection}
        </h2>

        <div>
          <label
            htmlFor="ipqc-observation-action"
            className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
          >
            Observation / Action Taken
          </label>
          <textarea
            id="ipqc-observation-action"
            rows={2}
            value={observationActionTaken}
            onChange={(e) => setObservationActionTaken(e.target.value)}
            placeholder="e.g. Adjusted nozzle temp +5°C, purged 3 shots..."
            className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label
              htmlFor="ipqc-reinspection"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Reinspection Result
            </label>
            <input
              id="ipqc-reinspection"
              type="text"
              value={reinspectionResult}
              onChange={(e) => setReinspectionResult(e.target.value)}
              placeholder="e.g. OK after reset"
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="ipqc-held-qty"
              className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Held Quantity (pcs)
            </label>
            <input
              id="ipqc-held-qty"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={heldQtyRaw}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  setHeldQtyRaw("");
                  return;
                }
                const n = Number(raw);
                setHeldQtyRaw(Number.isFinite(n) && n < 0 ? "0" : raw);
              }}
              placeholder="0"
              className="mt-1.5 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm font-semibold text-ink focus:border-ink focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Section 8: Disposition & Checked-By Signature */}
      <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-bold text-ink">
          8. {t.ipqcDispositionTitle}
        </h2>

        <div
          role="radiogroup"
          aria-label="IPQC Lot Disposition"
          className="space-y-2.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={disposition === "accepted"}
            onClick={() => setDisposition("accepted")}
            className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border px-4 text-sm font-bold transition-colors ${
              disposition === "accepted"
                ? "border-action-green bg-action-green text-white"
                : "border-border bg-canvas text-ink hover:bg-canvas-muted"
            }`}
          >
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{t.ipqcAcceptedBtn}</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              role="radio"
              aria-checked={disposition === "hold"}
              onClick={() => setDisposition("hold")}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors ${
                disposition === "hold"
                  ? "border-amber-500 bg-amber-500 text-white"
                  : "border-border bg-canvas text-ink hover:bg-canvas-muted"
              }`}
            >
              <PauseCircle className="h-5 w-5 shrink-0" />
              <span>{t.ipqcHoldBtn}</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={disposition === "rejected"}
              onClick={() => setDisposition("rejected")}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold transition-colors ${
                disposition === "rejected"
                  ? "border-alert-red bg-alert-red text-white"
                  : "border-border bg-canvas text-ink hover:bg-canvas-muted"
              }`}
            >
              <XCircle className="h-5 w-5 shrink-0" />
              <span>{t.ipqcRejectedBtn}</span>
            </button>
          </div>
        </div>

        <SignaturePad
          key={signaturePadKey}
          onChange={setSignatureDataUrl}
          disabled={isSubmitting}
          labels={{
            title: t.ipqcCheckedBySig,
            signed: t.signedBadge,
            clear: t.clear,
            hint: t.signHereHint,
          }}
        />

        <div className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-muted">
          Submitting this IPQC report records your name, device GPS
          coordinates, camera photo proof, and digital signature for quality
          audit logs.{" "}
          <Link
            href="/privacy"
            className="font-medium text-ink underline hover:text-utility-blue"
          >
            Privacy Policy
          </Link>
        </div>

        {submitError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 p-3 text-sm text-alert-red"
          >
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
              {t.ipqcSubmitReport}
            </>
          )}
        </button>
      </section>
    </form>

    {isProductDrawerOpen ? (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.ipqcSwitchProduct}
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsProductDrawerOpen(false);
        }}
      >
        <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-ink">
                {t.ipqcSwitchProduct}
              </h2>
              <p className="truncate text-xs text-ink-muted">
                {record.title}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close product switcher"
              onClick={() => setIsProductDrawerOpen(false)}
              className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-ink hover:bg-canvas-muted"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 border-b border-border bg-canvas/60 p-3">
            <button
              type="button"
              onClick={() => {
                setIsCustomModeTab(false);
                setCustomFormError(null);
              }}
              className={`min-h-12 rounded-lg border px-3 text-xs font-bold transition-colors ${
                !isCustomModeTab
                  ? "border-ink bg-ink text-white"
                  : "border-border bg-surface text-ink hover:bg-canvas-muted"
              }`}
            >
              Saved Library ({productLibrary.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCustomModeTab(true);
                setCustomFormError(null);
              }}
              className={`min-h-12 rounded-lg border px-3 text-xs font-bold transition-colors ${
                isCustomModeTab
                  ? "border-ink bg-ink text-white"
                  : "border-border bg-surface text-ink hover:bg-canvas-muted"
              }`}
            >
              + Type Custom Product
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {!isCustomModeTab ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search product name, part no., client..."
                    className="min-h-12 w-full rounded-lg border border-border bg-canvas pr-3 pl-9 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                  />
                </div>

                {resolvedProduct.mode !== "qr_default" ? (
                  <button
                    type="button"
                    onClick={() => handleSelectLibraryProduct(null)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-canvas px-3.5 py-2.5 text-left text-xs font-semibold text-ink-muted hover:bg-canvas-muted hover:text-ink"
                  >
                    <span className="truncate">
                      Revert to QR Default ({ipqcConfig.ipqc_specs.product_name_part_no || record.title})
                    </span>
                  </button>
                ) : null}

                {filteredProductLibrary.length === 0 ? (
                  <div className="rounded-xl border border-border bg-canvas p-4 text-center text-xs text-ink-muted">
                    {productLibrary.length === 0
                      ? "No saved products in Workspace Product Library yet. Use '+ Type Custom Product' to inspect any ad-hoc part."
                      : "No matching products found."}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredProductLibrary.map((item) => {
                      const isActive =
                        resolvedProduct.mode === "library" &&
                        resolvedProduct.product_id === item.id;
                      const itemSpecs =
                        item.specs_json &&
                        typeof item.specs_json === "object" &&
                        !Array.isArray(item.specs_json)
                          ? (item.specs_json as Record<string, unknown>)
                          : {};
                      const stdWeight =
                        typeof itemSpecs.std_weight_g === "string"
                          ? itemSpecs.std_weight_g
                          : "";
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectLibraryProduct(item.id)}
                          className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                            isActive
                              ? "border-action-green bg-action-green/10"
                              : "border-border bg-canvas hover:bg-canvas-muted"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-ink">
                              {item.name}
                              {item.part_no ? ` — ${item.part_no}` : ""}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-ink-muted">
                              {[
                                item.client_name,
                                stdWeight ? `${stdWeight} g` : null,
                                item.master_sample_ref,
                              ]
                                .filter(Boolean)
                                .join(" • ") || "Saved workspace product"}
                            </p>
                          </div>
                          {isActive ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-action-green" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900">
                  Custom mode clears any prior product&apos;s Master Sample photo and fixed dimensions so reports never pair the wrong photo with a custom part.
                </div>

                <div>
                  <label
                    htmlFor="ipqc-custom-name"
                    className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Product Name *
                  </label>
                  <input
                    id="ipqc-custom-name"
                    type="text"
                    value={customNameDraft}
                    onChange={(e) => setCustomNameDraft(e.target.value)}
                    placeholder="e.g. 500ml HDPE Bottle"
                    className="mt-1 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label
                      htmlFor="ipqc-custom-part"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      Part No.
                    </label>
                    <input
                      id="ipqc-custom-part"
                      type="text"
                      value={customPartNoDraft}
                      onChange={(e) => setCustomPartNoDraft(e.target.value)}
                      placeholder="e.g. BTL-500"
                      className="mt-1 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="ipqc-custom-material"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      Material
                    </label>
                    <input
                      id="ipqc-custom-material"
                      type="text"
                      value={customMaterialDraft}
                      onChange={(e) => setCustomMaterialDraft(e.target.value)}
                      placeholder="e.g. HDPE"
                      className="mt-1 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label
                      htmlFor="ipqc-custom-weight"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      Std. Weight (g)
                    </label>
                    <input
                      id="ipqc-custom-weight"
                      type="text"
                      inputMode="decimal"
                      value={customWeightDraft}
                      onChange={(e) => setCustomWeightDraft(e.target.value)}
                      placeholder="e.g. 28.0"
                      className="mt-1 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <label
                      htmlFor="ipqc-custom-tol"
                      className="block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      Weight Tol.
                    </label>
                    <input
                      id="ipqc-custom-tol"
                      type="text"
                      value={customTolDraft}
                      onChange={(e) => setCustomTolDraft(e.target.value)}
                      placeholder="e.g. ± 0.5 g"
                      className="mt-1 min-h-12 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>

                {customFormError ? (
                  <p className="text-xs font-semibold text-alert-red">
                    {customFormError}
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={handleApplyCustomProduct}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-utility-blue px-4 text-sm font-bold text-white transition-opacity hover:opacity-95"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  Use Custom Product
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    ) : null}
    </>
  );
}
