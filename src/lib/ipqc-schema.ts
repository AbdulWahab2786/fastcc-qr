import type { IndustryTemplateStep } from "@/lib/industry-templates";
import type { VideoSopChecklistItem } from "@/types/ai";
import type {
  EquipmentStatus,
  InspectionStatus,
  IpqcDisposition,
  Json,
} from "@/types/database";

export interface IpqcProductSpecs {
  company_name: string;
  product_name_part_no: string;
  material_grade: string;
  colour_masterbatch: string;
  machine_type_tonnage: string;
  machine_mould_no: string;
  std_weight_g: string;
  weight_tolerance: string;
  cavity_nos: string;
  drawing_revision: string;
  inspection_frequency: string;
  master_sample_photo_url: string;
  master_sample_ref: string;
}

export const DEFAULT_VISUAL_DEFECTS = [
  "Flash",
  "Sink marks",
  "Short moulding",
  "Warpage",
  "Silver streak / Splay",
  "Burn marks",
  "Weld / Flow marks",
  "Black spots / Contamination",
  "Colour / Gloss variation",
  "Scratches / Ejector marks",
  "Bubbles / Voids",
  "Other",
] as const;

export type VisualDefectName = (typeof DEFAULT_VISUAL_DEFECTS)[number];

export interface IpqcDimensionSpec {
  drawing_ref: string;
  nominal_tol_mm: string;
  instrument_gauge_id: string;
}

export interface IpqcFitmentSpec {
  check_fixture_id: string;
  acceptance_criteria: string;
}

export interface IpqcConfig {
  qc_mode: "ipqc";
  ipqc_specs: IpqcProductSpecs;
  ipqc_dimensions: IpqcDimensionSpec[];
  ipqc_fitments: IpqcFitmentSpec[];
  ipqc_visual_defects: string[];
}

export interface IpqcSummaryResult {
  inspectedPcs: number;
  rejectedPcs: number;
  acceptedPcs: number;
  rejectionPct: number;
}

export const DEFAULT_IPQC_PRODUCT_SPECS: IpqcProductSpecs = {
  company_name: "",
  product_name_part_no: "Moulded Part — PT-001",
  material_grade: "PP Copolymer (e.g. Reliance M12RR)",
  colour_masterbatch: "Natural / Black 2%",
  machine_type_tonnage: "IMM 120T",
  machine_mould_no: "IMM-01 / MLD-01",
  std_weight_g: "42.5",
  weight_tolerance: "± 0.5 g",
  cavity_nos: "1 - 4",
  drawing_revision: "Rev A",
  inspection_frequency: "Every 2 Hours",
  master_sample_photo_url: "",
  master_sample_ref: "GS-001",
};

export const DEFAULT_IPQC_DIMENSIONS: readonly IpqcDimensionSpec[] = [
  {
    drawing_ref: "Dim A — Outer Diameter",
    nominal_tol_mm: "48.00 ± 0.15",
    instrument_gauge_id: "Digital Vernier (V-01)",
  },
  {
    drawing_ref: "Dim B — Wall Thickness",
    nominal_tol_mm: "2.20 ± 0.10",
    instrument_gauge_id: "Micrometer (M-02)",
  },
];

export const DEFAULT_IPQC_FITMENTS: readonly IpqcFitmentSpec[] = [
  {
    check_fixture_id: "Go/No-Go Gauge (GF-01)",
    acceptance_criteria: "Smooth snap fit without forcing or rattle",
  },
];

export const IPQC_PRESET_TITLE = "IMM-01 — Injection Moulding IPQC";
export const IPQC_PRESET_CATEGORY = "Injection Moulding IPQC";
export const IPQC_PRESET_DESCRIPTION =
  "2-hourly in-process quality control (IPQC) patrol inspection for injection moulding presses, cavities, weight, dimensions, and visual defects.";

export const IPQC_PRESET_STEPS: readonly IndustryTemplateStep[] = [
  {
    stepOrder: 1,
    title: "Compare shot parts against Approved Master Sample",
    instruction:
      "Collect parts from all active cavities and visually inspect under inspection lamp for flash, sink marks, short shots, splay, or colour shift.",
    isCritical: true,
  },
  {
    stepOrder: 2,
    title: "Verify part weight on calibrated 0.01g scale",
    instruction:
      "Weigh cavity samples after degating and confirm reading falls within the specified standard weight tolerance.",
    isCritical: true,
  },
  {
    stepOrder: 3,
    title: "Measure critical dimensions & run fitment gauge check",
    instruction:
      "Measure each drawing checkpoint with the assigned vernier/micrometer and verify Go/No-Go fixture fitment.",
    isCritical: true,
  },
  {
    stepOrder: 4,
    title: "Log inspected/rejected pcs & quarantine non-conforming lot",
    instruction:
      "Record total inspected vs rejected pieces, hold any suspect bin with red tag, and escalate immediately if rejection exceeds threshold.",
    isCritical: true,
  },
];

export const IPQC_PRESET_CHECKLIST: readonly VideoSopChecklistItem[] = [
  { label: "Master sample visual match verified", required: true },
  { label: "Shot weight within tolerance", required: true },
  { label: "Critical dimensions within drawing limits", required: true },
  { label: "Fitment / Go-No-Go gauge passed", required: true },
  { label: "Rejected pcs segregated in red bin", required: true },
];

function isJsonRecord(
  value: unknown,
): value is Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStringField(
  obj: Record<string, Json | undefined>,
  key: keyof IpqcProductSpecs,
  fallback: string,
): string {
  const val = obj[key];
  return typeof val === "string" ? val : fallback;
}

/** Returns true when `config_json` enables Injection Moulding IPQC mode. */
export function isIpqcConfig(config: Json | unknown): boolean {
  if (!isJsonRecord(config)) return false;
  return config.qc_mode === "ipqc";
}

/** Safely parses `config_json` into strongly-typed IPQC specs, dimensions, and fitment checkpoints. */
export function extractIpqcConfig(config: Json | unknown): IpqcConfig {
  const root = isJsonRecord(config) ? config : {};
  const rawSpecs = isJsonRecord(root.ipqc_specs) ? root.ipqc_specs : {};

  const ipqc_specs: IpqcProductSpecs = {
    company_name: readStringField(
      rawSpecs,
      "company_name",
      DEFAULT_IPQC_PRODUCT_SPECS.company_name,
    ),
    product_name_part_no: readStringField(
      rawSpecs,
      "product_name_part_no",
      DEFAULT_IPQC_PRODUCT_SPECS.product_name_part_no,
    ),
    material_grade: readStringField(
      rawSpecs,
      "material_grade",
      DEFAULT_IPQC_PRODUCT_SPECS.material_grade,
    ),
    colour_masterbatch: readStringField(
      rawSpecs,
      "colour_masterbatch",
      DEFAULT_IPQC_PRODUCT_SPECS.colour_masterbatch,
    ),
    machine_type_tonnage: readStringField(
      rawSpecs,
      "machine_type_tonnage",
      DEFAULT_IPQC_PRODUCT_SPECS.machine_type_tonnage,
    ),
    machine_mould_no: readStringField(
      rawSpecs,
      "machine_mould_no",
      DEFAULT_IPQC_PRODUCT_SPECS.machine_mould_no,
    ),
    std_weight_g: readStringField(
      rawSpecs,
      "std_weight_g",
      DEFAULT_IPQC_PRODUCT_SPECS.std_weight_g,
    ),
    weight_tolerance: readStringField(
      rawSpecs,
      "weight_tolerance",
      DEFAULT_IPQC_PRODUCT_SPECS.weight_tolerance,
    ),
    cavity_nos: readStringField(
      rawSpecs,
      "cavity_nos",
      DEFAULT_IPQC_PRODUCT_SPECS.cavity_nos,
    ),
    drawing_revision: readStringField(
      rawSpecs,
      "drawing_revision",
      DEFAULT_IPQC_PRODUCT_SPECS.drawing_revision,
    ),
    inspection_frequency: readStringField(
      rawSpecs,
      "inspection_frequency",
      DEFAULT_IPQC_PRODUCT_SPECS.inspection_frequency,
    ),
    master_sample_photo_url: readStringField(
      rawSpecs,
      "master_sample_photo_url",
      DEFAULT_IPQC_PRODUCT_SPECS.master_sample_photo_url,
    ),
    master_sample_ref: readStringField(
      rawSpecs,
      "master_sample_ref",
      DEFAULT_IPQC_PRODUCT_SPECS.master_sample_ref,
    ),
  };

  const ipqc_dimensions: IpqcDimensionSpec[] = Array.isArray(
    root.ipqc_dimensions,
  )
    ? root.ipqc_dimensions.filter(isJsonRecord).map((row) => ({
        drawing_ref: typeof row.drawing_ref === "string" ? row.drawing_ref : "",
        nominal_tol_mm:
          typeof row.nominal_tol_mm === "string" ? row.nominal_tol_mm : "",
        instrument_gauge_id:
          typeof row.instrument_gauge_id === "string"
            ? row.instrument_gauge_id
            : "",
      }))
    : DEFAULT_IPQC_DIMENSIONS.map((d) => ({ ...d }));

  const ipqc_fitments: IpqcFitmentSpec[] = Array.isArray(root.ipqc_fitments)
    ? root.ipqc_fitments.filter(isJsonRecord).map((row) => ({
        check_fixture_id:
          typeof row.check_fixture_id === "string" ? row.check_fixture_id : "",
        acceptance_criteria:
          typeof row.acceptance_criteria === "string"
            ? row.acceptance_criteria
            : "",
      }))
    : DEFAULT_IPQC_FITMENTS.map((f) => ({ ...f }));

  const parsedDefects = Array.isArray(root.ipqc_visual_defects)
    ? root.ipqc_visual_defects.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      )
    : [];

  const ipqc_visual_defects =
    parsedDefects.length > 0 ? parsedDefects : [...DEFAULT_VISUAL_DEFECTS];

  return {
    qc_mode: "ipqc",
    ipqc_specs,
    ipqc_dimensions,
    ipqc_fitments,
    ipqc_visual_defects,
  };
}

/**
 * Computes accepted pieces and rejection percentage (rounded to 2 decimals),
 * safely clamping zero, negative, non-finite, or `rejected > inspected` inputs.
 */
export function calculateIpqcSummary(
  inspectedPcs: number,
  rejectedPcs: number,
): IpqcSummaryResult {
  const safeInspected =
    typeof inspectedPcs === "number" && Number.isFinite(inspectedPcs)
      ? Math.max(0, Math.floor(inspectedPcs))
      : 0;
  const rawRejected =
    typeof rejectedPcs === "number" && Number.isFinite(rejectedPcs)
      ? Math.max(0, Math.floor(rejectedPcs))
      : 0;
  const safeRejected = Math.min(safeInspected, rawRejected);
  const acceptedPcs = safeInspected - safeRejected;
  const rejectionPct =
    safeInspected === 0
      ? 0
      : Math.round((safeRejected / safeInspected) * 10000) / 100;

  return {
    inspectedPcs: safeInspected,
    rejectedPcs: safeRejected,
    acceptedPcs,
    rejectionPct,
  };
}

export type IpqcCheckStatus = "ok" | "ng" | "na";

export interface IpqcProductionDetails {
  shift: string;
  date_time: string;
  actual_weight_g: number | null;
  sample_qty: number;
  operator_inspector: string;
  machine_mould_no: string;
  cavity_nos: string;
}

export interface IpqcVisualDefectEntry {
  name: string;
  status: IpqcCheckStatus;
  affected_pcs: number;
  observation: string;
}

export interface IpqcSummaryPayload {
  inspected_pcs: number;
  accepted_pcs: number;
  rejected_pcs: number;
  rejection_pct: number;
}

export interface IpqcDimensionRow {
  drawing_ref: string;
  nominal_tol_mm: string;
  instrument_gauge_id: string;
  s1: string;
  s2: string;
  s3: string;
  status: IpqcCheckStatus;
}

export interface IpqcFitmentCheckRow {
  check_fixture_id: string;
  acceptance_criteria: string;
  status: IpqcCheckStatus;
  observation: string;
}

export interface IpqcPhotoMeta {
  master_sample_photo_url: string;
  master_sample_ref: string;
  actual_photo_location: string;
}

export interface IpqcRemarks {
  observation_action_taken: string;
  reinspection_result: string;
  held_qty: number;
}

export interface IpqcSubmissionPayload {
  production: IpqcProductionDetails;
  visual_defects: IpqcVisualDefectEntry[];
  summary: IpqcSummaryPayload;
  dimensions: IpqcDimensionRow[];
  fitment_checks: IpqcFitmentCheckRow[];
  photo_meta: IpqcPhotoMeta;
  remarks: IpqcRemarks;
}

export function isIpqcDisposition(value: unknown): value is IpqcDisposition {
  return value === "accepted" || value === "hold" || value === "rejected";
}

/**
 * Generates a unique, human-readable IPQC report number in the format
 * `IPQC-YYYYMMDD-XXXX` (e.g. `IPQC-20261219-A4F2`).
 */
export function generateIpqcReportNo(date: Date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const datePart = safeDate.toISOString().slice(0, 10).replace(/-/g, "");
  const hexChars = "0123456789ABCDEF";
  const bytes = new Uint8Array(4);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += hexChars[bytes[i] % hexChars.length];
  }
  return `IPQC-${datePart}-${suffix}`;
}

/**
 * Maps an IPQC lot disposition to `qr_codes.current_status` (`equipment_status`)
 * and `inspection_logs.status` so existing overdue & webhook pipelines react automatically.
 */
export function mapDispositionToEquipmentStatus(disposition: IpqcDisposition): {
  equipment_status: EquipmentStatus;
  status: InspectionStatus;
} {
  switch (disposition) {
    case "accepted":
      return { equipment_status: "ok", status: "pass" };
    case "hold":
      return { equipment_status: "maintenance", status: "issue" };
    case "rejected":
      return { equipment_status: "faulty", status: "fail" };
    default: {
      const _exhaustive: never = disposition;
      throw new Error(`Unhandled IPQC disposition: ${String(_exhaustive)}`);
    }
  }
}

function toCleanString(value: unknown, maxLen = 240, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function toNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return 0;
    return Math.floor(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.floor(parsed);
  }
  return fallback;
}

function toOptionalNonNegativeFloat(value: unknown): number | null {
  let num: number | null = null;
  if (typeof value === "number") {
    num = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    num = Number(trimmed);
  }
  if (num === null || !Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num * 1000) / 1000;
}

function toCheckStatus(
  value: unknown,
  fallback: IpqcCheckStatus = "ok",
): IpqcCheckStatus {
  if (value === "ok" || value === "ng" || value === "na") {
    return value;
  }
  return fallback;
}

function toDimensionReading(value: unknown): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "string") {
    const trimmed = value.trim().slice(0, 32);
    if (!trimmed) return "";
    const lower = trimmed.toLowerCase();
    if (lower === "nan" || lower === "infinity" || lower === "-infinity") {
      return "";
    }
    return trimmed;
  }
  return "";
}

function toSafeDateTime(value: unknown): string {
  if (typeof value === "string") {
    const trimmed = value.trim().slice(0, 64);
    if (trimmed && Number.isFinite(Date.parse(trimmed))) {
      return new Date(trimmed).toISOString();
    }
  }
  return new Date().toISOString();
}

function toSafeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().slice(0, 1000);
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/api\/qr\/[a-zA-Z0-9_-]+\/master-sample(?:\?v=[a-zA-Z0-9_-]+)?$/.test(trimmed)) {
    return trimmed;
  }
  return "";
}

/**
 * Validates and normalizes an untrusted IPQC submission payload, ensuring no `NaN`,
 * negative counts, or malformed structures can corrupt `inspection_logs`, and
 * recomputes `summary` server-side via `calculateIpqcSummary`.
 */
export function sanitizeIpqcPayload(raw: unknown): IpqcSubmissionPayload {
  const root = isJsonRecord(raw) ? raw : {};

  const rawProd = isJsonRecord(root.production) ? root.production : {};
  const production: IpqcProductionDetails = {
    shift: toCleanString(rawProd.shift, 64, "Shift A"),
    date_time: toSafeDateTime(rawProd.date_time),
    actual_weight_g: toOptionalNonNegativeFloat(rawProd.actual_weight_g),
    sample_qty: toNonNegativeInt(rawProd.sample_qty, 0),
    operator_inspector: toCleanString(rawProd.operator_inspector, 120),
    machine_mould_no: toCleanString(rawProd.machine_mould_no, 120),
    cavity_nos: toCleanString(rawProd.cavity_nos, 80),
  };

  const visual_defects: IpqcVisualDefectEntry[] = Array.isArray(
    root.visual_defects,
  )
    ? root.visual_defects
        .filter(isJsonRecord)
        .slice(0, 50)
        .map((row) => {
          const name = toCleanString(row.name, 120);
          const status = toCheckStatus(row.status, "ok");
          const affected_pcs =
            status === "ng" ? toNonNegativeInt(row.affected_pcs, 0) : 0;
          const observation = toCleanString(row.observation, 300);
          return { name, status, affected_pcs, observation };
        })
        .filter((row) => row.name.length > 0)
    : [];

  const rawSummary = isJsonRecord(root.summary) ? root.summary : {};
  const hasExplicitInspected =
    rawSummary.inspected_pcs !== undefined && rawSummary.inspected_pcs !== null;
  const inspectedInput = hasExplicitInspected
    ? toNonNegativeInt(rawSummary.inspected_pcs, 0)
    : production.sample_qty;
  const rejectedInput = toNonNegativeInt(rawSummary.rejected_pcs, 0);
  const computedSummary = calculateIpqcSummary(inspectedInput, rejectedInput);

  const summary: IpqcSummaryPayload = {
    inspected_pcs: computedSummary.inspectedPcs,
    accepted_pcs: computedSummary.acceptedPcs,
    rejected_pcs: computedSummary.rejectedPcs,
    rejection_pct: computedSummary.rejectionPct,
  };

  const dimensions: IpqcDimensionRow[] = Array.isArray(root.dimensions)
    ? root.dimensions
        .filter(isJsonRecord)
        .slice(0, 50)
        .map((row) => ({
          drawing_ref: toCleanString(row.drawing_ref, 120),
          nominal_tol_mm: toCleanString(row.nominal_tol_mm, 80),
          instrument_gauge_id: toCleanString(row.instrument_gauge_id, 120),
          s1: toDimensionReading(row.s1),
          s2: toDimensionReading(row.s2),
          s3: toDimensionReading(row.s3),
          status: toCheckStatus(row.status, "na"),
        }))
        .filter(
          (row) =>
            row.drawing_ref.length > 0 ||
            row.nominal_tol_mm.length > 0 ||
            row.instrument_gauge_id.length > 0 ||
            row.s1.length > 0 ||
            row.s2.length > 0 ||
            row.s3.length > 0,
        )
    : [];

  const fitment_checks: IpqcFitmentCheckRow[] = Array.isArray(
    root.fitment_checks,
  )
    ? root.fitment_checks
        .filter(isJsonRecord)
        .slice(0, 50)
        .map((row) => ({
          check_fixture_id: toCleanString(row.check_fixture_id, 120),
          acceptance_criteria: toCleanString(row.acceptance_criteria, 240),
          status: toCheckStatus(row.status, "na"),
          observation: toCleanString(row.observation, 300),
        }))
        .filter(
          (row) =>
            row.check_fixture_id.length > 0 ||
            row.acceptance_criteria.length > 0 ||
            row.observation.length > 0,
        )
    : [];

  const rawPhotoMeta = isJsonRecord(root.photo_meta) ? root.photo_meta : {};
  const photo_meta: IpqcPhotoMeta = {
    master_sample_photo_url: toSafeHttpUrl(
      rawPhotoMeta.master_sample_photo_url,
    ),
    master_sample_ref: toCleanString(rawPhotoMeta.master_sample_ref, 120),
    actual_photo_location: toCleanString(
      rawPhotoMeta.actual_photo_location,
      160,
    ),
  };

  const rawRemarks = isJsonRecord(root.remarks) ? root.remarks : {};
  const remarks: IpqcRemarks = {
    observation_action_taken: toCleanString(
      rawRemarks.observation_action_taken,
      1000,
    ),
    reinspection_result: toCleanString(rawRemarks.reinspection_result, 300),
    held_qty: toNonNegativeInt(rawRemarks.held_qty, 0),
  };

  return {
    production,
    visual_defects,
    summary,
    dimensions,
    fitment_checks,
    photo_meta,
    remarks,
  };
}

export interface WeightToleranceEvaluation {
  status: "ok" | "out_of_tol" | "unknown";
  minG?: number;
  maxG?: number;
  deltaG?: number;
}

/**
 * Evaluates a measured part weight (in grams) against `std_weight_g` and
 * `weight_tolerance` strings (e.g. `"42.5"` and `"± 0.5 g"` or `"± 2%"`).
 */
export function evaluateWeightTolerance(
  actualWeightG: number | null,
  stdWeightRaw: string,
  toleranceRaw: string,
): WeightToleranceEvaluation {
  if (
    actualWeightG === null ||
    !Number.isFinite(actualWeightG) ||
    actualWeightG < 0
  ) {
    return { status: "unknown" };
  }

  const stdMatch = stdWeightRaw.match(/-?\d+(?:\.\d+)?/);
  if (!stdMatch) return { status: "unknown" };
  const stdG = Number(stdMatch[0]);
  if (!Number.isFinite(stdG) || stdG <= 0) return { status: "unknown" };

  const tolMatch = toleranceRaw.match(/(\d+(?:\.\d+)?)/);
  if (!tolMatch) return { status: "unknown" };
  const tolVal = Number(tolMatch[1]);
  if (!Number.isFinite(tolVal) || tolVal < 0) return { status: "unknown" };

  const absTol = toleranceRaw.includes("%") ? (stdG * tolVal) / 100 : tolVal;
  const minG = Math.round((stdG - absTol) * 1000) / 1000;
  const maxG = Math.round((stdG + absTol) * 1000) / 1000;
  const deltaG = Math.round((actualWeightG - stdG) * 1000) / 1000;

  const isWithin = actualWeightG >= minG - 1e-6 && actualWeightG <= maxG + 1e-6;
  return {
    status: isWithin ? "ok" : "out_of_tol",
    minG,
    maxG,
    deltaG,
  };
}
