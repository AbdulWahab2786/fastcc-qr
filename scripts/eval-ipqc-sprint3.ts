import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregateBatchIpqcLogs,
  buildCustomerSafeIpqcView,
  exportBatchIpqcPdf,
  exportCustomerIpqcPdf,
  exportInternalIpqcPdf,
} from "@/lib/ipqc-report-pdf";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

function makeSampleQr(): QrCodeRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    short_code: "imm-01-test",
    user_id: "22222222-2222-4222-8222-222222222222",
    title: "IMM-01 — Export Housing",
    description: "IPQC",
    category: "Injection Moulding IPQC",
    type: "sop",
    config_json: {
      qc_mode: "ipqc",
      ipqc_specs: {
        company_name: "Apex Precision Moulders Pvt Ltd",
        product_name_part_no: "Export Housing — EH-402",
        material_grade: "ABS Natural",
        colour_masterbatch: "Black 2%",
        machine_type_tonnage: "IMM 160T",
        machine_mould_no: "IMM-01 / MLD-09",
        std_weight_g: "42.5",
        weight_tolerance: "± 0.5 g",
        cavity_nos: "1 - 4",
        drawing_revision: "Rev C",
        inspection_frequency: "Every 2 Hours",
        master_sample_photo_url: "",
        master_sample_ref: "GS-402",
      },
    },
    show_watermark: false,
    scan_count: 10,
    last_scanned_at: null,
    last_scanned_by: null,
    current_status: "maintenance",
    last_inspected_at: "2026-12-20T06:00:00.000Z",
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-20T06:00:00.000Z",
  };
}

function makeSampleLog(
  overrides: Partial<InspectionLogRow> & {
    dateTime?: string;
    inspectedPcs?: number;
    rejectedPcs?: number;
    heldQty?: number;
  } = {},
): InspectionLogRow {
  const inspected = overrides.inspectedPcs ?? 20;
  const rejected = overrides.rejectedPcs ?? 2;
  const dateTime = overrides.dateTime ?? "2026-12-20T06:00:00.000Z";
  const heldQty = overrides.heldQty ?? 45;

  return {
    id: overrides.id ?? "33333333-3333-4333-8333-333333333333",
    qr_code_id: "11111111-1111-4111-8111-111111111111",
    inspector_name: overrides.inspector_name ?? "Asha Devi",
    status: overrides.status ?? "issue",
    equipment_status: overrides.equipment_status ?? "maintenance",
    notes: "INTERNAL ONLY: operator purged barrel 3 times",
    photo_url: null,
    photo_hash: null,
    is_duplicate_photo: overrides.is_duplicate_photo ?? true,
    verified_staff_id: null,
    verified_pin_version: null,
    step_results: {},
    report_no: overrides.report_no ?? "IPQC-20261220-A1B2",
    product_name: overrides.product_name ?? null,
    batch_lot_no: overrides.batch_lot_no ?? "LOT-2026-099",
    disposition: overrides.disposition ?? "hold",
    ipqc_payload: {
      production: {
        shift: "Shift A",
        date_time: dateTime,
        actual_weight_g: 42.6,
        sample_qty: inspected,
        operator_inspector: "Asha Devi",
        machine_mould_no: "IMM-01 / MLD-09",
        cavity_nos: "1 - 4",
      },
      visual_defects: [
        {
          name: "Flash",
          status: "ng",
          affected_pcs: rejected,
          observation: "Cav 2 parting line",
        },
        {
          name: "Sink marks",
          status: "ok",
          affected_pcs: 0,
          observation: "",
        },
      ],
      summary: {
        inspected_pcs: inspected,
        accepted_pcs: inspected - rejected,
        rejected_pcs: rejected,
        rejection_pct: inspected > 0 ? (rejected / inspected) * 100 : 0,
      },
      dimensions: [
        {
          drawing_ref: "Dim A — OD",
          nominal_tol_mm: "48.00 ± 0.15",
          instrument_gauge_id: "V-01",
          s1: "48.02",
          s2: "48.01",
          s3: "47.99",
          status: "ok",
        },
      ],
      fitment_checks: [
        {
          check_fixture_id: "GF-01",
          acceptance_criteria: "Snap fit",
          status: "ok",
          observation: "Smooth",
        },
      ],
      photo_meta: {
        master_sample_photo_url: "",
        master_sample_ref: "GS-402",
        actual_photo_location: "Press 01",
      },
      remarks: {
        observation_action_taken: "INTERNAL REWORK: Quarantine 45 pcs in red bin",
        reinspection_result: "INTERNAL: Re-sorted 100%",
        held_qty: heldQty,
      },
    },
    approved_by_name: overrides.approved_by_name ?? "Rajesh Sharma",
    approved_signature_data: null,
    approved_at: overrides.approved_at ?? "2026-12-20T07:00:00.000Z",
    created_at: overrides.created_at ?? dateTime,
  };
}

describe("IPQC Sprint 3 — Customer Redaction & Batch Aggregation", () => {
  it("strips internal remarks, held_qty, notes, and duplicate-photo flags in buildCustomerSafeIpqcView", () => {
    const qr = makeSampleQr();
    const log = makeSampleLog({ is_duplicate_photo: true, heldQty: 45 });

    const safe = buildCustomerSafeIpqcView(qr, log);
    const serialized = JSON.stringify(safe);

    assert.equal(safe.companyName, "Apex Precision Moulders Pvt Ltd");
    assert.equal(safe.reportNo, "IPQC-20261220-A1B2");
    assert.equal(safe.batchLotNo, "LOT-2026-099");
    assert.equal("remarks" in safe, false);
    assert.equal("notes" in safe, false);
    assert.equal("isDuplicatePhoto" in safe, false);
    assert.equal(serialized.includes("INTERNAL REWORK"), false);
    assert.equal(serialized.includes("INTERNAL ONLY"), false);
    assert.equal(serialized.includes("held_qty"), false);
    assert.equal(serialized.includes("Quarantine 45"), false);
  });

  it("sorts batch logs chronologically and computes accurate combined rejection % with zero-division safety", () => {
    const log14 = makeSampleLog({
      id: "log-14",
      report_no: "IPQC-20261220-0003",
      dateTime: "2026-12-20T14:00:00.000Z",
      inspectedPcs: 20,
      rejectedPcs: 1,
      heldQty: 0,
      disposition: "accepted",
    });
    const log10 = makeSampleLog({
      id: "log-10",
      report_no: "IPQC-20261220-0001",
      dateTime: "2026-12-20T10:00:00.000Z",
      inspectedPcs: 20,
      rejectedPcs: 2,
      heldQty: 15,
      disposition: "hold",
    });
    const log12 = makeSampleLog({
      id: "log-12",
      report_no: "IPQC-20261220-0002",
      dateTime: "2026-12-20T12:00:00.000Z",
      inspectedPcs: 10,
      rejectedPcs: 0,
      heldQty: 0,
      disposition: "accepted",
    });

    const agg = aggregateBatchIpqcLogs([log14, log10, log12]);
    assert.equal(agg.batchLotNo, "LOT-2026-099");
    assert.equal(agg.totalChecks, 3);
    assert.deepEqual(
      agg.runs.map((r) => r.reportNo),
      ["IPQC-20261220-0001", "IPQC-20261220-0002", "IPQC-20261220-0003"],
    );
    assert.equal(agg.totalInspectedPcs, 50);
    assert.equal(agg.totalRejectedPcs, 3);
    assert.equal(agg.totalAcceptedPcs, 47);
    assert.equal(agg.combinedRejectionPct, 6);
    assert.equal(agg.totalHeldQty, 15);
    assert.equal(agg.latestDisposition, "accepted");

    // Zero-division safety
    const emptyAgg = aggregateBatchIpqcLogs([
      makeSampleLog({ inspectedPcs: 0, rejectedPcs: 0, heldQty: 0 }),
    ]);
    assert.equal(emptyAgg.totalInspectedPcs, 0);
    assert.equal(emptyAgg.combinedRejectionPct, 0);
  });
});

describe("IPQC Sprint 3 — 2-Mode SMART QC PDF Generation", () => {
  it("generates valid 2-page Internal QC PDF, Customer Certificate PDF, and Batch PDF without photos/signatures", async () => {
    const qr = makeSampleQr();
    const log = makeSampleLog({ is_duplicate_photo: true });

    const internalDoc = await exportInternalIpqcPdf(qr, log, "pro");
    assert.equal(internalDoc.getNumberOfPages(), 2);
    const internalBytes = new TextDecoder("latin1").decode(
      new Uint8Array(internalDoc.output("arraybuffer")),
    );
    assert.equal(internalBytes.startsWith("%PDF-"), true);
    assert.equal(internalBytes.length > 1500, true);
    assert.equal(internalBytes.includes("DUPLICATE PHOTO FLAGGED"), true);
    assert.equal(internalBytes.includes("45 pcs"), true);
    assert.equal(internalBytes.includes("Powered by FastCC QR"), false);

    const internalFreeDoc = await exportInternalIpqcPdf(qr, log, "free");
    const internalFreeBytes = new TextDecoder("latin1").decode(
      new Uint8Array(internalFreeDoc.output("arraybuffer")),
    );
    assert.equal(internalFreeBytes.includes("Powered by FastCC QR"), true);

    const customerDoc = await exportCustomerIpqcPdf(qr, log, "pro");
    const customerBytes = new TextDecoder("latin1").decode(
      new Uint8Array(customerDoc.output("arraybuffer")),
    );
    assert.equal(customerBytes.startsWith("%PDF-"), true);
    assert.equal(customerBytes.length > 1200, true);
    assert.equal(customerBytes.includes("DUPLICATE PHOTO FLAGGED"), false);
    assert.equal(customerBytes.includes("INTERNAL REWORK"), false);
    assert.equal(customerBytes.includes("Powered by FastCC QR"), false);

    const batchDoc = await exportBatchIpqcPdf(qr, [log], "customer", "free");
    const batchBytes = new TextDecoder("latin1").decode(
      new Uint8Array(batchDoc.output("arraybuffer")),
    );
    assert.equal(batchBytes.startsWith("%PDF-"), true);
    assert.equal(batchBytes.length > 1200, true);
    assert.equal(batchBytes.includes("DUPLICATE PHOTO FLAGGED"), false);
    assert.equal(batchBytes.includes("Powered by FastCC QR"), true);
  });
});
