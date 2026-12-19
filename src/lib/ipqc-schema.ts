import type { IndustryTemplateStep } from "@/lib/industry-templates";
import type { VideoSopChecklistItem } from "@/types/ai";
import type { Json } from "@/types/database";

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
