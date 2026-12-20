import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getQrCustomIntervalHours,
  getQrSchedule,
  getScheduleStatus,
  normalizeCustomIntervalHours,
  normalizeInspectionSchedule,
  resolveQrScheduleConfig,
} from "@/lib/inspection-schedule";
import {
  DEFAULT_IPQC_DIMENSIONS,
  DEFAULT_IPQC_FITMENTS,
  resolveActiveProductContext,
  type IpqcProductLibraryItem,
} from "@/lib/ipqc-schema";
import {
  buildQrConfigJsonFromWorkflow,
  validateToleranceExpression,
  validateWorkflowPayload,
} from "@/lib/ai/workflow-blocks";
import { applyDeterministicFallbacks } from "@/lib/ai/workflow-agent";
import {
  exportCustomerIpqcPdf,
  exportInternalIpqcPdf,
} from "@/lib/ipqc-report-pdf";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

function makeMachineQr(): QrCodeRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    short_code: "imm-01-multi",
    user_id: "22222222-2222-4222-8222-222222222222",
    title: "IMM-01 — Multi-Product Press",
    description: "IPQC Machine QR",
    category: "Injection Moulding IPQC",
    type: "sop",
    config_json: {
      qc_mode: "ipqc",
      inspection_schedule: "custom",
      custom_interval_hours: 4,
      ipqc: {
        machine_mode: true,
        active_product_id: "prod-chair",
      },
      ipqc_specs: {
        company_name: "Apex Precision Moulders Pvt Ltd",
        product_name_part_no: "Chair Frame — CF-100",
        material_grade: "PP Copolymer",
        colour_masterbatch: "Charcoal 2%",
        machine_type_tonnage: "IMM 250T",
        machine_mould_no: "IMM-01 / MLD-CHAIR",
        std_weight_g: "320.0",
        weight_tolerance: "± 2.0 g",
        cavity_nos: "1 - 2",
        drawing_revision: "Rev B",
        inspection_frequency: "Every 4 Hours",
        master_sample_photo_url: "https://example.com/chair-master.jpg",
        master_sample_ref: "MS-CHAIR-100",
      },
      ipqc_dimensions: [
        {
          drawing_ref: "Chair Seat Width",
          nominal_tol_mm: "410.0 ± 1.0",
          instrument_gauge_id: "VG-10",
        },
      ],
      ipqc_fitments: [
        {
          check_fixture_id: "GF-CHAIR-01",
          acceptance_criteria: "Leg socket snap fit",
        },
      ],
    },
    show_watermark: false,
    scan_count: 5,
    last_scanned_at: null,
    last_scanned_by: null,
    current_status: "ok",
    last_inspected_at: "2026-12-20T04:00:00.000Z",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-20T04:00:00.000Z",
  };
}

function makeProductLibrary(): IpqcProductLibraryItem[] {
  return [
    {
      id: "prod-chair",
      name: "Chair Frame",
      part_no: "CF-100",
      client_name: "Apex Precision Moulders Pvt Ltd",
      master_sample_photo_url: "https://example.com/chair-master.jpg",
      master_sample_ref: "MS-CHAIR-100",
      specs_json: {
        product_name_part_no: "Chair Frame — CF-100",
        material_grade: "PP Copolymer",
        std_weight_g: "320.0",
        weight_tolerance: "± 2.0 g",
        master_sample_photo_url: "https://example.com/chair-master.jpg",
        master_sample_ref: "MS-CHAIR-100",
      },
      dimensions_json: [
        {
          drawing_ref: "Chair Seat Width",
          nominal_tol_mm: "410.0 ± 1.0",
          instrument_gauge_id: "VG-10",
        },
      ],
      fitment_json: [
        {
          check_fixture_id: "GF-CHAIR-01",
          acceptance_criteria: "Leg socket snap fit",
        },
      ],
    },
    {
      id: "prod-bottle",
      name: "HDPE Bottle 1L",
      part_no: "HB-1000",
      client_name: "PurePack Consumer Goods",
      master_sample_photo_url: "https://example.com/bottle-master.jpg",
      master_sample_ref: "MS-BOTTLE-1L",
      specs_json: {
        product_name_part_no: "HDPE Bottle 1L — HB-1000",
        material_grade: "HDPE Blow Grade",
        colour_masterbatch: "Natural White",
        std_weight_g: "42.5",
        weight_tolerance: "± 0.5 g",
        cavity_nos: "1 - 4",
        drawing_revision: "Rev D",
        master_sample_photo_url: "https://example.com/bottle-master.jpg",
        master_sample_ref: "MS-BOTTLE-1L",
      },
      dimensions_json: [
        {
          drawing_ref: "Neck Thread OD",
          nominal_tol_mm: "28.00 ± 0.10",
          instrument_gauge_id: "MIC-04",
        },
      ],
      fitment_json: [
        {
          check_fixture_id: "CAP-GO-NOGO",
          acceptance_criteria: "28mm cap torque & leak-free",
        },
      ],
    },
  ];
}

describe("Switch & Agent — Custom Schedule Math & Legacy Fallback", () => {
  it("resolves none, daily, custom hours (1..720), and legacy every_2h -> custom 2h", () => {
    assert.deepEqual(resolveQrScheduleConfig({ inspection_schedule: "none" }), {
      schedule: "none",
    });
    assert.deepEqual(resolveQrScheduleConfig({ inspection_schedule: "daily" }), {
      schedule: "daily",
    });
    assert.deepEqual(
      resolveQrScheduleConfig({
        inspection_schedule: "custom",
        custom_interval_hours: 6,
      }),
      {
        schedule: "custom",
        custom_interval_hours: 6,
      },
    );
    assert.deepEqual(
      resolveQrScheduleConfig({ inspection_schedule: "every_2h" }),
      {
        schedule: "custom",
        custom_interval_hours: 2,
      },
    );
    assert.equal(normalizeInspectionSchedule("every_2h"), "custom");
    assert.equal(normalizeCustomIntervalHours("0"), undefined);
    assert.equal(normalizeCustomIntervalHours("900"), 720);
    assert.equal(normalizeCustomIntervalHours(4.6), 5);
  });

  it("computes custom interval due/overdue labels and honours production_paused", () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const createdIso = new Date(nowMs - 24 * HOUR_MS).toISOString();

    const custom4hDue = getScheduleStatus(
      {
        config_json: { inspection_schedule: "custom", custom_interval_hours: 4 },
        last_inspected_at: new Date(nowMs - 3 * HOUR_MS).toISOString(),
        created_at: createdIso,
      },
      nowMs,
    );
    assert.equal(custom4hDue.schedule, "custom");
    assert.equal(custom4hDue.customIntervalHours, 4);
    assert.equal(custom4hDue.scheduleLabel, "Every 4h");
    assert.equal(custom4hDue.isOverdue, false);
    assert.equal(custom4hDue.label, "Due in 1h");

    const custom4hOverdue = getScheduleStatus(
      {
        config_json: { inspection_schedule: "custom", custom_interval_hours: 4 },
        last_inspected_at: new Date(nowMs - 5 * HOUR_MS).toISOString(),
        created_at: createdIso,
      },
      nowMs,
    );
    assert.equal(custom4hOverdue.isOverdue, true);
    assert.equal(custom4hOverdue.label, "Overdue by 1h");

    const paused = getScheduleStatus(
      {
        config_json: {
          inspection_schedule: "custom",
          custom_interval_hours: 4,
          production_paused: true,
        },
        last_inspected_at: new Date(nowMs - 10 * HOUR_MS).toISOString(),
        created_at: createdIso,
      },
      nowMs,
    );
    assert.equal(paused.isPaused, true);
    assert.equal(paused.isOverdue, false);
    assert.equal(paused.label, "Paused");
    assert.equal(getQrSchedule({ config_json: { inspection_schedule: "every_2h" } }), "custom");
    assert.equal(getQrCustomIntervalHours({ config_json: { inspection_schedule: "every_2h" } }), 2);
  });
});

describe("Switch & Agent — resolveActiveProductContext", () => {
  it("switches specs, dimensions, fitments, and master photo when selecting a saved product", () => {
    const qr = makeMachineQr();
    const library = makeProductLibrary();

    const bottleCtx = resolveActiveProductContext(
      qr.config_json,
      library,
      "prod-bottle",
    );
    assert.equal(bottleCtx.mode, "library");
    assert.equal(bottleCtx.product_id, "prod-bottle");
    assert.equal(bottleCtx.product_name, "HDPE Bottle 1L");
    assert.equal(
      bottleCtx.ipqc_specs.master_sample_photo_url,
      "https://example.com/bottle-master.jpg",
    );
    assert.equal(bottleCtx.ipqc_specs.master_sample_ref, "MS-BOTTLE-1L");
    assert.equal(bottleCtx.ipqc_specs.std_weight_g, "42.5");
    assert.equal(bottleCtx.ipqc_dimensions[0]?.drawing_ref, "Neck Thread OD");
    assert.equal(bottleCtx.ipqc_fitments[0]?.check_fixture_id, "CAP-GO-NOGO");
  });

  it("strictly clears old master photo, ref, dimensions, and fitments in custom product mode", () => {
    const qr = makeMachineQr();
    const library = makeProductLibrary();

    const customCtx = resolveActiveProductContext(
      qr.config_json,
      library,
      null,
      {
        name: "Custom Valve Cap",
        part_no: "VC-99",
        material_grade: "Nylon 66",
        std_weight_g: "12.4",
        weight_tolerance: "± 0.2 g",
      },
    );
    assert.equal(customCtx.mode, "custom");
    assert.equal(customCtx.product_id, null);
    assert.equal(customCtx.product_name, "Custom Valve Cap");
    assert.equal(customCtx.ipqc_specs.product_name_part_no, "Custom Valve Cap — VC-99");
    assert.equal(customCtx.ipqc_specs.master_sample_photo_url, "");
    assert.equal(customCtx.ipqc_specs.master_sample_ref, "");
    assert.deepEqual(customCtx.ipqc_dimensions, []);
    assert.deepEqual(customCtx.ipqc_fitments, []);
    assert.notEqual(DEFAULT_IPQC_DIMENSIONS.length, 0);
    assert.notEqual(DEFAULT_IPQC_FITMENTS.length, 0);
  });
});

describe("Switch & Agent — Workflow Block Validator & Redaction Guards", () => {
  it("catches invalid schemas, NaN/negative tolerances, and buyer redaction leaks", () => {
    assert.equal(validateToleranceExpression("48.0 ± NaN").valid, false);
    assert.equal(validateToleranceExpression("48.0 ± -0.5").valid, false);
    assert.equal(validateToleranceExpression("48.00 ± 0.15 mm").valid, true);

    const invalid = validateWorkflowPayload({
      title: "",
      blocks_used: ["measurement_grid", "approval_and_reports", "auto_kpi_and_chart"],
      measurement_grid: {
        dimensions: [
          {
            drawing_ref: "ID Bore",
            nominal_tol_mm: "12.0 ± NaN",
            instrument_gauge_id: "PG-1",
          },
        ],
        fitments: [],
        sample_columns: 3,
      },
      auto_kpi_and_chart: {
        enabled: true,
        target_rejection_pct: 150,
        max_rejection_pct: -2,
        chart_type: "pareto",
        auto_hold_on_breach: true,
      },
      approval_and_reports: {
        two_tier_approval: true,
        approver_roles: ["QA Lead"],
        report_mode: "dual",
        buyer_pdf_enabled: true,
        buyer_pdf_redacted_fields: [],
      },
    });

    assert.equal(invalid.valid, false);
    assert.equal(
      invalid.errors.some((e) => e.field === "title"),
      true,
    );
    assert.equal(
      invalid.errors.some((e) => e.field.includes("nominal_tol_mm")),
      true,
    );
    assert.equal(
      invalid.errors.some((e) => e.field.includes("target_rejection_pct")),
      true,
    );
    assert.equal(
      invalid.errors.some((e) => e.field.includes("buyer_pdf_redacted_fields")),
      true,
    );

    const repaired = applyDeterministicFallbacks({
      ...invalid.normalized,
      blocks_used: ["approval_and_reports", "custom_schedule", "simple_checklist"],
      custom_schedule: {
        inspection_schedule: "custom",
        custom_interval_hours: Number.NaN,
      },
    });
    const revalidated = validateWorkflowPayload(repaired);
    assert.equal(revalidated.valid, true);
    assert.equal(
      (revalidated.normalized.approval_and_reports?.buyer_pdf_redacted_fields.length ?? 0) > 0,
      true,
    );
    assert.equal(revalidated.normalized.custom_schedule?.custom_interval_hours, 4);
  });

  it("validates a clean multi-dimensional payload and builds normalized config_json", () => {
    const valid = validateWorkflowPayload({
      title: "IMM-02 — Dual Product QC",
      description: "Multi-block IPQC workflow",
      category: "Injection Moulding IPQC",
      qr_type: "video_sop",
      languages: ["English", "Hindi", "Hinglish", "Telugu", "Tamil"],
      blocks_used: [
        "sop_steps",
        "defect_counter_matrix",
        "measurement_grid",
        "auto_kpi_and_chart",
        "multi_product_switcher",
        "approval_and_reports",
        "custom_schedule",
      ],
      sop_steps: [
        {
          step_number: 1,
          title: "Verify master sample",
          description: "Compare cavity shots under light.",
          is_critical: true,
          translations_json: {
            English: { title: "Verify master sample", description: "Compare cavity shots under light." },
          },
        },
      ],
      defect_counter_matrix: {
        defects: ["Flash", "Sink marks", "Short shot"],
        allow_other: true,
        track_affected_pcs: true,
      },
      measurement_grid: {
        dimensions: [
          {
            drawing_ref: "Outer Dia",
            nominal_tol_mm: "28.00 ± 0.10",
            instrument_gauge_id: "MIC-01",
          },
        ],
        fitments: [
          {
            check_fixture_id: "GO-NOGO-01",
            acceptance_criteria: "Flush fit",
          },
        ],
        sample_columns: 3,
        std_weight_g: "42.5",
        weight_tolerance: "± 0.5 g",
      },
      auto_kpi_and_chart: {
        enabled: true,
        target_rejection_pct: 1.5,
        max_rejection_pct: 3.0,
        chart_type: "pareto",
        auto_hold_on_breach: true,
      },
      multi_product_switcher: {
        machine_mode: true,
        active_product_id: null,
        products: [
          { product_name: "Chair Frame", part_no: "CF-100" },
          { product_name: "HDPE Bottle 1L", part_no: "HB-1000" },
        ],
      },
      approval_and_reports: {
        two_tier_approval: true,
        approver_roles: ["QA Lead"],
        report_mode: "dual",
        buyer_pdf_enabled: true,
        buyer_pdf_redacted_fields: ["remarks", "notes", "held_qty", "is_duplicate_photo"],
      },
      custom_schedule: {
        inspection_schedule: "custom",
        custom_interval_hours: 6,
      },
    });

    assert.equal(valid.valid, true);
    assert.equal(valid.errors.length, 0);

    const cfg = buildQrConfigJsonFromWorkflow(valid.normalized) as Record<string, unknown>;
    assert.equal(cfg.qc_mode, "ipqc");
    assert.equal(cfg.inspection_schedule, "custom");
    assert.equal(cfg.custom_interval_hours, 6);
  });
});

describe("Switch & Agent — Machine QR Multi-Product PDF Snapshot Fidelity", () => {
  it("exports separate accurate Internal & Customer PDFs for Chair log and Bottle log", async () => {
    const qr = makeMachineQr();

    const chairLog: InspectionLogRow = {
      id: "log-chair",
      qr_code_id: qr.id,
      inspector_name: "Ravi Kumar",
      status: "pass",
      equipment_status: "ok",
      notes: "INTERNAL NOTE: Chair mould clean",
      photo_url: null,
      photo_hash: null,
      is_duplicate_photo: false,
      verified_staff_id: null,
      verified_pin_version: null,
      step_results: {},
      report_no: "IPQC-CHAIR-001",
      product_name: "Chair Frame",
      batch_lot_no: "LOT-CHAIR-01",
      disposition: "accepted",
      ipqc_payload: {
        product_snapshot: {
          mode: "library",
          product_id: "prod-chair",
          product_name: "Chair Frame",
          ipqc_specs: {
            product_name_part_no: "Chair Frame — CF-100",
            material_grade: "PP Copolymer",
            colour_masterbatch: "Charcoal 2%",
            std_weight_g: "320.0",
            weight_tolerance: "± 2.0 g",
            cavity_nos: "1 - 2",
            drawing_revision: "Rev B",
            master_sample_ref: "MS-CHAIR-100",
            master_sample_photo_url: "",
          },
        },
        production: {
          shift: "Shift A",
          date_time: "2026-12-20T06:00:00.000Z",
          actual_weight_g: 320.4,
          sample_qty: 10,
          operator_inspector: "Ravi Kumar",
          machine_mould_no: "IMM-01 / MLD-CHAIR",
          cavity_nos: "1 - 2",
        },
        visual_defects: [{ name: "Flash", status: "ok", affected_pcs: 0, observation: "" }],
        summary: { inspected_pcs: 10, accepted_pcs: 10, rejected_pcs: 0, rejection_pct: 0 },
        dimensions: [
          {
            drawing_ref: "Chair Seat Width",
            nominal_tol_mm: "410.0 ± 1.0",
            instrument_gauge_id: "VG-10",
            s1: "410.2",
            s2: "410.0",
            s3: "409.9",
            status: "ok",
          },
        ],
        fitment_checks: [
          {
            check_fixture_id: "GF-CHAIR-01",
            acceptance_criteria: "Leg socket snap fit",
            status: "ok",
            observation: "Pass",
          },
        ],
        photo_meta: { master_sample_photo_url: "", master_sample_ref: "MS-CHAIR-100", actual_photo_location: "" },
        remarks: { observation_action_taken: "INTERNAL REMARK CHAIR", reinspection_result: "", held_qty: 0 },
      },
      approved_by_name: "Meena QA",
      approved_signature_data: null,
      approved_at: "2026-12-20T06:30:00.000Z",
      created_at: "2026-12-20T06:00:00.000Z",
    };

    const bottleLog: InspectionLogRow = {
      ...chairLog,
      id: "log-bottle",
      report_no: "IPQC-BOTTLE-002",
      product_name: "HDPE Bottle 1L",
      batch_lot_no: "LOT-BOTTLE-09",
      status: "issue",
      equipment_status: "maintenance",
      disposition: "hold",
      is_duplicate_photo: true,
      notes: "INTERNAL NOTE: Bottle neck flash",
      ipqc_payload: {
        product_snapshot: {
          mode: "library",
          product_id: "prod-bottle",
          product_name: "HDPE Bottle 1L",
          ipqc_specs: {
            product_name_part_no: "HDPE Bottle 1L — HB-1000",
            material_grade: "HDPE Blow Grade",
            colour_masterbatch: "Natural White",
            std_weight_g: "42.5",
            weight_tolerance: "± 0.5 g",
            cavity_nos: "1 - 4",
            drawing_revision: "Rev D",
            master_sample_ref: "MS-BOTTLE-1L",
            master_sample_photo_url: "",
          },
        },
        production: {
          shift: "Shift B",
          date_time: "2026-12-20T08:00:00.000Z",
          actual_weight_g: 42.9,
          sample_qty: 20,
          operator_inspector: "Ravi Kumar",
          machine_mould_no: "IMM-01 / MLD-BOTTLE",
          cavity_nos: "1 - 4",
        },
        visual_defects: [{ name: "Flash", status: "ng", affected_pcs: 2, observation: "Neck parting line" }],
        summary: { inspected_pcs: 20, accepted_pcs: 18, rejected_pcs: 2, rejection_pct: 10 },
        dimensions: [
          {
            drawing_ref: "Neck Thread OD",
            nominal_tol_mm: "28.00 ± 0.10",
            instrument_gauge_id: "MIC-04",
            s1: "28.05",
            s2: "28.02",
            s3: "28.01",
            status: "ok",
          },
        ],
        fitment_checks: [
          {
            check_fixture_id: "CAP-GO-NOGO",
            acceptance_criteria: "28mm cap torque",
            status: "ok",
            observation: "Tight",
          },
        ],
        photo_meta: { master_sample_photo_url: "", master_sample_ref: "MS-BOTTLE-1L", actual_photo_location: "" },
        remarks: { observation_action_taken: "INTERNAL REWORK BOTTLE", reinspection_result: "", held_qty: 25 },
      },
    };

    const chairInternal = new TextDecoder("latin1").decode(
      new Uint8Array((await exportInternalIpqcPdf(qr, chairLog, "pro")).output("arraybuffer")),
    );
    const chairCustomer = new TextDecoder("latin1").decode(
      new Uint8Array((await exportCustomerIpqcPdf(qr, chairLog, "pro")).output("arraybuffer")),
    );
    const bottleInternal = new TextDecoder("latin1").decode(
      new Uint8Array((await exportInternalIpqcPdf(qr, bottleLog, "pro")).output("arraybuffer")),
    );
    const bottleCustomer = new TextDecoder("latin1").decode(
      new Uint8Array((await exportCustomerIpqcPdf(qr, bottleLog, "pro")).output("arraybuffer")),
    );

    assert.equal(chairInternal.includes("CF-100"), true);
    assert.equal(chairInternal.includes("HB-1000"), false);
    assert.equal(chairCustomer.includes("INTERNAL REMARK CHAIR"), false);

    assert.equal(bottleInternal.includes("HB-1000"), true);
    assert.equal(bottleInternal.includes("CF-100"), false);
    assert.equal(bottleInternal.includes("DUPLICATE PHOTO FLAGGED"), true);
    assert.equal(bottleCustomer.includes("HB-1000"), true);
    assert.equal(bottleCustomer.includes("DUPLICATE PHOTO FLAGGED"), false);
    assert.equal(bottleCustomer.includes("INTERNAL REWORK BOTTLE"), false);
  });
});
