import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getQrSchedule,
  getScheduleStatus,
  isProductionPaused,
  normalizeInspectionSchedule,
} from "@/lib/inspection-schedule";
import {
  calculateIpqcSummary,
  DEFAULT_VISUAL_DEFECTS,
  extractIpqcConfig,
  isIpqcConfig,
} from "@/lib/ipqc-schema";
import type { Json } from "@/types/database";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

describe("IPQC Sprint 1 — Custom & Legacy 2-Hourly Schedule & Production Pause", () => {
  it("normalizes legacy every_2h to custom and existing schedules cleanly", () => {
    assert.equal(normalizeInspectionSchedule("every_2h"), "custom");
    assert.equal(normalizeInspectionSchedule("custom"), "custom");
    assert.equal(normalizeInspectionSchedule("daily"), "daily");
    assert.equal(normalizeInspectionSchedule("weekly"), "weekly");
    assert.equal(normalizeInspectionSchedule("monthly"), "monthly");
    assert.equal(normalizeInspectionSchedule("none"), "none");
    assert.equal(normalizeInspectionSchedule("unknown"), "none");
  });

  it("computes Due in 45m and Overdue by 20m for legacy every_2h (custom 2h)", () => {
    const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
    const createdIso = new Date(nowMs - 5 * HOUR_MS).toISOString();

    const dueIn45 = getScheduleStatus(
      {
        config_json: { inspection_schedule: "every_2h" },
        last_inspected_at: new Date(nowMs - 75 * MINUTE_MS).toISOString(),
        created_at: createdIso,
      },
      nowMs,
    );
    assert.equal(dueIn45.schedule, "custom");
    assert.equal(dueIn45.customIntervalHours, 2);
    assert.equal(dueIn45.isOverdue, false);
    assert.equal(dueIn45.isPaused, false);
    assert.equal(dueIn45.scheduleLabel, "Every 2h");
    assert.equal(dueIn45.label, "Due in 45m");

    const overdueBy20 = getScheduleStatus(
      {
        config_json: { inspection_schedule: "every_2h" },
        last_inspected_at: new Date(nowMs - 140 * MINUTE_MS).toISOString(),
        created_at: createdIso,
      },
      nowMs,
    );
    assert.equal(overdueBy20.schedule, "custom");
    assert.equal(overdueBy20.customIntervalHours, 2);
    assert.equal(overdueBy20.isOverdue, true);
    assert.equal(overdueBy20.isPaused, false);
    assert.equal(overdueBy20.scheduleLabel, "Every 2h");
    assert.equal(overdueBy20.label, "Overdue by 20m");
  });

  it("suppresses overdue alerts when production_paused is true", () => {
    const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
    const staleIso = new Date(nowMs - 48 * HOUR_MS).toISOString();

    const pausedQr = {
      config_json: {
        inspection_schedule: "every_2h",
        production_paused: true,
      },
      last_inspected_at: staleIso,
      created_at: staleIso,
    };
    assert.equal(isProductionPaused(pausedQr), true);
    assert.equal(getQrSchedule(pausedQr), "custom");

    const status = getScheduleStatus(pausedQr, nowMs);
    assert.equal(status.schedule, "custom");
    assert.equal(status.customIntervalHours, 2);
    assert.equal(status.isOverdue, false);
    assert.equal(status.isPaused, true);
    assert.equal(status.label, "Paused");
    assert.equal(status.scheduleLabel, "Every 2h");

    const unpausedStatus = getScheduleStatus(
      {
        config_json: {
          inspection_schedule: "every_2h",
          production_paused: false,
        },
        last_inspected_at: staleIso,
        created_at: staleIso,
      },
      nowMs,
    );
    assert.equal(unpausedStatus.isOverdue, true);
    assert.equal(unpausedStatus.isPaused, false);
  });
});

describe("IPQC Sprint 1 — Schema & Summary Calculation", () => {
  it("contains all 12 standard visual defects", () => {
    assert.equal(DEFAULT_VISUAL_DEFECTS.length, 12);
    assert.equal(DEFAULT_VISUAL_DEFECTS[0], "Flash");
    assert.equal(DEFAULT_VISUAL_DEFECTS[11], "Other");
  });

  it("handles zero, negative, non-finite, and rejected > inspected inputs in calculateIpqcSummary", () => {
    assert.deepEqual(calculateIpqcSummary(0, 0), {
      inspectedPcs: 0,
      rejectedPcs: 0,
      acceptedPcs: 0,
      rejectionPct: 0,
    });
    assert.deepEqual(calculateIpqcSummary(0, 5), {
      inspectedPcs: 0,
      rejectedPcs: 0,
      acceptedPcs: 0,
      rejectionPct: 0,
    });
    assert.deepEqual(calculateIpqcSummary(-10, -3), {
      inspectedPcs: 0,
      rejectedPcs: 0,
      acceptedPcs: 0,
      rejectionPct: 0,
    });
    assert.deepEqual(calculateIpqcSummary(10, -4), {
      inspectedPcs: 10,
      rejectedPcs: 0,
      acceptedPcs: 10,
      rejectionPct: 0,
    });
    assert.deepEqual(calculateIpqcSummary(10, 15), {
      inspectedPcs: 10,
      rejectedPcs: 10,
      acceptedPcs: 0,
      rejectionPct: 100,
    });
    assert.deepEqual(calculateIpqcSummary(300, 7), {
      inspectedPcs: 300,
      rejectedPcs: 7,
      acceptedPcs: 293,
      rejectionPct: 2.33,
    });
    assert.deepEqual(calculateIpqcSummary(Number.NaN, Number.POSITIVE_INFINITY), {
      inspectedPcs: 0,
      rejectedPcs: 0,
      acceptedPcs: 0,
      rejectionPct: 0,
    });
  });

  it("detects and extracts IPQC config safely while leaving legacy configs non-IPQC", () => {
    assert.equal(isIpqcConfig({}), false);
    assert.equal(isIpqcConfig({ inspection_schedule: "daily" }), false);
    assert.equal(isIpqcConfig({ qc_mode: "ipqc" }), true);

    const parsed = extractIpqcConfig({
      qc_mode: "ipqc",
      ipqc_specs: {
        company_name: "Test Moulders",
        std_weight_g: "55.2",
      },
      ipqc_dimensions: [
        {
          drawing_ref: "Dim 1",
          nominal_tol_mm: "12.0 ± 0.1",
          instrument_gauge_id: "V-09",
        },
      ],
    } as unknown as Json);

    assert.equal(parsed.qc_mode, "ipqc");
    assert.equal(parsed.ipqc_specs.company_name, "Test Moulders");
    assert.equal(parsed.ipqc_specs.std_weight_g, "55.2");
    assert.equal(parsed.ipqc_specs.inspection_frequency, "Per Scheduled Interval");
    assert.equal(parsed.ipqc_dimensions.length, 1);
    assert.equal(parsed.ipqc_visual_defects.length, 12);
  });
});
