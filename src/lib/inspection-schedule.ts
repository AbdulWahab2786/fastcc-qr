import type { Json } from "@/types/database";
import type { QrCodeRow } from "@/types/qr";

export type InspectionSchedule =
  | "none"
  | "every_2h"
  | "daily"
  | "weekly"
  | "monthly";

export interface InspectionScheduleOption {
  value: InspectionSchedule;
  label: string;
  shortLabel: string;
}

export const INSPECTION_SCHEDULE_OPTIONS: readonly InspectionScheduleOption[] = [
  { value: "none", label: "None", shortLabel: "None" },
  { value: "every_2h", label: "Every 2 Hours (IPQC)", shortLabel: "Every 2h" },
  { value: "daily", label: "Daily (Every 24h)", shortLabel: "Daily" },
  { value: "weekly", label: "Weekly (Every 7d)", shortLabel: "Weekly" },
  { value: "monthly", label: "Monthly (Every 30d)", shortLabel: "Monthly" },
];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60 * 1000;

const SCHEDULE_THRESHOLDS_MS: Record<
  Exclude<InspectionSchedule, "none">,
  number
> = {
  every_2h: 2 * HOUR_MS,
  daily: DAY_MS,
  weekly: 7 * DAY_MS,
  monthly: 30 * DAY_MS,
};

const SCHEDULE_SHORT_LABELS: Record<InspectionSchedule, string> = {
  none: "None",
  every_2h: "Every 2h",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

export interface ScheduleStatus {
  schedule: InspectionSchedule;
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

/** Normalizes any unknown input to a valid `InspectionSchedule` value. */
export function normalizeInspectionSchedule(value: unknown): InspectionSchedule {
  if (
    value === "every_2h" ||
    value === "daily" ||
    value === "weekly" ||
    value === "monthly" ||
    value === "none"
  ) {
    return value;
  }
  return "none";
}

/** Safely reads `config_json.inspection_schedule`, defaulting to `'none'`. */
export function getQrSchedule(
  qr: Pick<QrCodeRow, "config_json">,
): InspectionSchedule {
  if (!isJsonObject(qr.config_json)) return "none";
  return normalizeInspectionSchedule(qr.config_json.inspection_schedule);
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
  const schedule = getQrSchedule(qr);
  const scheduleLabel = SCHEDULE_SHORT_LABELS[schedule];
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
      isOverdue: false,
      isPaused: true,
      label: "Paused",
      scheduleLabel,
    };
  }

  const thresholdMs = SCHEDULE_THRESHOLDS_MS[schedule];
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
    isOverdue,
    isPaused: false,
    label: isOverdue
      ? formatOverdueDuration(elapsedMs - thresholdMs)
      : formatRemainingDuration(thresholdMs - elapsedMs),
    scheduleLabel,
  };
}
