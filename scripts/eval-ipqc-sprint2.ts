import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateWeightTolerance,
  generateIpqcReportNo,
  isIpqcDisposition,
  mapDispositionToEquipmentStatus,
  sanitizeIpqcPayload,
} from "@/lib/ipqc-schema";
import { buildIpqcWhatsAppAlertUrl } from "@/lib/whatsapp";

describe("IPQC Sprint 2 — Report No & Disposition Mapping", () => {
  it("generates readable IPQC report numbers matching IPQC-YYYYMMDD-XXXX", () => {
    const fixedDate = new Date("2026-12-19T08:30:00.000Z");
    const r1 = generateIpqcReportNo(fixedDate);
    const r2 = generateIpqcReportNo(fixedDate);
    assert.match(r1, /^IPQC-20261219-[0-9A-F]{4}$/);
    assert.match(r2, /^IPQC-20261219-[0-9A-F]{4}$/);

    const invalidDateReport = generateIpqcReportNo(new Date("invalid"));
    assert.match(invalidDateReport, /^IPQC-\d{8}-[0-9A-F]{4}$/);
  });

  it("maps disposition to equipment_status and status accurately", () => {
    assert.deepEqual(mapDispositionToEquipmentStatus("accepted"), {
      equipment_status: "ok",
      status: "pass",
    });
    assert.deepEqual(mapDispositionToEquipmentStatus("hold"), {
      equipment_status: "maintenance",
      status: "issue",
    });
    assert.deepEqual(mapDispositionToEquipmentStatus("rejected"), {
      equipment_status: "faulty",
      status: "fail",
    });

    assert.equal(isIpqcDisposition("accepted"), true);
    assert.equal(isIpqcDisposition("hold"), true);
    assert.equal(isIpqcDisposition("rejected"), true);
    assert.equal(isIpqcDisposition("other"), false);
  });
});

describe("IPQC Sprint 2 — Payload Sanitization & Math", () => {
  it("handles zero, negative, NaN, rejected > inspected, and malformed rows safely", () => {
    const sanitized = sanitizeIpqcPayload({
      production: {
        shift: "  Shift B ",
        date_time: "not-a-date",
        actual_weight_g: -12.4,
        sample_qty: -5,
        operator_inspector: "  Asha Devi  ",
        machine_mould_no: "IMM-02",
        cavity_nos: "1-4",
      },
      visual_defects: [
        null,
        { name: "   ", status: "ng", affected_pcs: 4 },
        {
          name: "Flash",
          status: "ng",
          affected_pcs: -7,
          observation: "  Parting line ",
        },
        {
          name: "Sink marks",
          status: "ok",
          affected_pcs: 9,
          observation: "Cleared",
        },
        {
          name: "Short moulding",
          status: "ng",
          affected_pcs: 3.8,
          observation: "Cav 3",
        },
      ],
      summary: {
        inspected_pcs: 10,
        rejected_pcs: 25,
        accepted_pcs: -999,
        rejection_pct: Number.NaN,
      },
      dimensions: [
        "bad-row",
        { drawing_ref: "", nominal_tol_mm: "", s1: "", s2: "", s3: "" },
        {
          drawing_ref: "Dim A",
          nominal_tol_mm: "48.0 ± 0.1",
          instrument_gauge_id: "V-01",
          s1: 48.02,
          s2: "NaN",
          s3: "47.99",
          status: "invalid_status",
        },
      ],
      fitment_checks: [
        42,
        {
          check_fixture_id: "GF-01",
          acceptance_criteria: "Snap fit",
          status: "ng",
          observation: "Tight on Cav 2",
        },
      ],
      photo_meta: {
        master_sample_photo_url: "javascript:alert(1)",
        master_sample_ref: "GS-01",
        actual_photo_location: "Cav 2",
      },
      remarks: {
        observation_action_taken: "Held bin",
        reinspection_result: "Pending",
        held_qty: Number.POSITIVE_INFINITY,
      },
    });

    assert.equal(sanitized.production.shift, "Shift B");
    assert.equal(Number.isFinite(Date.parse(sanitized.production.date_time)), true);
    assert.equal(sanitized.production.actual_weight_g, null);
    assert.equal(sanitized.production.sample_qty, 0);
    assert.equal(sanitized.production.operator_inspector, "Asha Devi");

    assert.equal(sanitized.visual_defects.length, 3);
    assert.deepEqual(sanitized.visual_defects[0], {
      name: "Flash",
      status: "ng",
      affected_pcs: 0,
      observation: "Parting line",
    });
    assert.deepEqual(sanitized.visual_defects[1], {
      name: "Sink marks",
      status: "ok",
      affected_pcs: 0,
      observation: "Cleared",
    });
    assert.deepEqual(sanitized.visual_defects[2], {
      name: "Short moulding",
      status: "ng",
      affected_pcs: 3,
      observation: "Cav 3",
    });

    assert.deepEqual(sanitized.summary, {
      inspected_pcs: 10,
      rejected_pcs: 10,
      accepted_pcs: 0,
      rejection_pct: 100,
    });

    assert.equal(sanitized.dimensions.length, 1);
    assert.deepEqual(sanitized.dimensions[0], {
      drawing_ref: "Dim A",
      nominal_tol_mm: "48.0 ± 0.1",
      instrument_gauge_id: "V-01",
      s1: "48.02",
      s2: "",
      s3: "47.99",
      status: "na",
    });

    assert.equal(sanitized.fitment_checks.length, 1);
    assert.equal(sanitized.fitment_checks[0].status, "ng");
    assert.equal(sanitized.photo_meta.master_sample_photo_url, "");
    assert.equal(sanitized.remarks.held_qty, 0);
  });

  it("handles completely malformed root input and zero summary cleanly", () => {
    const emptySanitized = sanitizeIpqcPayload("not-an-object");
    assert.deepEqual(emptySanitized.summary, {
      inspected_pcs: 0,
      accepted_pcs: 0,
      rejected_pcs: 0,
      rejection_pct: 0,
    });
    assert.deepEqual(emptySanitized.visual_defects, []);
    assert.deepEqual(emptySanitized.dimensions, []);
    assert.deepEqual(emptySanitized.fitment_checks, []);

    const validSanitized = sanitizeIpqcPayload({
      production: { sample_qty: 20, actual_weight_g: 42.4567 },
      summary: { rejected_pcs: 1 },
      photo_meta: {
        master_sample_photo_url: "https://example.supabase.co/storage/v1/object/public/inspection-photos/abc/master.jpg",
      },
      remarks: { held_qty: 40 },
    });
    assert.equal(validSanitized.production.actual_weight_g, 42.457);
    assert.deepEqual(validSanitized.summary, {
      inspected_pcs: 20,
      accepted_pcs: 19,
      rejected_pcs: 1,
      rejection_pct: 5,
    });
    assert.equal(
      validSanitized.photo_meta.master_sample_photo_url,
      "https://example.supabase.co/storage/v1/object/public/inspection-photos/abc/master.jpg",
    );
    assert.equal(validSanitized.remarks.held_qty, 40);
  });

  it("evaluates weight tolerance and formats IPQC WhatsApp alerts", () => {
    assert.equal(evaluateWeightTolerance(42.5, "42.5", "± 0.5 g").status, "ok");
    assert.equal(evaluateWeightTolerance(43.1, "42.5", "± 0.5 g").status, "out_of_tol");
    assert.equal(evaluateWeightTolerance(null, "42.5", "± 0.5 g").status, "unknown");

    const url = buildIpqcWhatsAppAlertUrl({
      managerWhatsapp: "9876543210",
      disposition: "hold",
      productTitle: "Cap 28mm",
      reportNo: "IPQC-20261219-A4F2",
      batchLotNo: "LOT-99",
      rejectionPct: 5,
      heldQty: 120,
      workerName: "Ramesh",
      timestampIso: "2026-12-19T10:00:00.000Z",
      viewLogUrl: "https://qrfast.cc/q/test1234",
    });
    assert.equal(url.startsWith("https://wa.me/919876543210?text="), true);
    const decoded = decodeURIComponent(url.split("?text=")[1]);
    assert.equal(decoded.includes("Cap 28mm"), true);
    assert.equal(decoded.includes("IPQC-20261219-A4F2"), true);
    assert.equal(decoded.includes("LOT-99"), true);
    assert.equal(decoded.includes("5%"), true);
    assert.equal(decoded.includes("120 pcs"), true);
  });
});
