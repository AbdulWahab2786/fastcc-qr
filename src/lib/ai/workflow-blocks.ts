import { Type, type Schema } from "@google/genai";
import type { IpqcDimensionSpec, IpqcFitmentSpec, IpqcProductSpecs } from "@/lib/ipqc-schema";
import type { Json } from "@/types/database";
import type { StepTranslation, VideoSopChecklistItem, VideoSopStep } from "@/types/ai";

export const WORKFLOW_BLOCK_IDS = [
  "sop_steps",
  "simple_checklist",
  "defect_counter_matrix",
  "measurement_grid",
  "auto_kpi_and_chart",
  "photo_proof",
  "multi_product_switcher",
  "approval_and_reports",
  "custom_schedule",
] as const;

export type WorkflowBlockId = (typeof WORKFLOW_BLOCK_IDS)[number];

export type WorkflowInspectionSchedule =
  | "none"
  | "daily"
  | "weekly"
  | "monthly"
  | "custom";

export type ReportMode = "internal" | "buyer" | "dual";

export const SUPPORTED_5_LANG_CODES = ["en", "hi", "te", "mr", "ta"] as const;
export const SUPPORTED_5_LANG_NAMES = [
  "English",
  "Hindi",
  "Hinglish",
  "Telugu",
  "Tamil",
] as const;

export interface SopStepBlockItem {
  step_number: number;
  title: string;
  description: string;
  is_critical: boolean;
  timestamp_sec?: number;
  translations_json: Record<string, StepTranslation>;
}

export interface ChecklistBlockItem {
  label: string;
  required: boolean;
  translations?: Record<string, string>;
}

export interface DefectCounterMatrixBlock {
  defects: string[];
  allow_other: boolean;
  track_affected_pcs: boolean;
  translations?: Record<string, Record<string, string>>;
}

export interface MeasurementGridBlock {
  dimensions: IpqcDimensionSpec[];
  fitments: IpqcFitmentSpec[];
  sample_columns: number; // e.g., 3 for s1, s2, s3
  std_weight_g?: string;
  weight_tolerance?: string;
}

export interface AutoKpiAndChartBlock {
  enabled: boolean;
  target_rejection_pct: number;
  max_rejection_pct: number;
  chart_type: "pareto" | "trend" | "summary_bar";
  auto_hold_on_breach: boolean;
}

export interface PhotoProofBlock {
  require_actual_photo: boolean;
  master_sample_ref: string;
  master_sample_photo_url: string;
  allow_annotation: boolean;
}

export interface ExtractedProductSpec {
  product_name: string;
  part_no: string;
  material_grade?: string;
  colour_masterbatch?: string;
  std_weight_g?: string;
  weight_tolerance?: string;
  cavity_nos?: string;
  drawing_revision?: string;
  dimensions?: IpqcDimensionSpec[];
  fitments?: IpqcFitmentSpec[];
  visual_defects?: string[];
}

export interface MultiProductSwitcherBlock {
  machine_mode: boolean;
  active_product_id: string | null;
  products: ExtractedProductSpec[];
}

export interface ApprovalAndReportsBlock {
  two_tier_approval: boolean;
  approver_roles: string[];
  report_mode: ReportMode;
  buyer_pdf_enabled: boolean;
  buyer_pdf_redacted_fields: string[];
  manager_whatsapp?: string;
}

export interface CustomScheduleBlock {
  inspection_schedule: WorkflowInspectionSchedule;
  custom_interval_hours?: number;
  shift_aware?: boolean;
}

export interface WorkflowConfigPayload {
  title: string;
  description: string;
  category: string;
  qr_type: "video_sop" | "paper_form";
  folder?: string;
  languages: string[];
  blocks_used: WorkflowBlockId[];
  sop_steps?: SopStepBlockItem[];
  simple_checklist?: ChecklistBlockItem[];
  defect_counter_matrix?: DefectCounterMatrixBlock;
  measurement_grid?: MeasurementGridBlock;
  auto_kpi_and_chart?: AutoKpiAndChartBlock;
  photo_proof?: PhotoProofBlock;
  multi_product_switcher?: MultiProductSwitcherBlock;
  approval_and_reports?: ApprovalAndReportsBlock;
  custom_schedule?: CustomScheduleBlock;
  ipqc_specs?: Partial<IpqcProductSpecs>;
}

export interface ValidationIssue {
  block: WorkflowBlockId | "global";
  field: string;
  severity: "error" | "warning";
  message: string;
}

export interface WorkflowValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  normalized: WorkflowConfigPayload;
}

export interface WorkflowBlockDefinition {
  id: WorkflowBlockId;
  name: string;
  purpose: string;
  whenToUse: string;
  schemaHint: string;
}

export const WORKFLOW_BLOCK_REGISTRY: Record<
  WorkflowBlockId,
  WorkflowBlockDefinition
> = {
  sop_steps: {
    id: "sop_steps",
    name: "Step-by-Step SOP",
    purpose:
      "Ordered shop-floor work instructions with critical-step flags and 5-language translations.",
    whenToUse:
      "When workers need guided setup, operation, changeover, or maintenance instructions.",
    schemaHint:
      "sop_steps: [{ step_number, title, description, is_critical, translations_json: { [lang]: { title, description } } }]",
  },
  simple_checklist: {
    id: "simple_checklist",
    name: "Mobile Tap Checklist",
    purpose:
      "Concise pass/fail or required verification items optimized for one-thumb mobile tapping.",
    whenToUse:
      "For daily checks, pre-start audits, sanitation, safety, or quick verification.",
    schemaHint:
      "simple_checklist: [{ label (<=80 chars), required: boolean }]",
  },
  defect_counter_matrix: {
    id: "defect_counter_matrix",
    name: "Defect Counter Matrix",
    purpose:
      "Tap-to-increment visual defect tally matrix (OK/NG + affected pcs) for QC/IPQC.",
    whenToUse:
      "For moulding, assembly, packaging, textile, or fabrication visual defect tracking.",
    schemaHint:
      "defect_counter_matrix: { defects: string[] (<=16 items, <=48 chars each), allow_other, track_affected_pcs }",
  },
  measurement_grid: {
    id: "measurement_grid",
    name: "Dimensional & Fitment Grid",
    purpose:
      "Drawing checkpoints with nominal ± tolerance, gauge ID, fitment fixtures, and shot weight tolerance.",
    whenToUse:
      "When inspectors measure dimensions (mm), weight (g), or run Go/No-Go fitment checks.",
    schemaHint:
      "measurement_grid: { dimensions: [{ drawing_ref, nominal_tol_mm, instrument_gauge_id }], fitments: [{ check_fixture_id, acceptance_criteria }], sample_columns: 1..5, std_weight_g?, weight_tolerance? }",
  },
  auto_kpi_and_chart: {
    id: "auto_kpi_and_chart",
    name: "Auto KPI & Pareto/Trend Chart",
    purpose:
      "Automatic rejection % calculation, threshold alerts, auto-hold on breach, and chart config.",
    whenToUse:
      "When defect/measurement logs should compute yield/rejection KPIs and charts automatically.",
    schemaHint:
      "auto_kpi_and_chart: { enabled, target_rejection_pct (0..100), max_rejection_pct (0..100), chart_type: 'pareto'|'trend'|'summary_bar', auto_hold_on_breach }",
  },
  photo_proof: {
    id: "photo_proof",
    name: "Photo Proof & Golden Master",
    purpose:
      "Enforces camera evidence upload and/or golden master sample visual comparison.",
    whenToUse:
      "When visual verification, master sample comparison, or tamper-evident photo proof is needed.",
    schemaHint:
      "photo_proof: { require_actual_photo, master_sample_ref, master_sample_photo_url, allow_annotation }",
  },
  multi_product_switcher: {
    id: "multi_product_switcher",
    name: "Multi-Product Machine Switcher",
    purpose:
      "Links one machine/line QR to multiple product/part specs so operators switch active part on scan.",
    whenToUse:
      "When one machine runs multiple parts/SKUs/moulds and needs per-product specs in ipqc_products.",
    schemaHint:
      "multi_product_switcher: { machine_mode: true, active_product_id: null, products: [{ product_name, part_no, material_grade?, std_weight_g?, weight_tolerance?, cavity_nos? }] }",
  },
  approval_and_reports: {
    id: "approval_and_reports",
    name: "2-Tier Approval & Dual PDF Reports",
    purpose:
      "Supervisor/QA sign-off workflow, WhatsApp escalation, and buyer-redacted vs internal PDF rules.",
    whenToUse:
      "When inspections require supervisor sign-off, WhatsApp alerts, or customer/buyer-safe PDFs.",
    schemaHint:
      "approval_and_reports: { two_tier_approval, approver_roles, report_mode: 'internal'|'buyer'|'dual', buyer_pdf_enabled, buyer_pdf_redacted_fields, manager_whatsapp? }",
  },
  custom_schedule: {
    id: "custom_schedule",
    name: "Inspection & Patrol Schedule",
    purpose:
      "Configures recurring overdue tracking: every_2h, daily, weekly, monthly, or custom N hours.",
    whenToUse:
      "When inspections must recur on a cadence (e.g. every 2h, 4h custom, daily, weekly, monthly).",
    schemaHint:
      "custom_schedule: { inspection_schedule: 'none'|'daily'|'weekly'|'monthly'|'custom', custom_interval_hours?: number (0.5..720) }",
  },
};

const SENSITIVE_INTERNAL_REDACTION_DEFAULTS = [
  "internal_rejection_cost",
  "raw_scrap_cost",
  "operator_pin",
  "internal_notes",
  "manager_whatsapp",
] as const;

const PLACEHOLDER_RE = /^(?:todo|tbd|n\/a|na|none|\[translate.*\]|\.\.\.)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanStr(value: unknown, maxLen = 240, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function isWorkflowBlockId(value: unknown): value is WorkflowBlockId {
  return (
    typeof value === "string" &&
    (WORKFLOW_BLOCK_IDS as readonly string[]).includes(value)
  );
}

export function normalizeScheduleValue(
  value: unknown,
): WorkflowInspectionSchedule {
  if (
    value === "none" ||
    value === "daily" ||
    value === "weekly" ||
    value === "monthly" ||
    value === "custom"
  ) {
    return value;
  }
  if (value === "every_2h") {
    return "custom";
  }
  return "none";
}

/**
 * Parses nominal + tolerance strings like `"48.00 ± 0.15"`, `"2.20 +/- 0.10 mm"`,
 * or `"10.0 -0.2/+0.3"` and verifies there are no NaN, Infinity, or negative tolerances.
 */
export function validateToleranceExpression(raw: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: "Tolerance expression cannot be empty." };
  }
  if (/\b(?:nan|infinity|-infinity|undefined|null)\b/i.test(trimmed)) {
    return {
      valid: false,
      reason: `Invalid numeric token in tolerance "${trimmed}".`,
    };
  }

  const numbers = trimmed.match(/-?\d+(?:\.\d+)?/g);
  if (!numbers || numbers.length === 0) {
    return {
      valid: false,
      reason: `Tolerance "${trimmed}" must include numeric values.`,
    };
  }

  for (const token of numbers) {
    const num = Number(token);
    if (!Number.isFinite(num)) {
      return { valid: false, reason: `Non-finite number "${token}".` };
    }
  }

  // Check ± X pattern: tolerance after ± must be >= 0
  const plusMinusMatch = trimmed.match(/(?:±|\+\/-)\s*(-?\d+(?:\.\d+)?)/);
  if (plusMinusMatch) {
    const tol = Number(plusMinusMatch[1]);
    if (!Number.isFinite(tol) || tol < 0) {
      return {
        valid: false,
        reason: `Tolerance after ± must be a non-negative finite number in "${trimmed}".`,
      };
    }
  }

  return { valid: true };
}

function isNonEnglishLanguage(lang: string): boolean {
  const lower = lang.trim().toLowerCase();
  return (
    lower !== "en" &&
    lower !== "english" &&
    lower !== "hinglish"
  );
}

/**
 * Deterministic validator & normalizer for any AI-generated or patched workflow payload.
 * Checks:
 * 1. Schema completeness
 * 2. Zero NaN / invalid tolerances
 * 3. Mobile tap-ergonomics
 * 4. Clean 5-language keys
 * 5. Buyer PDF redaction rules
 */
export function validateWorkflowPayload(
  raw: unknown,
): WorkflowValidationResult {
  const issues: ValidationIssue[] = [];
  const root = isRecord(raw) ? raw : {};

  const title = cleanStr(root.title, 180);
  if (!title) {
    issues.push({
      block: "global",
      field: "title",
      severity: "error",
      message: "Workflow title is required.",
    });
  }

  const description = cleanStr(root.description, 800);
  const category = cleanStr(root.category, 80, "Operations");
  const qr_type = root.qr_type === "paper_form" ? "paper_form" : "video_sop";
  const folder = cleanStr(root.folder, 80);

  const rawLangs = Array.isArray(root.languages)
    ? root.languages
        .filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        .map((l) => l.trim())
    : [];
  const languages =
    rawLangs.length > 0 ? Array.from(new Set(rawLangs)) : [...SUPPORTED_5_LANG_NAMES];

  const rawBlocks = Array.isArray(root.blocks_used)
    ? root.blocks_used.filter(isWorkflowBlockId)
    : [];
  const blocks_used = Array.from(new Set(rawBlocks));

  if (blocks_used.length === 0) {
    issues.push({
      block: "global",
      field: "blocks_used",
      severity: "error",
      message: "At least one workflow block must be selected in blocks_used.",
    });
  }

  const normalized: WorkflowConfigPayload = {
    title: title || "Untitled Workflow QR",
    description,
    category,
    qr_type,
    ...(folder ? { folder } : {}),
    languages,
    blocks_used,
  };

  // 1. sop_steps
  if (blocks_used.includes("sop_steps")) {
    const rawSteps = Array.isArray(root.sop_steps) ? root.sop_steps : [];
    if (rawSteps.length === 0) {
      issues.push({
        block: "sop_steps",
        field: "sop_steps",
        severity: "error",
        message: "sop_steps block is enabled but sop_steps array is empty.",
      });
    }
    if (rawSteps.length > 15) {
      issues.push({
        block: "sop_steps",
        field: "sop_steps",
        severity: "warning",
        message: `sop_steps has ${rawSteps.length} items; mobile ergonomics recommend <= 15 steps.`,
      });
    }

    const steps: SopStepBlockItem[] = [];
    rawSteps.slice(0, 15).forEach((item, idx) => {
      if (!isRecord(item)) return;
      const stepTitle = cleanStr(item.title, 180);
      const stepDesc = cleanStr(item.description, 1000);
      if (!stepTitle) {
        issues.push({
          block: "sop_steps",
          field: `sop_steps[${idx}].title`,
          severity: "error",
          message: `SOP step ${idx + 1} is missing a title.`,
        });
      }
      if (stepTitle.length > 90) {
        issues.push({
          block: "sop_steps",
          field: `sop_steps[${idx}].title`,
          severity: "warning",
          message: `SOP step ${idx + 1} title (${stepTitle.length} chars) is long for mobile screens; keep <= 90 chars.`,
        });
      }

      const translations_json: Record<string, StepTranslation> = {};
      if (isRecord(item.translations_json)) {
        for (const [lang, val] of Object.entries(item.translations_json)) {
          if (!isRecord(val)) continue;
          const tTitle = cleanStr(val.title, 180);
          const tDesc = cleanStr(val.description, 1000);
          if (tTitle && !PLACEHOLDER_RE.test(tTitle)) {
            translations_json[lang] = {
              title: tTitle,
              description: tDesc || stepDesc,
            };
          } else if (isNonEnglishLanguage(lang)) {
            issues.push({
              block: "sop_steps",
              field: `sop_steps[${idx}].translations_json.${lang}`,
              severity: "warning",
              message: `SOP step ${idx + 1} has empty/placeholder translation for "${lang}".`,
            });
          }
        }
      }

      steps.push({
        step_number: idx + 1,
        title: stepTitle || `Step ${idx + 1}`,
        description: stepDesc,
        is_critical: Boolean(item.is_critical),
        ...(typeof item.timestamp_sec === "number" &&
        Number.isFinite(item.timestamp_sec) &&
        item.timestamp_sec >= 0
          ? { timestamp_sec: Math.floor(item.timestamp_sec) }
          : {}),
        translations_json,
      });
    });

    normalized.sop_steps = steps;
  }

  // 2. simple_checklist
  if (blocks_used.includes("simple_checklist")) {
    const rawChecklist = Array.isArray(root.simple_checklist)
      ? root.simple_checklist
      : [];
    if (rawChecklist.length === 0) {
      issues.push({
        block: "simple_checklist",
        field: "simple_checklist",
        severity: "error",
        message:
          "simple_checklist block is enabled but simple_checklist array is empty.",
      });
    }
    if (rawChecklist.length > 15) {
      issues.push({
        block: "simple_checklist",
        field: "simple_checklist",
        severity: "warning",
        message: `simple_checklist has ${rawChecklist.length} items; mobile tap ergonomics recommend <= 15 items.`,
      });
    }

    const seenLabels = new Set<string>();
    const items: ChecklistBlockItem[] = [];
    rawChecklist.slice(0, 15).forEach((item, idx) => {
      if (!isRecord(item)) return;
      const label = cleanStr(item.label, 120);
      if (!label) {
        issues.push({
          block: "simple_checklist",
          field: `simple_checklist[${idx}].label`,
          severity: "error",
          message: `Checklist item ${idx + 1} has an empty label.`,
        });
        return;
      }
      if (label.length > 80) {
        issues.push({
          block: "simple_checklist",
          field: `simple_checklist[${idx}].label`,
          severity: "warning",
          message: `Checklist item "${label.slice(0, 30)}..." exceeds 80 chars; keep tap targets concise.`,
        });
      }
      const lower = label.toLowerCase();
      if (seenLabels.has(lower)) {
        issues.push({
          block: "simple_checklist",
          field: `simple_checklist[${idx}].label`,
          severity: "warning",
          message: `Duplicate checklist item "${label}".`,
        });
        return;
      }
      seenLabels.add(lower);

      const translations: Record<string, string> = {};
      if (isRecord(item.translations)) {
        for (const [lang, tr] of Object.entries(item.translations)) {
          const cleanTr = cleanStr(tr, 140);
          if (cleanTr && !PLACEHOLDER_RE.test(cleanTr)) {
            translations[lang] = cleanTr;
          }
        }
      }

      items.push({
        label,
        required: item.required !== false,
        ...(Object.keys(translations).length > 0 ? { translations } : {}),
      });
    });

    normalized.simple_checklist = items;
  }

  // 3. defect_counter_matrix
  if (blocks_used.includes("defect_counter_matrix")) {
    const rawMatrix = isRecord(root.defect_counter_matrix)
      ? root.defect_counter_matrix
      : {};
    const rawDefects = Array.isArray(rawMatrix.defects)
      ? rawMatrix.defects
          .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
          .map((d) => d.trim())
      : [];

    if (rawDefects.length === 0) {
      issues.push({
        block: "defect_counter_matrix",
        field: "defect_counter_matrix.defects",
        severity: "error",
        message:
          "defect_counter_matrix block requires at least 1 defect type.",
      });
    }
    if (rawDefects.length > 16) {
      issues.push({
        block: "defect_counter_matrix",
        field: "defect_counter_matrix.defects",
        severity: "warning",
        message: `defect_counter_matrix has ${rawDefects.length} defects; mobile grid ergonomics recommend <= 16.`,
      });
    }
    rawDefects.forEach((d, idx) => {
      if (d.length > 48) {
        issues.push({
          block: "defect_counter_matrix",
          field: `defect_counter_matrix.defects[${idx}]`,
          severity: "warning",
          message: `Defect label "${d.slice(0, 24)}..." exceeds 48 chars for mobile tap buttons.`,
        });
      }
    });

    normalized.defect_counter_matrix = {
      defects: Array.from(new Set(rawDefects)).slice(0, 16),
      allow_other: rawMatrix.allow_other !== false,
      track_affected_pcs: rawMatrix.track_affected_pcs !== false,
    };
  }

  // 4. measurement_grid
  if (blocks_used.includes("measurement_grid")) {
    const rawGrid = isRecord(root.measurement_grid) ? root.measurement_grid : {};
    const rawDims = Array.isArray(rawGrid.dimensions) ? rawGrid.dimensions : [];
    const rawFitments = Array.isArray(rawGrid.fitments) ? rawGrid.fitments : [];

    if (rawDims.length === 0 && rawFitments.length === 0) {
      issues.push({
        block: "measurement_grid",
        field: "measurement_grid",
        severity: "error",
        message:
          "measurement_grid block requires at least 1 dimension or fitment checkpoint.",
      });
    }

    if (rawDims.length > 10) {
      issues.push({
        block: "measurement_grid",
        field: "measurement_grid.dimensions",
        severity: "warning",
        message: `measurement_grid has ${rawDims.length} dimensions; mobile ergonomics recommend <= 10.`,
      });
    }

    const dimensions: IpqcDimensionSpec[] = [];
    rawDims.slice(0, 12).forEach((d, idx) => {
      if (!isRecord(d)) return;
      const drawing_ref = cleanStr(d.drawing_ref, 120);
      const nominal_tol_mm = cleanStr(d.nominal_tol_mm, 80);
      const instrument_gauge_id = cleanStr(d.instrument_gauge_id, 120);

      if (!drawing_ref) {
        issues.push({
          block: "measurement_grid",
          field: `measurement_grid.dimensions[${idx}].drawing_ref`,
          severity: "error",
          message: `Dimension row ${idx + 1} is missing drawing_ref.`,
        });
      }
      const tolCheck = validateToleranceExpression(nominal_tol_mm);
      if (!tolCheck.valid) {
        issues.push({
          block: "measurement_grid",
          field: `measurement_grid.dimensions[${idx}].nominal_tol_mm`,
          severity: "error",
          message: tolCheck.reason || "Invalid dimension tolerance.",
        });
      }

      dimensions.push({
        drawing_ref: drawing_ref || `Dim ${idx + 1}`,
        nominal_tol_mm: nominal_tol_mm || "10.00 ± 0.10",
        instrument_gauge_id: instrument_gauge_id || "Digital Vernier",
      });
    });

    const fitments: IpqcFitmentSpec[] = [];
    rawFitments.slice(0, 8).forEach((f, idx) => {
      if (!isRecord(f)) return;
      const check_fixture_id = cleanStr(f.check_fixture_id, 120);
      const acceptance_criteria = cleanStr(f.acceptance_criteria, 240);
      if (!check_fixture_id || !acceptance_criteria) {
        issues.push({
          block: "measurement_grid",
          field: `measurement_grid.fitments[${idx}]`,
          severity: "error",
          message: `Fitment check ${idx + 1} requires both check_fixture_id and acceptance_criteria.`,
        });
      }
      fitments.push({
        check_fixture_id: check_fixture_id || `Fixture ${idx + 1}`,
        acceptance_criteria:
          acceptance_criteria || "Smooth fit without force or rattle",
      });
    });

    const std_weight_g = cleanStr(rawGrid.std_weight_g, 40);
    const weight_tolerance = cleanStr(rawGrid.weight_tolerance, 40);
    if (std_weight_g) {
      const weightNum = Number(std_weight_g.match(/-?\d+(?:\.\d+)?/)?.[0]);
      if (!Number.isFinite(weightNum) || weightNum <= 0) {
        issues.push({
          block: "measurement_grid",
          field: "measurement_grid.std_weight_g",
          severity: "error",
          message: `std_weight_g ("${std_weight_g}") must be a finite positive number.`,
        });
      }
    }
    if (weight_tolerance) {
      const tolCheck = validateToleranceExpression(weight_tolerance);
      if (!tolCheck.valid) {
        issues.push({
          block: "measurement_grid",
          field: "measurement_grid.weight_tolerance",
          severity: "error",
          message: tolCheck.reason || "Invalid weight_tolerance.",
        });
      }
    }

    const rawCols =
      typeof rawGrid.sample_columns === "number" &&
      Number.isFinite(rawGrid.sample_columns)
        ? Math.floor(rawGrid.sample_columns)
        : 3;
    const sample_columns = Math.min(5, Math.max(1, rawCols));

    normalized.measurement_grid = {
      dimensions,
      fitments,
      sample_columns,
      ...(std_weight_g ? { std_weight_g } : {}),
      ...(weight_tolerance ? { weight_tolerance } : {}),
    };
  }

  // 5. auto_kpi_and_chart
  if (blocks_used.includes("auto_kpi_and_chart")) {
    const rawKpi = isRecord(root.auto_kpi_and_chart)
      ? root.auto_kpi_and_chart
      : {};
    const target = Number(rawKpi.target_rejection_pct ?? 1);
    const maxPct = Number(rawKpi.max_rejection_pct ?? 2.5);

    if (!Number.isFinite(target) || target < 0 || target > 100) {
      issues.push({
        block: "auto_kpi_and_chart",
        field: "auto_kpi_and_chart.target_rejection_pct",
        severity: "error",
        message: "target_rejection_pct must be a finite number between 0 and 100.",
      });
    }
    if (!Number.isFinite(maxPct) || maxPct < 0 || maxPct > 100) {
      issues.push({
        block: "auto_kpi_and_chart",
        field: "auto_kpi_and_chart.max_rejection_pct",
        severity: "error",
        message: "max_rejection_pct must be a finite number between 0 and 100.",
      });
    }
    if (Number.isFinite(target) && Number.isFinite(maxPct) && target > maxPct) {
      issues.push({
        block: "auto_kpi_and_chart",
        field: "auto_kpi_and_chart",
        severity: "error",
        message: "target_rejection_pct cannot exceed max_rejection_pct.",
      });
    }

    const chart_type =
      rawKpi.chart_type === "trend" || rawKpi.chart_type === "summary_bar"
        ? rawKpi.chart_type
        : "pareto";

    normalized.auto_kpi_and_chart = {
      enabled: rawKpi.enabled !== false,
      target_rejection_pct: Number.isFinite(target)
        ? Math.min(100, Math.max(0, target))
        : 1,
      max_rejection_pct: Number.isFinite(maxPct)
        ? Math.min(100, Math.max(0, maxPct))
        : 2.5,
      chart_type,
      auto_hold_on_breach: rawKpi.auto_hold_on_breach !== false,
    };
  }

  // 6. photo_proof
  if (blocks_used.includes("photo_proof")) {
    const rawPhoto = isRecord(root.photo_proof) ? root.photo_proof : {};
    normalized.photo_proof = {
      require_actual_photo: rawPhoto.require_actual_photo !== false,
      master_sample_ref: cleanStr(rawPhoto.master_sample_ref, 120, "GS-001"),
      master_sample_photo_url: cleanStr(rawPhoto.master_sample_photo_url, 500),
      allow_annotation: rawPhoto.allow_annotation !== false,
    };
  }

  // 7. multi_product_switcher
  if (blocks_used.includes("multi_product_switcher")) {
    const rawMulti = isRecord(root.multi_product_switcher)
      ? root.multi_product_switcher
      : {};
    const rawProducts = Array.isArray(rawMulti.products)
      ? rawMulti.products
      : [];

    const products: ExtractedProductSpec[] = [];
    rawProducts.slice(0, 25).forEach((p, idx) => {
      if (!isRecord(p)) return;
      const product_name = cleanStr(p.product_name, 140);
      const part_no = cleanStr(p.part_no, 80);
      if (!product_name) {
        issues.push({
          block: "multi_product_switcher",
          field: `multi_product_switcher.products[${idx}].product_name`,
          severity: "error",
          message: `Product ${idx + 1} is missing product_name.`,
        });
        return;
      }

      const prodWeightTol = cleanStr(p.weight_tolerance, 40);
      if (prodWeightTol) {
        const check = validateToleranceExpression(prodWeightTol);
        if (!check.valid) {
          issues.push({
            block: "multi_product_switcher",
            field: `multi_product_switcher.products[${idx}].weight_tolerance`,
            severity: "error",
            message: check.reason || "Invalid product weight_tolerance.",
          });
        }
      }

      products.push({
        product_name,
        part_no: part_no || `PT-${String(idx + 1).padStart(3, "0")}`,
        ...(cleanStr(p.material_grade, 120)
          ? { material_grade: cleanStr(p.material_grade, 120) }
          : {}),
        ...(cleanStr(p.colour_masterbatch, 120)
          ? { colour_masterbatch: cleanStr(p.colour_masterbatch, 120) }
          : {}),
        ...(cleanStr(p.std_weight_g, 40)
          ? { std_weight_g: cleanStr(p.std_weight_g, 40) }
          : {}),
        ...(prodWeightTol ? { weight_tolerance: prodWeightTol } : {}),
        ...(cleanStr(p.cavity_nos, 60)
          ? { cavity_nos: cleanStr(p.cavity_nos, 60) }
          : {}),
        ...(cleanStr(p.drawing_revision, 40)
          ? { drawing_revision: cleanStr(p.drawing_revision, 40) }
          : {}),
      });
    });

    if (products.length === 0) {
      issues.push({
        block: "multi_product_switcher",
        field: "multi_product_switcher.products",
        severity: "warning",
        message:
          "multi_product_switcher enabled without initial products; operator will add/select products in Studio.",
      });
    }

    normalized.multi_product_switcher = {
      machine_mode: rawMulti.machine_mode !== false,
      active_product_id:
        typeof rawMulti.active_product_id === "string"
          ? rawMulti.active_product_id
          : null,
      products,
    };
  }

  // 8. approval_and_reports (including Buyer PDF redaction rules)
  if (blocks_used.includes("approval_and_reports")) {
    const rawApproval = isRecord(root.approval_and_reports)
      ? root.approval_and_reports
      : {};
    const report_mode: ReportMode =
      rawApproval.report_mode === "buyer" || rawApproval.report_mode === "dual"
        ? rawApproval.report_mode
        : "internal";
    const buyer_pdf_enabled =
      rawApproval.buyer_pdf_enabled === true ||
      report_mode === "buyer" ||
      report_mode === "dual";

    const rawRedacted = Array.isArray(rawApproval.buyer_pdf_redacted_fields)
      ? rawApproval.buyer_pdf_redacted_fields
          .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
          .map((f) => f.trim())
      : [];

    if (buyer_pdf_enabled && rawRedacted.length === 0) {
      issues.push({
        block: "approval_and_reports",
        field: "approval_and_reports.buyer_pdf_redacted_fields",
        severity: "error",
        message:
          "Buyer PDF is enabled, so buyer_pdf_redacted_fields must specify internal fields to redact (e.g. internal_rejection_cost, operator_pin, internal_notes).",
      });
    }

    const approver_roles = Array.isArray(rawApproval.approver_roles)
      ? rawApproval.approver_roles
          .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
          .map((r) => r.trim())
      : ["Inspector", "QA Supervisor"];

    const manager_whatsapp = cleanStr(rawApproval.manager_whatsapp, 32);

    normalized.approval_and_reports = {
      two_tier_approval: Boolean(rawApproval.two_tier_approval),
      approver_roles:
        approver_roles.length > 0
          ? approver_roles
          : ["Inspector", "QA Supervisor"],
      report_mode,
      buyer_pdf_enabled,
      buyer_pdf_redacted_fields:
        rawRedacted.length > 0
          ? Array.from(new Set(rawRedacted))
          : buyer_pdf_enabled
            ? [...SENSITIVE_INTERNAL_REDACTION_DEFAULTS]
            : [],
      ...(manager_whatsapp ? { manager_whatsapp } : {}),
    };
  }

  // 9. custom_schedule
  if (blocks_used.includes("custom_schedule")) {
    const rawSched = isRecord(root.custom_schedule) ? root.custom_schedule : {};
    const inspection_schedule = normalizeScheduleValue(
      rawSched.inspection_schedule,
    );
    let custom_interval_hours: number | undefined;

    if (inspection_schedule === "custom") {
      const rawHours =
        rawSched.inspection_schedule === "every_2h" &&
        rawSched.custom_interval_hours === undefined
          ? 2
          : rawSched.custom_interval_hours;
      const parsedHours = Number(rawHours);
      if (
        !Number.isFinite(parsedHours) ||
        parsedHours < 0.5 ||
        parsedHours > 720
      ) {
        issues.push({
          block: "custom_schedule",
          field: "custom_schedule.custom_interval_hours",
          severity: "error",
          message:
            "custom_schedule with inspection_schedule='custom' requires custom_interval_hours between 0.5 and 720.",
        });
      } else {
        custom_interval_hours = Math.round(parsedHours * 100) / 100;
      }
    }

    normalized.custom_schedule = {
      inspection_schedule,
      ...(custom_interval_hours !== undefined ? { custom_interval_hours } : {}),
      shift_aware: rawSched.shift_aware === true,
    };
  }

  // Optional ipqc_specs pass-through
  if (isRecord(root.ipqc_specs)) {
    const s = root.ipqc_specs;
    const specs: Partial<IpqcProductSpecs> = {};
    const stringKeys: (keyof IpqcProductSpecs)[] = [
      "company_name",
      "product_name_part_no",
      "material_grade",
      "colour_masterbatch",
      "machine_type_tonnage",
      "machine_mould_no",
      "std_weight_g",
      "weight_tolerance",
      "cavity_nos",
      "drawing_revision",
      "inspection_frequency",
      "master_sample_photo_url",
      "master_sample_ref",
    ];
    for (const key of stringKeys) {
      const val = cleanStr(s[key], 200);
      if (val) specs[key] = val;
    }
    if (specs.weight_tolerance) {
      const check = validateToleranceExpression(specs.weight_tolerance);
      if (!check.valid) {
        issues.push({
          block: "measurement_grid",
          field: "ipqc_specs.weight_tolerance",
          severity: "error",
          message: check.reason || "Invalid ipqc_specs.weight_tolerance.",
        });
      }
    }
    normalized.ipqc_specs = specs;
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return {
    valid: errors.length === 0,
    issues,
    errors,
    warnings,
    normalized,
  };
}

/**
 * Converts a validated `WorkflowConfigPayload` into `qr_codes.config_json`
 * compatible with existing QR Scanner, Studio, IPQC, and Schedule contracts.
 */
export function buildQrConfigJsonFromWorkflow(
  payload: WorkflowConfigPayload,
): Json {
  const checklist: VideoSopChecklistItem[] = (
    payload.simple_checklist ?? []
  ).map((item) => ({
    label: item.label,
    required: item.required,
  }));

  const config: Record<string, Json> = {
    checklist: checklist as unknown as Json,
    blocks_used: payload.blocks_used as unknown as Json,
    languages: payload.languages as unknown as Json,
  };

  if (payload.description) {
    config.summary = payload.description;
  }
  if (payload.folder && payload.folder.toLowerCase() !== "unassigned") {
    config.folder = payload.folder;
  }

  // Schedule contract: InspectionSchedule + custom_interval_hours
  if (payload.custom_schedule) {
    if (payload.custom_schedule.inspection_schedule !== "none") {
      config.inspection_schedule = payload.custom_schedule.inspection_schedule;
    }
    if (
      payload.custom_schedule.inspection_schedule === "custom" &&
      typeof payload.custom_schedule.custom_interval_hours === "number"
    ) {
      config.custom_interval_hours =
        payload.custom_schedule.custom_interval_hours;
    }
    if (payload.custom_schedule.shift_aware) {
      config.shift_aware = true;
    }
  }

  // Approval & WhatsApp contract
  if (payload.approval_and_reports) {
    if (payload.approval_and_reports.manager_whatsapp) {
      config.manager_whatsapp = payload.approval_and_reports.manager_whatsapp;
    }
    config.approval_and_reports = payload.approval_and_reports as unknown as Json;
  }

  // QC / IPQC blocks
  const usesIpqcBlocks =
    payload.blocks_used.includes("defect_counter_matrix") ||
    payload.blocks_used.includes("measurement_grid") ||
    payload.blocks_used.includes("multi_product_switcher");

  if (usesIpqcBlocks) {
    config.qc_mode = "ipqc";

    const specs: Record<string, Json> = {
      ...(payload.ipqc_specs ?? {}),
    };
    if (payload.measurement_grid?.std_weight_g && !specs.std_weight_g) {
      specs.std_weight_g = payload.measurement_grid.std_weight_g;
    }
    if (
      payload.measurement_grid?.weight_tolerance &&
      !specs.weight_tolerance
    ) {
      specs.weight_tolerance = payload.measurement_grid.weight_tolerance;
    }
    if (payload.photo_proof?.master_sample_ref && !specs.master_sample_ref) {
      specs.master_sample_ref = payload.photo_proof.master_sample_ref;
    }
    if (
      payload.photo_proof?.master_sample_photo_url &&
      !specs.master_sample_photo_url
    ) {
      specs.master_sample_photo_url =
        payload.photo_proof.master_sample_photo_url;
    }
    if (Object.keys(specs).length > 0) {
      config.ipqc_specs = specs as Json;
    }

    if (payload.measurement_grid) {
      config.ipqc_dimensions = payload.measurement_grid
        .dimensions as unknown as Json;
      config.ipqc_fitments = payload.measurement_grid
        .fitments as unknown as Json;
    }

    if (payload.defect_counter_matrix) {
      config.ipqc_visual_defects = payload.defect_counter_matrix
        .defects as unknown as Json;
    }
  }

  // Multi-product machine mode contract
  if (payload.multi_product_switcher) {
    config.ipqc = {
      machine_mode: payload.multi_product_switcher.machine_mode,
      active_product_id: payload.multi_product_switcher.active_product_id,
    };
  }

  if (payload.auto_kpi_and_chart) {
    config.auto_kpi_and_chart = payload.auto_kpi_and_chart as unknown as Json;
  }

  if (payload.photo_proof) {
    config.photo_proof = payload.photo_proof as unknown as Json;
  }

  // Structured block metadata for Studio / Scanner
  config.workflow_blocks = {
    blocks_used: payload.blocks_used,
    ...(payload.defect_counter_matrix
      ? { defect_counter_matrix: payload.defect_counter_matrix }
      : {}),
    ...(payload.measurement_grid
      ? { measurement_grid: payload.measurement_grid }
      : {}),
    ...(payload.auto_kpi_and_chart
      ? { auto_kpi_and_chart: payload.auto_kpi_and_chart }
      : {}),
    ...(payload.photo_proof ? { photo_proof: payload.photo_proof } : {}),
    ...(payload.approval_and_reports
      ? { approval_and_reports: payload.approval_and_reports }
      : {}),
    ...(payload.custom_schedule
      ? { custom_schedule: payload.custom_schedule }
      : {}),
  } as unknown as Json;

  return config;
}

/**
 * Converts validated `sop_steps` into `VideoSopStep[]` for `persistAiQrRecord`.
 */
export function toVideoSopSteps(
  steps: SopStepBlockItem[] | undefined,
): VideoSopStep[] {
  if (!steps || steps.length === 0) return [];
  return steps.map((s) => ({
    step_number: s.step_number,
    timestamp_sec: s.timestamp_sec ?? 0,
    title: s.title,
    description: s.description,
    translations_json: s.translations_json,
  }));
}

/**
 * Gemini structured output Schema for Stage 2 & Stage 3 self-repair.
 */
export const WORKFLOW_PAYLOAD_GEMINI_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    category: { type: Type.STRING },
    qr_type: { type: Type.STRING, enum: ["video_sop", "paper_form"] },
    folder: { type: Type.STRING },
    languages: { type: Type.ARRAY, items: { type: Type.STRING } },
    blocks_used: {
      type: Type.ARRAY,
      items: { type: Type.STRING, enum: [...WORKFLOW_BLOCK_IDS] },
    },
    sop_steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step_number: { type: Type.INTEGER },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          is_critical: { type: Type.BOOLEAN },
          translations_json: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                language: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
              },
              required: ["language", "title", "description"],
            },
          },
        },
        required: ["step_number", "title", "description", "is_critical"],
      },
    },
    simple_checklist: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          required: { type: Type.BOOLEAN },
        },
        required: ["label", "required"],
      },
    },
    defect_counter_matrix: {
      type: Type.OBJECT,
      properties: {
        defects: { type: Type.ARRAY, items: { type: Type.STRING } },
        allow_other: { type: Type.BOOLEAN },
        track_affected_pcs: { type: Type.BOOLEAN },
      },
      required: ["defects"],
    },
    measurement_grid: {
      type: Type.OBJECT,
      properties: {
        dimensions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              drawing_ref: { type: Type.STRING },
              nominal_tol_mm: { type: Type.STRING },
              instrument_gauge_id: { type: Type.STRING },
            },
            required: ["drawing_ref", "nominal_tol_mm", "instrument_gauge_id"],
          },
        },
        fitments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              check_fixture_id: { type: Type.STRING },
              acceptance_criteria: { type: Type.STRING },
            },
            required: ["check_fixture_id", "acceptance_criteria"],
          },
        },
        sample_columns: { type: Type.INTEGER },
        std_weight_g: { type: Type.STRING },
        weight_tolerance: { type: Type.STRING },
      },
    },
    auto_kpi_and_chart: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN },
        target_rejection_pct: { type: Type.NUMBER },
        max_rejection_pct: { type: Type.NUMBER },
        chart_type: {
          type: Type.STRING,
          enum: ["pareto", "trend", "summary_bar"],
        },
        auto_hold_on_breach: { type: Type.BOOLEAN },
      },
    },
    photo_proof: {
      type: Type.OBJECT,
      properties: {
        require_actual_photo: { type: Type.BOOLEAN },
        master_sample_ref: { type: Type.STRING },
        master_sample_photo_url: { type: Type.STRING },
        allow_annotation: { type: Type.BOOLEAN },
      },
    },
    multi_product_switcher: {
      type: Type.OBJECT,
      properties: {
        machine_mode: { type: Type.BOOLEAN },
        products: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              product_name: { type: Type.STRING },
              part_no: { type: Type.STRING },
              material_grade: { type: Type.STRING },
              colour_masterbatch: { type: Type.STRING },
              std_weight_g: { type: Type.STRING },
              weight_tolerance: { type: Type.STRING },
              cavity_nos: { type: Type.STRING },
              drawing_revision: { type: Type.STRING },
            },
            required: ["product_name", "part_no"],
          },
        },
      },
    },
    approval_and_reports: {
      type: Type.OBJECT,
      properties: {
        two_tier_approval: { type: Type.BOOLEAN },
        approver_roles: { type: Type.ARRAY, items: { type: Type.STRING } },
        report_mode: { type: Type.STRING, enum: ["internal", "buyer", "dual"] },
        buyer_pdf_enabled: { type: Type.BOOLEAN },
        buyer_pdf_redacted_fields: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        manager_whatsapp: { type: Type.STRING },
      },
    },
    custom_schedule: {
      type: Type.OBJECT,
      properties: {
        inspection_schedule: {
          type: Type.STRING,
          enum: ["none", "daily", "weekly", "monthly", "custom"],
        },
        custom_interval_hours: { type: Type.NUMBER },
        shift_aware: { type: Type.BOOLEAN },
      },
    },
    ipqc_specs: {
      type: Type.OBJECT,
      properties: {
        company_name: { type: Type.STRING },
        product_name_part_no: { type: Type.STRING },
        material_grade: { type: Type.STRING },
        colour_masterbatch: { type: Type.STRING },
        machine_type_tonnage: { type: Type.STRING },
        machine_mould_no: { type: Type.STRING },
        std_weight_g: { type: Type.STRING },
        weight_tolerance: { type: Type.STRING },
        cavity_nos: { type: Type.STRING },
        drawing_revision: { type: Type.STRING },
        inspection_frequency: { type: Type.STRING },
        master_sample_ref: { type: Type.STRING },
      },
    },
  },
  required: ["title", "description", "category", "qr_type", "blocks_used"],
};

/**
 * Normalizes Gemini's array-encoded `translations_json` (if Gemini returned an array of
 * `{ language, title, description }` per `WORKFLOW_PAYLOAD_GEMINI_SCHEMA`) into a Record.
 */
export function normalizeGeminiWorkflowRaw(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const clone: Record<string, unknown> = { ...raw };

  if (Array.isArray(clone.sop_steps)) {
    clone.sop_steps = clone.sop_steps.map((step) => {
      if (!isRecord(step)) return step;
      const stepClone = { ...step };
      if (Array.isArray(stepClone.translations_json)) {
        const record: Record<string, StepTranslation> = {};
        for (const tr of stepClone.translations_json) {
          if (!isRecord(tr)) continue;
          const lang = cleanStr(tr.language, 40);
          const title = cleanStr(tr.title, 180);
          const description = cleanStr(tr.description, 1000);
          if (lang && title) {
            record[lang] = { title, description };
          }
        }
        stepClone.translations_json = record;
      }
      return stepClone;
    });
  }

  return clone;
}
