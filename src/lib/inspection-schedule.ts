import type { Json } from "@/types/database";
import type { QrCodeRow } from "@/types/qr";

export type InspectionSchedule =
  | "none"
  | "daily"
  | "weekly"
  | "monthly"
  | "custom";

export const MIN_CUSTOM_INTERVAL_HOURS = 1;
export const MAX_CUSTOM_INTERVAL_HOURS = 720;

export interface InspectionScheduleOption {
  value: InspectionSchedule;
  label: string;
  shortLabel: string;
}

export const INSPECTION_SCHEDULE_OPTIONS: readonly InspectionScheduleOption[] = [
  { value: "none", label: "None", shortLabel: "None" },
  { value: "daily", label: "Daily (Every 24h)", shortLabel: "Daily" },
  { value: "weekly", label: "Weekly (Every 7d)", shortLabel: "Weekly" },
  { value: "monthly", label: "Monthly (Every 30d)", shortLabel: "Monthly" },
  { value: "custom", label: "Custom Interval", shortLabel: "Custom" },
];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60 * 1000;

const SCHEDULE_THRESHOLDS_MS: Record<
  Exclude<InspectionSchedule, "none" | "custom">,
  number
> = {
  daily: DAY_MS,
  weekly: 7 * DAY_MS,
  monthly: 30 * DAY_MS,
};

const SCHEDULE_SHORT_LABELS: Record<
  Exclude<InspectionSchedule, "custom">,
  string
> = {
  none: "None",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

export interface ResolvedQrScheduleConfig {
  schedule: InspectionSchedule;
  custom_interval_hours?: number;
}

export interface ScheduleStatus {
  schedule: InspectionSchedule;
  customIntervalHours?: number;
  isOverdue: boolean;
  isPaused?: boolean;
  label: string;
  scheduleLabel: string;
}

function isJsonObject(
  value: Json | unknown,
): value is Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Normalizes a custom interval in hours to a positive integer in `1..720`,
 * returning `undefined` when the input is missing or invalid.
 */
export function normalizeCustomIntervalHours(
  value: unknown,
): number | undefined {
  let num: number | null = null;
  if (typeof value === "number") {
    num = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    num = Number(trimmed);
  }
  if (num === null || !Number.isFinite(num) || num <= 0) {
    return undefined;
  }
  return Math.min(
    MAX_CUSTOM_INTERVAL_HOURS,
    Math.max(MIN_CUSTOM_INTERVAL_HOURS, Math.round(num)),
  );
}

/**
 * Normalizes any unknown input to a valid `InspectionSchedule` value.
 * Legacy `'every_2h'` values map to `'custom'`.
 */
export function normalizeInspectionSchedule(value: unknown): InspectionSchedule {
  if (value === "every_2h") {
    return "custom";
  }
  if (
    value === "daily" ||
    value === "weekly" ||
    value === "monthly" ||
    value === "custom" ||
    value === "none"
  ) {
    return value;
  }
  return "none";
}

/**
 * Resolves `config_json.inspection_schedule` and `config_json.custom_interval_hours`,
 * normalizing legacy `'every_2h'` rows to `{ schedule: 'custom', custom_interval_hours: 2 }`.
 */
export function resolveQrScheduleConfig(
  configJson: Json | unknown,
): ResolvedQrScheduleConfig {
  if (!isJsonObject(configJson)) {
    return { schedule: "none" };
  }
  const rawSchedule = configJson.inspection_schedule;
  if (rawSchedule === "every_2h") {
    return {
      schedule: "custom",
      custom_interval_hours:
        normalizeCustomIntervalHours(configJson.custom_interval_hours) ?? 2,
    };
  }
  const schedule = normalizeInspectionSchedule(rawSchedule);
  if (schedule === "custom") {
    return {
      schedule: "custom",
      custom_interval_hours: normalizeCustomIntervalHours(
        configJson.custom_interval_hours,
      ),
    };
  }
  return { schedule };
}

/** Safely reads `config_json.inspection_schedule`, defaulting to `'none'`. */
export function getQrSchedule(
  qr: Pick<QrCodeRow, "config_json">,
): InspectionSchedule {
  return resolveQrScheduleConfig(qr.config_json).schedule;
}

/** Safely reads `config_json.custom_interval_hours` (with legacy `'every_2h'` -> `2`). */
export function getQrCustomIntervalHours(
  qr: Pick<QrCodeRow, "config_json">,
): number | undefined {
  return resolveQrScheduleConfig(qr.config_json).custom_interval_hours;
}

/** Safely reads `config_json.production_paused`, defaulting to `false`. */
export function isProductionPaused(
  qr: Pick<QrCodeRow, "config_json">,
): boolean {
  if (!isJsonObject(qr.config_json)) return false;
  return qr.config_json.production_paused === true;
}

function formatOverdueDuration(overdueMs: number): string {
  if (overdueMs >= DAY_MS) {
    const days = Math.max(1, Math.floor(overdueMs / DAY_MS));
    return `Overdue by ${days}d`;
  }
  if (overdueMs >= HOUR_MS) {
    const hours = Math.max(1, Math.floor(overdueMs / HOUR_MS));
    return `Overdue by ${hours}h`;
  }
  const minutes = Math.max(1, Math.floor(overdueMs / MINUTE_MS));
  return `Overdue by ${minutes}m`;
}

function formatRemainingDuration(remainingMs: number): string {
  if (remainingMs >= DAY_MS) {
    return "On track";
  }
  if (remainingMs >= HOUR_MS) {
    const hours = Math.max(1, Math.ceil(remainingMs / HOUR_MS));
    return `Due in ${hours}h`;
  }
  if (remainingMs > 0) {
    const minutes = Math.max(1, Math.ceil(remainingMs / MINUTE_MS));
    return `Due in ${minutes}m`;
  }
  return "Due now";
}

/**
 * Evaluates whether an asset's inspection schedule is overdue relative to
 * `last_inspected_at` (falling back to `created_at` when never inspected).
 */
export function getScheduleStatus(
  qr: Pick<QrCodeRow, "config_json" | "last_inspected_at" | "created_at">,
  nowMs = Date.now(),
): ScheduleStatus {
  const { schedule, custom_interval_hours } = resolveQrScheduleConfig(
    qr.config_json,
  );
  const effectiveCustomHours =
    schedule === "custom" ? (custom_interval_hours ?? 24) : undefined;
  const scheduleLabel =
    schedule === "custom"
      ? `Every ${effectiveCustomHours}h`
      : SCHEDULE_SHORT_LABELS[schedule];
  const paused = isProductionPaused(qr);

  if (schedule === "none") {
    return {
      schedule: "none",
      isOverdue: false,
      isPaused: false,
      label: "No schedule",
      scheduleLabel,
    };
  }

  if (paused) {
    return {
      schedule,
      ...(effectiveCustomHours !== undefined
        ? { customIntervalHours: effectiveCustomHours }
        : {}),
      isOverdue: false,
      isPaused: true,
      label: "Paused",
      scheduleLabel,
    };
  }

  const thresholdMs =
    schedule === "custom"
      ? (effectiveCustomHours ?? 24) * HOUR_MS
      : SCHEDULE_THRESHOLDS_MS[schedule];
  const lastInspectedMs = qr.last_inspected_at
    ? Date.parse(qr.last_inspected_at)
    : Number.NaN;
  const createdMs = Date.parse(qr.created_at);
  const baseMs = Number.isFinite(lastInspectedMs)
    ? lastInspectedMs
    : Number.isFinite(createdMs)
      ? createdMs
      : nowMs;

  const elapsedMs = nowMs - baseMs;
  const isOverdue = elapsedMs > thresholdMs;

  return {
    schedule,
    ...(effectiveCustomHours !== undefined
      ? { customIntervalHours: effectiveCustomHours }
      : {}),
    isOverdue,
    isPaused: false,
    label: isOverdue
      ? formatOverdueDuration(elapsedMs - thresholdMs)
      : formatRemainingDuration(thresholdMs - elapsedMs),
    scheduleLabel,
  };
}
