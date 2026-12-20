import { jsPDF } from "jspdf";
import { extractSignatureDataUrl, sanitizeAuditFilenamePart } from "@/lib/audit-report-export";
import { inspectionLink } from "@/lib/inspection-link";
import {
  calculateIpqcSummary,
  DEFAULT_VISUAL_DEFECTS,
  extractIpqcConfig,
  sanitizeIpqcPayload,
  type IpqcCheckStatus,
  type IpqcDimensionRow,
  type IpqcProductSpecs,
  type IpqcSubmissionPayload,
  type IpqcVisualDefectEntry,
} from "@/lib/ipqc-schema";
import type { IpqcDisposition, PlanTier } from "@/types/database";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

const A4_W = 210;
const A4_H = 297;
const MARGIN = 12;
const CONTENT_W = A4_W - MARGIN * 2;
const IMAGE_FETCH_TIMEOUT_MS = 4500;
const SIGNATURE_DATA_URL_PATTERN = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

export interface CustomerSafeIpqcView {
  companyName: string;
  reportNo: string;
  batchLotNo: string;
  disposition: IpqcDisposition;
  inspectedAt: string;
  specs: IpqcProductSpecs;
  production: IpqcSubmissionPayload["production"];
  summary: IpqcSubmissionPayload["summary"];
  visualDefects: Array<{
    name: string;
    status: IpqcCheckStatus;
    affected_pcs: number;
  }>;
  dimensions: IpqcDimensionRow[];
  fitmentChecks: Array<{
    check_fixture_id: string;
    acceptance_criteria: string;
    status: IpqcCheckStatus;
  }>;
  masterSamplePhotoUrl: string;
  masterSampleRef: string;
  actualPhotoUrl: string | null;
  actualPhotoLocation: string;
  checkedByName: string;
  checkedBySignature: string | null;
  approvedByName: string | null;
  approvedBySignature: string | null;
  approvedAt: string | null;
}

export interface BatchIpqcRunItem {
  log: InspectionLogRow;
  payload: IpqcSubmissionPayload;
  reportNo: string;
  timeLabel: string;
  timestampMs: number;
  inspectedPcs: number;
  acceptedPcs: number;
  rejectedPcs: number;
  rejectionPct: number;
  disposition: IpqcDisposition;
  checkedBy: string;
  approvedBy: string | null;
  heldQty: number;
}

export interface BatchIpqcAggregate {
  batchLotNo: string;
  totalChecks: number;
  totalInspectedPcs: number;
  totalAcceptedPcs: number;
  totalRejectedPcs: number;
  combinedRejectionPct: number;
  totalHeldQty: number;
  latestDisposition: IpqcDisposition;
  runs: BatchIpqcRunItem[];
}

function toPdfAscii(text: string | null | undefined, fallback = "-"): string {
  if (!text) return fallback;
  const cleaned = text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B1/g, "+/-")
    .replace(/\u00D7/g, "x")
    .replace(/[^\x20-\x7E\r\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toPdfAscii(iso);
  return d
    .toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toPdfAscii(iso);
  return d
    .toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    .replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

function resolveLogDisposition(log: InspectionLogRow): IpqcDisposition {
  if (
    log.disposition === "accepted" ||
    log.disposition === "hold" ||
    log.disposition === "rejected"
  ) {
    return log.disposition;
  }
  if (log.status === "fail" || log.equipment_status === "faulty") {
    return "rejected";
  }
  if (log.status === "issue" || log.equipment_status === "maintenance") {
    return "hold";
  }
  return "accepted";
}

function extractApprovedSignature(log: InspectionLogRow): string | null {
  const sig = log.approved_signature_data;
  if (typeof sig === "string" && SIGNATURE_DATA_URL_PATTERN.test(sig.trim())) {
    return sig.trim();
  }
  return null;
}

function getDispositionBadgeStyle(disposition: IpqcDisposition): {
  label: string;
  rgb: [number, number, number];
  bgRgb: [number, number, number];
} {
  switch (disposition) {
    case "rejected":
      return {
        label: "REJECTED",
        rgb: [185, 28, 28],
        bgRgb: [254, 242, 242],
      };
    case "hold":
      return {
        label: "HOLD",
        rgb: [180, 83, 9],
        bgRgb: [255, 251, 235],
      };
    case "accepted":
    default:
      return {
        label: "ACCEPTED",
        rgb: [21, 128, 61],
        bgRgb: [240, 253, 244],
      };
  }
}

function statusLabel(status: IpqcCheckStatus): string {
  if (status === "ok") return "OK";
  if (status === "ng") return "NG";
  return "N/A";
}

function resolveSnapshotSpecs(
  qr: QrCodeRow,
  log: InspectionLogRow | null,
): {
  specs: IpqcProductSpecs;
  hasSnapshot: boolean;
} {
  const configSpecs = extractIpqcConfig(qr.config_json).ipqc_specs;
  if (!log) {
    return { specs: configSpecs, hasSnapshot: false };
  }

  const rawPayload = log.ipqc_payload;
  const payloadObj =
    typeof rawPayload === "object" && rawPayload !== null && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : null;
  const rawSnapshot =
    payloadObj &&
    typeof payloadObj.product_snapshot === "object" &&
    payloadObj.product_snapshot !== null &&
    !Array.isArray(payloadObj.product_snapshot)
      ? (payloadObj.product_snapshot as Record<string, unknown>)
      : null;

  if (rawSnapshot) {
    const mode = rawSnapshot.mode;
    const rawSnapSpecs =
      typeof rawSnapshot.ipqc_specs === "object" &&
      rawSnapshot.ipqc_specs !== null &&
      !Array.isArray(rawSnapshot.ipqc_specs)
        ? rawSnapshot.ipqc_specs
        : null;

    if (rawSnapSpecs) {
      const parsed = extractIpqcConfig({ ipqc_specs: rawSnapSpecs as never }).ipqc_specs;
      const specs: IpqcProductSpecs = {
        ...parsed,
        company_name: parsed.company_name.trim() || configSpecs.company_name,
        ...(mode === "custom"
          ? { master_sample_photo_url: "", master_sample_ref: "" }
          : {}),
      };
      return { specs, hasSnapshot: true };
    }

    const snapName =
      typeof rawSnapshot.product_name === "string" && rawSnapshot.product_name.trim()
        ? rawSnapshot.product_name.trim()
        : log.product_name?.trim() || "";
    if (snapName) {
      return {
        specs: {
          ...configSpecs,
          product_name_part_no: snapName,
          ...(mode === "custom"
            ? { master_sample_photo_url: "", master_sample_ref: "" }
            : {}),
        },
        hasSnapshot: true,
      };
    }
  }

  if (log.product_name?.trim()) {
    return {
      specs: {
        ...configSpecs,
        product_name_part_no: log.product_name.trim(),
      },
      hasSnapshot: false,
    };
  }

  return { specs: configSpecs, hasSnapshot: false };
}

/**
 * Builds a buyer-safe IPQC view that strictly redacts internal corrective remarks,
 * held quantities, internal worker notes, and duplicate-photo audit warnings.
 */
export function buildCustomerSafeIpqcView(
  qr: QrCodeRow,
  log: InspectionLogRow,
): CustomerSafeIpqcView {
  const { specs, hasSnapshot } = resolveSnapshotSpecs(qr, log);
  const payload = sanitizeIpqcPayload(log.ipqc_payload);
  const companyName = specs.company_name.trim() || qr.title;

  return {
    companyName,
    reportNo: log.report_no?.trim() || "IPQC-PENDING",
    batchLotNo: log.batch_lot_no?.trim() || "-",
    disposition: resolveLogDisposition(log),
    inspectedAt: payload.production.date_time || log.created_at,
    specs,
    production: payload.production,
    summary: payload.summary,
    visualDefects: payload.visual_defects.map((d) => ({
      name: d.name,
      status: d.status,
      affected_pcs: d.affected_pcs,
    })),
    dimensions: payload.dimensions,
    fitmentChecks: payload.fitment_checks.map((f) => ({
      check_fixture_id: f.check_fixture_id,
      acceptance_criteria: f.acceptance_criteria,
      status: f.status,
    })),
    masterSamplePhotoUrl: hasSnapshot
      ? payload.photo_meta.master_sample_photo_url || specs.master_sample_photo_url
      : payload.photo_meta.master_sample_photo_url || specs.master_sample_photo_url,
    masterSampleRef: hasSnapshot
      ? payload.photo_meta.master_sample_ref || specs.master_sample_ref
      : payload.photo_meta.master_sample_ref || specs.master_sample_ref,
    actualPhotoUrl: inspectionLink(log),
    actualPhotoLocation: payload.photo_meta.actual_photo_location,
    checkedByName:
      log.inspector_name || payload.production.operator_inspector || "-",
    checkedBySignature: extractSignatureDataUrl(log.step_results),
    approvedByName: log.approved_by_name?.trim() || null,
    approvedBySignature: extractApprovedSignature(log),
    approvedAt: log.approved_at || null,
  };
}

/**
 * Aggregates multiple IPQC logs for a single Batch / Lot No.
 * in chronological order with zero-division-safe combined rejection metrics.
 */
export function aggregateBatchIpqcLogs(
  logsForBatch: InspectionLogRow[],
): BatchIpqcAggregate {
  const runs: BatchIpqcRunItem[] = logsForBatch
    .map((log) => {
      const payload = sanitizeIpqcPayload(log.ipqc_payload);
      const rawTs = Date.parse(payload.production.date_time || log.created_at);
      const createdTs = Date.parse(log.created_at);
      const timestampMs = Number.isFinite(rawTs)
        ? rawTs
        : Number.isFinite(createdTs)
          ? createdTs
          : 0;
      const summary = calculateIpqcSummary(
        payload.summary.inspected_pcs,
        payload.summary.rejected_pcs,
      );
      return {
        log,
        payload,
        reportNo: log.report_no?.trim() || "IPQC-PENDING",
        timeLabel: formatTimeOnly(payload.production.date_time || log.created_at),
        timestampMs,
        inspectedPcs: summary.inspectedPcs,
        acceptedPcs: summary.acceptedPcs,
        rejectedPcs: summary.rejectedPcs,
        rejectionPct: summary.rejectionPct,
        disposition: resolveLogDisposition(log),
        checkedBy: log.inspector_name || payload.production.operator_inspector || "-",
        approvedBy: log.approved_by_name?.trim() || null,
        heldQty: payload.remarks.held_qty,
      };
    })
    .sort((a, b) => a.timestampMs - b.timestampMs);

  let totalInspectedPcs = 0;
  let totalRejectedPcs = 0;
  let totalHeldQty = 0;
  let batchLotNo = "-";

  for (const run of runs) {
    totalInspectedPcs += run.inspectedPcs;
    totalRejectedPcs += run.rejectedPcs;
    totalHeldQty += run.heldQty;
    if (batchLotNo === "-" && run.log.batch_lot_no?.trim()) {
      batchLotNo = run.log.batch_lot_no.trim();
    }
  }

  const combined = calculateIpqcSummary(totalInspectedPcs, totalRejectedPcs);
  const latestDisposition =
    runs.length > 0 ? runs[runs.length - 1].disposition : "accepted";

  return {
    batchLotNo,
    totalChecks: runs.length,
    totalInspectedPcs: combined.inspectedPcs,
    totalAcceptedPcs: combined.acceptedPcs,
    totalRejectedPcs: combined.rejectedPcs,
    combinedRejectionPct: combined.rejectionPct,
    totalHeldQty,
    latestDisposition,
    runs,
  };
}

interface LoadedPdfImage {
  dataUrl: string;
  format: "PNG" | "JPEG";
}

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (typeof FileReader !== "undefined") {
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  }
  return null;
}

/**
 * Safely fetches an image URL (same-origin or remote) with timeout and CORS/error
 * fallback so a missing or unreachable photo never crashes PDF export.
 */
async function fetchSafePdfImage(
  url: string | null | undefined,
): Promise<LoadedPdfImage | null> {
  if (!url || typeof window === "undefined" || typeof fetch === "undefined") {
    return null;
  }
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("data:image/png;base64,")) {
    return { dataUrl: trimmed, format: "PNG" };
  }
  if (
    trimmed.startsWith("data:image/jpeg;base64,") ||
    trimmed.startsWith("data:image/jpg;base64,")
  ) {
    return { dataUrl: trimmed, format: "JPEG" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(trimmed, {
      signal: controller.signal,
      credentials: trimmed.startsWith("/") ? "same-origin" : "omit",
    });
    if (!res.ok) return null;

    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;

    const rawDataUrl = await blobToDataUrl(blob);
    if (!rawDataUrl) return null;

    if (blob.type === "image/png") {
      return { dataUrl: rawDataUrl, format: "PNG" };
    }
    if (blob.type === "image/jpeg" || blob.type === "image/jpg") {
      return { dataUrl: rawDataUrl, format: "JPEG" };
    }

    // Convert WebP or other browser-supported image formats to JPEG for jsPDF.
    if (typeof document !== "undefined" && typeof Image !== "undefined") {
      const converted = await new Promise<LoadedPdfImage | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth || 800;
            canvas.height = img.naturalHeight || 600;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            resolve({
              dataUrl: canvas.toDataURL("image/jpeg", 0.85),
              format: "JPEG",
            });
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = rawDataUrl;
      });
      return converted;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function drawSmartQcFooter(
  doc: jsPDF,
  plan: PlanTier,
  leftNote = "SMART QC / Inspection format / Rev. 00",
): void {
  const y = A4_H - 9;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(MARGIN, y - 4, A4_W - MARGIN, y - 4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(toPdfAscii(leftNote), MARGIN, y);

  if (plan === "free") {
    doc.text("Powered by FastCC QR", A4_W - MARGIN, y, { align: "right" });
  }
}

function drawSectionHeading(
  doc: jsPDF,
  title: string,
  y: number,
): number {
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(MARGIN, y, CONTENT_W, 6.2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(toPdfAscii(title), MARGIN + 2.5, y + 4.3);
  return y + 6.2;
}

function drawImageBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  image: LoadedPdfImage | null,
  caption: string,
  badgeText?: string,
): void {
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h, "FD");

  doc.setFillColor(248, 250, 252);
  doc.rect(x, y, w, 6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(toPdfAscii(title), x + 2.5, y + 4.2);

  if (badgeText) {
    const bw = 36;
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.rect(x + w - bw - 1.5, y + 0.9, bw, 4.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6);
    doc.setTextColor(180, 83, 9);
    doc.text(toPdfAscii(badgeText), x + w - bw / 2 - 1.5, y + 3.8, {
      align: "center",
    });
  }

  const imgPad = 2.5;
  const imgX = x + imgPad;
  const imgY = y + 7.5;
  const imgW = w - imgPad * 2;
  const imgH = h - 15.5;

  if (image) {
    try {
      doc.addImage(image.dataUrl, image.format, imgX, imgY, imgW, imgH, undefined, "FAST");
    } catch {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text("Photo unavailable", x + w / 2, imgY + imgH / 2, {
        align: "center",
      });
    }
  } else {
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.rect(imgX, imgY, imgW, imgH, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("No photo attached", x + w / 2, imgY + imgH / 2, {
      align: "center",
    });
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  const capLines = doc.splitTextToSize(toPdfAscii(caption, "-"), w - 5);
  doc.text(capLines.slice(0, 1), x + 2.5, y + h - 2.5);
}

function drawVectorCheckbox(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
  label: string,
): void {
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.35);
  doc.setFillColor(checked ? 15 : 255, checked ? 23 : 255, checked ? 42 : 255);
  doc.rect(x, y, 3.6, 3.6, "FD");
  if (checked) {
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.5);
    doc.line(x + 0.7, y + 1.9, x + 1.5, y + 2.8);
    doc.line(x + 1.5, y + 2.8, x + 2.9, y + 0.9);
  }
  doc.setFont("helvetica", checked ? "bold" : "normal");
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(toPdfAscii(label), x + 5.2, y + 2.9);
}

function drawSignatureBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  heading: string,
  name: string,
  signatureDataUrl: string | null,
  dateTimeLabel: string,
): void {
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.25);
  doc.rect(x, y, w, h, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(toPdfAscii(heading), x + 2.5, y + 4.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`Name: ${toPdfAscii(name, "Pending")}`, x + 2.5, y + 9);

  if (signatureDataUrl && SIGNATURE_DATA_URL_PATTERN.test(signatureDataUrl)) {
    try {
      doc.addImage(
        signatureDataUrl,
        "PNG",
        x + 2.5,
        y + 10.5,
        Math.min(48, w - 5),
        13,
        undefined,
        "FAST",
      );
    } catch {
      // Fallback text below.
    }
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text("Signature: _______________", x + 2.5, y + 18);
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date/Time: ${toPdfAscii(dateTimeLabel, "-")}`, x + 2.5, y + h - 2.2);
}

/**
 * Mode A: Exact 2-Page SMART QC Internal Injection Moulding Inspection Report PDF.
 */
export async function exportInternalIpqcPdf(
  qr: QrCodeRow,
  log: InspectionLogRow,
  plan: PlanTier,
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const { specs } = resolveSnapshotSpecs(qr, log);
  const payload = sanitizeIpqcPayload(log.ipqc_payload);
  const companyName = specs.company_name.trim() || qr.title;
  const reportNo = log.report_no?.trim() || "IPQC-PENDING";
  const batchLotNo = log.batch_lot_no?.trim() || "-";
  const disposition = resolveLogDisposition(log);

  const masterUrl =
    payload.photo_meta.master_sample_photo_url || specs.master_sample_photo_url;
  const actualUrl = inspectionLink(log);
  const [masterImg, actualImg] = await Promise.all([
    fetchSafePdfImage(masterUrl),
    fetchSafePdfImage(actualUrl),
  ]);

  // =========================================================================
  // PAGE 1 OF 2
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, 10, CONTENT_W, 13, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text("IN-PROCESS QUALITY INSPECTION REPORT", MARGIN + 3, 15.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Injection moulding  |  ${toPdfAscii(companyName)}`,
    MARGIN + 3,
    20.2,
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Report no. ${toPdfAscii(reportNo)}`, A4_W - MARGIN - 3, 15.5, {
    align: "right",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("1 of 2", A4_W - MARGIN - 3, 20.2, { align: "right" });

  let y = 26;

  // Section 1 — Product and production details (2-column 14-field table)
  y = drawSectionHeading(doc, "1. Product and production details", y);

  const detailRows: Array<[string, string, string, string]> = [
    [
      "Product name / Part no.",
      specs.product_name_part_no,
      "Date / Shift",
      `${formatDateTimeShort(payload.production.date_time)} / ${payload.production.shift}`,
    ],
    [
      "Material / Grade",
      specs.material_grade,
      "Machine type / Tonnage",
      specs.machine_type_tonnage,
    ],
    [
      "Colour / Masterbatch",
      specs.colour_masterbatch,
      "Machine / Mould no.",
      payload.production.machine_mould_no || specs.machine_mould_no,
    ],
    [
      "Std. weight (g) / Tolerance",
      `${specs.std_weight_g} g (${specs.weight_tolerance})`,
      "Actual weight (g)",
      payload.production.actual_weight_g !== null
        ? `${payload.production.actual_weight_g} g`
        : "-",
    ],
    [
      "Batch / Lot no.",
      batchLotNo,
      "Cavity no(s).",
      payload.production.cavity_nos || specs.cavity_nos,
    ],
    [
      "Inspection time / Frequency",
      `${formatTimeOnly(payload.production.date_time)} / ${specs.inspection_frequency}`,
      "Sample quantity",
      String(payload.production.sample_qty),
    ],
    [
      "Drawing / Revision",
      specs.drawing_revision,
      "Operator / Inspector",
      payload.production.operator_inspector || log.inspector_name,
    ],
  ];

  const halfW = CONTENT_W / 2;
  const labelW = 37;
  const valW = halfW - labelW;
  const rowH = 6.1;

  for (const [lLabel, lVal, rLabel, rVal] of detailRows) {
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);

    // Left pair
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN, y, labelW, rowH, "FD");
    doc.setFillColor(255, 255, 255);
    doc.rect(MARGIN + labelW, y, valW, rowH, "FD");

    // Right pair
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN + halfW, y, labelW, rowH, "FD");
    doc.setFillColor(255, 255, 255);
    doc.rect(MARGIN + halfW + labelW, y, valW, rowH, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(toPdfAscii(lLabel), MARGIN + 1.8, y + 4.1);
    doc.text(toPdfAscii(rLabel), MARGIN + halfW + 1.8, y + 4.1);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(
      toPdfAscii(lVal).slice(0, 34),
      MARGIN + labelW + 1.8,
      y + 4.1,
    );
    doc.text(
      toPdfAscii(rVal).slice(0, 34),
      MARGIN + halfW + labelW + 1.8,
      y + 4.1,
    );

    y += rowH;
  }

  y += 4;

  // Section 2 — Visual moulding defects (12-row table)
  y = drawSectionHeading(doc, "2. Visual moulding defects", y);

  const defectMap = new Map<string, IpqcVisualDefectEntry>();
  for (const d of payload.visual_defects) {
    defectMap.set(d.name.toLowerCase(), d);
  }
  const defectNames =
    payload.visual_defects.length >= 12
      ? payload.visual_defects.slice(0, 12).map((d) => d.name)
      : Array.from(
          new Set([
            ...payload.visual_defects.map((d) => d.name),
            ...DEFAULT_VISUAL_DEFECTS,
          ]),
        ).slice(0, 12);

  const dCol1 = 58;
  const dCol2 = 22;
  const dCol3 = 24;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, y, CONTENT_W, 5.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text("Moulding defect", MARGIN + 2, y + 4);
  doc.text("OK/NG/N/A", MARGIN + dCol1 + 2, y + 4);
  doc.text("Affected pcs", MARGIN + dCol1 + dCol2 + 2, y + 4);
  doc.text("Observation / Location", MARGIN + dCol1 + dCol2 + dCol3 + 2, y + 4);
  y += 5.8;

  const dRowH = 5.4;
  for (const defectName of defectNames) {
    const entry = defectMap.get(defectName.toLowerCase()) ?? {
      name: defectName,
      status: "ok" as IpqcCheckStatus,
      affected_pcs: 0,
      observation: "",
    };

    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(entry.status === "ng" ? 254 : 255, entry.status === "ng" ? 242 : 255, entry.status === "ng" ? 242 : 255);
    doc.rect(MARGIN, y, CONTENT_W, dRowH, "FD");
    doc.line(MARGIN + dCol1, y, MARGIN + dCol1, y + dRowH);
    doc.line(MARGIN + dCol1 + dCol2, y, MARGIN + dCol1 + dCol2, y + dRowH);
    doc.line(MARGIN + dCol1 + dCol2 + dCol3, y, MARGIN + dCol1 + dCol2 + dCol3, y + dRowH);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(toPdfAscii(entry.name).slice(0, 38), MARGIN + 2, y + 3.8);

    doc.setFont("helvetica", "bold");
    if (entry.status === "ng") doc.setTextColor(185, 28, 28);
    else if (entry.status === "ok") doc.setTextColor(21, 128, 61);
    else doc.setTextColor(100, 116, 139);
    doc.text(statusLabel(entry.status), MARGIN + dCol1 + dCol2 / 2, y + 3.8, {
      align: "center",
    });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(
      String(entry.affected_pcs),
      MARGIN + dCol1 + dCol2 + dCol3 / 2,
      y + 3.8,
      { align: "center" },
    );

    doc.setTextColor(71, 85, 105);
    doc.text(
      toPdfAscii(entry.observation, "-").slice(0, 52),
      MARGIN + dCol1 + dCol2 + dCol3 + 2,
      y + 3.8,
    );

    y += dRowH;
  }

  y += 4;

  // Section 3 — Defect summary / chart
  y = drawSectionHeading(doc, "3. Defect summary & frequency chart", y);
  y += 2;

  const kpiW = (CONTENT_W - 6) / 4;
  const kpis: Array<{ label: string; value: string; accent: [number, number, number] }> = [
    {
      label: "Inspected pcs",
      value: String(payload.summary.inspected_pcs),
      accent: [15, 23, 42],
    },
    {
      label: "Accepted pcs",
      value: String(payload.summary.accepted_pcs),
      accent: [21, 128, 61],
    },
    {
      label: "Rejected pcs*",
      value: String(payload.summary.rejected_pcs),
      accent: [185, 28, 28],
    },
    {
      label: "Rejection %",
      value: `${payload.summary.rejection_pct.toFixed(2)}%`,
      accent: payload.summary.rejection_pct > 0 ? [185, 28, 28] : [21, 128, 61],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = MARGIN + idx * (kpiW + 2);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(kx, y, kpiW, 13, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, kx + 2.5, y + 4.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, kx + 2.5, y + 10.6);
  });

  y += 15.5;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "*Count each rejected piece once. Rejection % = rejected pieces / inspected pieces x 100.",
    MARGIN,
    y,
  );
  y += 3.5;

  // Vector Horizontal Bar Chart (affected pieces by defect type)
  const ngDefects = payload.visual_defects
    .filter((d) => d.affected_pcs > 0)
    .sort((a, b) => b.affected_pcs - a.affected_pcs)
    .slice(0, 6);

  const chartBoxH = Math.max(24, ngDefects.length * 5.2 + 10);
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);
  doc.rect(MARGIN, y, CONTENT_W, chartBoxH, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text("Defect Frequency (Affected pcs by defect type)", MARGIN + 3, y + 5);

  if (ngDefects.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(21, 128, 61);
    doc.text("Zero visual moulding defects recorded in this inspection.", MARGIN + 3, y + 14);
  } else {
    const maxAffected = Math.max(...ngDefects.map((d) => d.affected_pcs), 1);
    const barLabelW = 48;
    const barMaxW = CONTENT_W - barLabelW - 22;
    let barY = y + 9.5;
    for (const d of ngDefects) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.text(toPdfAscii(d.name).slice(0, 28), MARGIN + 3, barY + 2.8);

      doc.setFillColor(241, 245, 249);
      doc.rect(MARGIN + barLabelW, barY, barMaxW, 3.4, "F");

      const fillW = Math.max(2, (d.affected_pcs / maxAffected) * barMaxW);
      doc.setFillColor(220, 38, 38);
      doc.rect(MARGIN + barLabelW, barY, fillW, 3.4, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(185, 28, 28);
      doc.text(String(d.affected_pcs), MARGIN + barLabelW + barMaxW + 3, barY + 2.8);
      barY += 5.2;
    }
  }

  drawSmartQcFooter(doc, plan);

  // =========================================================================
  // PAGE 2 OF 2
  // =========================================================================
  doc.addPage();

  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, 10, CONTENT_W, 13, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text("IN-PROCESS QUALITY INSPECTION REPORT", MARGIN + 3, 15.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text(toPdfAscii(companyName), MARGIN + 3, 20.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Report no. ${toPdfAscii(reportNo)}`, A4_W - MARGIN - 3, 15.5, {
    align: "right",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("2 of 2", A4_W - MARGIN - 3, 20.2, { align: "right" });

  // Sub-strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, 23, CONTENT_W, 6.2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Part no.: ${toPdfAscii(specs.product_name_part_no).slice(0, 36)}   |   Batch: ${toPdfAscii(batchLotNo).slice(0, 24)}   |   Inspection time: ${formatDateTimeShort(payload.production.date_time)}`,
    MARGIN + 2.5,
    27.2,
  );

  y = 33;

  // Section 4 — Critical dimensional inspection
  y = drawSectionHeading(doc, "4. Critical dimensional inspection", y);
  const dimCols = [44, 34, 36, 18, 18, 18, CONTENT_W - 168];
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, y, CONTENT_W, 5.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  const dimHeaders = [
    "Drawing ref. / Feature",
    "Nominal/Tol. (mm)",
    "Instrument/Gauge ID",
    "S1",
    "S2",
    "S3",
    "OK/NG",
  ];
  let cx = MARGIN;
  dimHeaders.forEach((h, i) => {
    doc.text(h, cx + 1.5, y + 4);
    cx += dimCols[i];
  });
  y += 5.8;

  const dimRows = payload.dimensions.slice(0, 6);
  if (dimRows.length === 0) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(MARGIN, y, CONTENT_W, 6, "D");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text("No dimensional checkpoints recorded.", MARGIN + 2, y + 4.1);
    y += 6;
  } else {
    for (const row of dimRows) {
      doc.setDrawColor(226, 232, 240);
      doc.rect(MARGIN, y, CONTENT_W, 5.8, "D");
      const vals = [
        toPdfAscii(row.drawing_ref).slice(0, 26),
        toPdfAscii(row.nominal_tol_mm).slice(0, 20),
        toPdfAscii(row.instrument_gauge_id).slice(0, 22),
        toPdfAscii(row.s1, "-").slice(0, 10),
        toPdfAscii(row.s2, "-").slice(0, 10),
        toPdfAscii(row.s3, "-").slice(0, 10),
        statusLabel(row.status),
      ];
      let dx = MARGIN;
      vals.forEach((val, idx) => {
        if (idx > 0) doc.line(dx, y, dx, y + 5.8);
        doc.setFont("helvetica", idx === 6 ? "bold" : "normal");
        doc.setFontSize(7);
        if (idx === 6 && row.status === "ng") doc.setTextColor(185, 28, 28);
        else if (idx === 6 && row.status === "ok") doc.setTextColor(21, 128, 61);
        else doc.setTextColor(15, 23, 42);
        doc.text(val, dx + 1.5, y + 4);
        dx += dimCols[idx];
      });
      y += 5.8;
    }
  }

  y += 4;

  // Section 5 — Assembly / Fitment / Gauge check
  y = drawSectionHeading(doc, "5. Assembly / Fitment / Gauge check", y);
  const fitCols = [42, 62, 22, CONTENT_W - 126];
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, y, CONTENT_W, 5.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  let fx = MARGIN;
  ["Check / Fixture ID", "Acceptance criteria", "OK/NG/N/A", "Observation"].forEach(
    (h, idx) => {
      doc.text(h, fx + 1.5, y + 4);
      fx += fitCols[idx];
    },
  );
  y += 5.8;

  const fitRows = payload.fitment_checks.slice(0, 5);
  if (fitRows.length === 0) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(MARGIN, y, CONTENT_W, 6, "D");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text("No fitment / gauge checks recorded.", MARGIN + 2, y + 4.1);
    y += 6;
  } else {
    for (const row of fitRows) {
      doc.setDrawColor(226, 232, 240);
      doc.rect(MARGIN, y, CONTENT_W, 5.8, "D");
      const vals = [
        toPdfAscii(row.check_fixture_id).slice(0, 24),
        toPdfAscii(row.acceptance_criteria).slice(0, 38),
        statusLabel(row.status),
        toPdfAscii(row.observation, "-").slice(0, 38),
      ];
      let fcx = MARGIN;
      vals.forEach((val, idx) => {
        if (idx > 0) doc.line(fcx, y, fcx, y + 5.8);
        doc.setFont("helvetica", idx === 2 ? "bold" : "normal");
        doc.setFontSize(7);
        if (idx === 2 && row.status === "ng") doc.setTextColor(185, 28, 28);
        else if (idx === 2 && row.status === "ok") doc.setTextColor(21, 128, 61);
        else doc.setTextColor(15, 23, 42);
        doc.text(val, fcx + 1.5, y + 4);
        fcx += fitCols[idx];
      });
      y += 5.8;
    }
  }

  y += 4;

  // Section 6 — Product photographs
  y = drawSectionHeading(doc, "6. Product photographs", y);
  y += 2;
  const photoBoxW = (CONTENT_W - 4) / 2;
  const photoBoxH = 52;
  drawImageBox(
    doc,
    MARGIN,
    y,
    photoBoxW,
    photoBoxH,
    "Approved master sample",
    masterImg,
    `Ref / Rev: ${toPdfAscii(payload.photo_meta.master_sample_ref || specs.master_sample_ref)} / ${toPdfAscii(specs.drawing_revision)}`,
  );
  drawImageBox(
    doc,
    MARGIN + photoBoxW + 4,
    y,
    photoBoxW,
    photoBoxH,
    "Actual production sample / Defect",
    actualImg,
    `Cavity / Location: ${toPdfAscii(payload.photo_meta.actual_photo_location || payload.production.cavity_nos)}`,
    log.is_duplicate_photo ? "DUPLICATE PHOTO FLAGGED" : undefined,
  );
  y += photoBoxH + 4;

  // Section 7 — Remarks / Corrective action
  y = drawSectionHeading(doc, "7. Remarks / Corrective action", y);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(MARGIN, y, CONTENT_W, 24, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text("Observation / Action taken:", MARGIN + 2.5, y + 4.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  const obsLines = doc.splitTextToSize(
    toPdfAscii(payload.remarks.observation_action_taken || log.notes, "-"),
    CONTENT_W - 46,
  );
  doc.text(obsLines.slice(0, 2), MARGIN + 42, y + 4.5);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(51, 65, 85);
  doc.text("Reinspection result:", MARGIN + 2.5, y + 14.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(
    toPdfAscii(payload.remarks.reinspection_result, "-").slice(0, 72),
    MARGIN + 42,
    y + 14.5,
  );

  doc.setFont("helvetica", "bold");
  doc.setTextColor(51, 65, 85);
  doc.text("Held quantity:", MARGIN + 2.5, y + 20.8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(
    payload.remarks.held_qty > 0 ? 185 : 15,
    payload.remarks.held_qty > 0 ? 28 : 23,
    payload.remarks.held_qty > 0 ? 28 : 42,
  );
  doc.text(`${payload.remarks.held_qty} pcs`, MARGIN + 42, y + 20.8);

  y += 28;

  // Section 8 — Inspection disposition and approval
  y = drawSectionHeading(doc, "8. Inspection disposition and approval", y);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(MARGIN, y, CONTENT_W, 9, "FD");
  drawVectorCheckbox(
    doc,
    MARGIN + 3,
    y + 2.7,
    disposition === "accepted",
    "Accepted / Continue production",
  );
  drawVectorCheckbox(
    doc,
    MARGIN + 78,
    y + 2.7,
    disposition === "hold",
    "Hold",
  );
  drawVectorCheckbox(
    doc,
    MARGIN + 114,
    y + 2.7,
    disposition === "rejected",
    "Rejected",
  );
  y += 11;

  const sigW = (CONTENT_W - 4) / 2;
  const sigH = 29;
  drawSignatureBox(
    doc,
    MARGIN,
    y,
    sigW,
    sigH,
    "Checked by (Line Inspector)",
    log.inspector_name || payload.production.operator_inspector,
    extractSignatureDataUrl(log.step_results),
    formatDateTimeShort(log.created_at),
  );
  drawSignatureBox(
    doc,
    MARGIN + sigW + 4,
    y,
    sigW,
    sigH,
    "Approved by (QA Manager)",
    log.approved_by_name || "Pending QA Approval",
    extractApprovedSignature(log),
    log.approved_at ? formatDateTimeShort(log.approved_at) : "Pending",
  );
  y += sigH + 3.5;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Do not release held material until authorised disposition. Mark non-applicable checks N/A.",
    MARGIN,
    y,
  );

  drawSmartQcFooter(doc, plan);

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const slug = sanitizeAuditFilenamePart(reportNo, "ipqc-report");
    doc.save(`internal-qc-${slug}.pdf`);
  }

  return doc;
}

/**
 * Mode B: Clean Export Customer Quality Inspection Certificate PDF.
 * Strictly strips internal corrective remarks, held quantities, and duplicate-photo warnings.
 */
export async function exportCustomerIpqcPdf(
  qr: QrCodeRow,
  log: InspectionLogRow,
  plan: PlanTier,
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const safe = buildCustomerSafeIpqcView(qr, log);
  const badge = getDispositionBadgeStyle(safe.disposition);

  const [masterImg, actualImg] = await Promise.all([
    fetchSafePdfImage(safe.masterSamplePhotoUrl),
    fetchSafePdfImage(safe.actualPhotoUrl),
  ]);

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, 10, CONTENT_W, 16, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text("QUALITY INSPECTION CERTIFICATE", MARGIN + 3.5, 16.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(toPdfAscii(safe.companyName), MARGIN + 3.5, 22.5);

  // Disposition pill
  doc.setFillColor(...badge.bgRgb);
  doc.rect(A4_W - MARGIN - 34, 13.5, 31, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...badge.rgb);
  doc.text(badge.label, A4_W - MARGIN - 18.5, 18.7, { align: "center" });

  let y = 30;

  // Certificate metadata & product specs
  y = drawSectionHeading(doc, "1. Certificate & Product Specifications", y);
  const metaRows: Array<[string, string, string, string]> = [
    ["Report No.", safe.reportNo, "Batch / Lot No.", safe.batchLotNo],
    [
      "Product / Part No.",
      safe.specs.product_name_part_no,
      "Inspection Date",
      formatDateTimeShort(safe.inspectedAt),
    ],
    [
      "Material / Grade",
      safe.specs.material_grade,
      "Drawing / Revision",
      safe.specs.drawing_revision,
    ],
    [
      "Colour / Masterbatch",
      safe.specs.colour_masterbatch,
      "Std. / Actual Weight",
      `${safe.specs.std_weight_g} g (${safe.specs.weight_tolerance}) / ${
        safe.production.actual_weight_g !== null
          ? `${safe.production.actual_weight_g} g`
          : "-"
      }`,
    ],
  ];

  const halfW = CONTENT_W / 2;
  const lblW = 36;
  const valW = halfW - lblW;
  for (const [l1, v1, l2, v2] of metaRows) {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN, y, lblW, 6.2, "FD");
    doc.setFillColor(255, 255, 255);
    doc.rect(MARGIN + lblW, y, valW, 6.2, "FD");
    doc.setFillColor(248, 250, 252);
    doc.rect(MARGIN + halfW, y, lblW, 6.2, "FD");
    doc.setFillColor(255, 255, 255);
    doc.rect(MARGIN + halfW + lblW, y, valW, 6.2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(toPdfAscii(l1), MARGIN + 2, y + 4.2);
    doc.text(toPdfAscii(l2), MARGIN + halfW + 2, y + 4.2);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(toPdfAscii(v1).slice(0, 32), MARGIN + lblW + 2, y + 4.2);
    doc.text(toPdfAscii(v2).slice(0, 32), MARGIN + halfW + lblW + 2, y + 4.2);
    y += 6.2;
  }

  y += 4;

  // Inspection Verification Summary
  y = drawSectionHeading(doc, "2. Verified Quality Inspection Summary", y);
  y += 2;
  const kpiW = (CONTENT_W - 6) / 4;
  [
    ["Inspected Qty", String(safe.summary.inspected_pcs)],
    ["Accepted Qty", String(safe.summary.accepted_pcs)],
    ["Rejected Qty", String(safe.summary.rejected_pcs)],
    ["Acceptance Rate", `${(100 - safe.summary.rejection_pct).toFixed(2)}%`],
  ].forEach(([lbl, val], idx) => {
    const kx = MARGIN + idx * (kpiW + 2);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(kx, y, kpiW, 12.5, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, kx + 2.5, y + 4.3);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(val, kx + 2.5, y + 10.2);
  });
  y += 15;

  const visualPassCount = safe.visualDefects.filter((d) => d.status !== "ng").length;
  const dimPassCount = safe.dimensions.filter((d) => d.status !== "ng").length;
  const fitPassCount = safe.fitmentChecks.filter((f) => f.status !== "ng").length;

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);
  doc.rect(MARGIN, y, CONTENT_W, 16, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Visual Inspection: ${visualPassCount}/${safe.visualDefects.length || 12} checks conformed`,
    MARGIN + 3,
    y + 5.2,
  );
  doc.text(
    `Dimensional Inspection: ${dimPassCount}/${safe.dimensions.length} checkpoints within drawing tolerance`,
    MARGIN + 3,
    y + 10,
  );
  doc.text(
    `Fitment / Functional Gauge: ${fitPassCount}/${safe.fitmentChecks.length} checks passed`,
    MARGIN + 3,
    y + 14.5,
  );
  y += 20;

  // Dimensions table (compact)
  if (safe.dimensions.length > 0) {
    y = drawSectionHeading(doc, "3. Dimensional Verification", y);
    for (const dim of safe.dimensions.slice(0, 5)) {
      doc.setDrawColor(226, 232, 240);
      doc.rect(MARGIN, y, CONTENT_W, 5.8, "D");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(toPdfAscii(dim.drawing_ref).slice(0, 32), MARGIN + 2, y + 4);
      doc.text(toPdfAscii(dim.nominal_tol_mm).slice(0, 22), MARGIN + 58, y + 4);
      doc.text(
        `S1: ${toPdfAscii(dim.s1, "-")} | S2: ${toPdfAscii(dim.s2, "-")} | S3: ${toPdfAscii(dim.s3, "-")}`.slice(
          0,
          44,
        ),
        MARGIN + 102,
        y + 4,
      );
      doc.setFont("helvetica", "bold");
      doc.setTextColor(dim.status === "ng" ? 185 : 21, dim.status === "ng" ? 28 : 128, dim.status === "ng" ? 28 : 61);
      doc.text(statusLabel(dim.status), A4_W - MARGIN - 3, y + 4, { align: "right" });
      y += 5.8;
    }
    y += 4;
  }

  // Photos (NO duplicate photo warning on customer export)
  y = drawSectionHeading(doc, "4. Visual Sample Verification", y);
  y += 2;
  const pW = (CONTENT_W - 4) / 2;
  const pH = 54;
  drawImageBox(
    doc,
    MARGIN,
    y,
    pW,
    pH,
    "Approved Master Sample",
    masterImg,
    `Ref: ${toPdfAscii(safe.masterSampleRef)} | ${toPdfAscii(safe.specs.drawing_revision)}`,
  );
  drawImageBox(
    doc,
    MARGIN + pW + 4,
    y,
    pW,
    pH,
    "Verified Production Sample",
    actualImg,
    `Batch: ${toPdfAscii(safe.batchLotNo)}`,
  );
  y += pH + 5;

  // QA Sign-Off
  y = drawSectionHeading(doc, "5. Final Disposition & QA Sign-Off", y);
  y += 2;
  const sigW = (CONTENT_W - 4) / 2;
  drawSignatureBox(
    doc,
    MARGIN,
    y,
    sigW,
    29,
    "Inspected By",
    safe.checkedByName,
    safe.checkedBySignature,
    formatDateTimeShort(safe.inspectedAt),
  );
  drawSignatureBox(
    doc,
    MARGIN + sigW + 4,
    y,
    sigW,
    29,
    "Approved By (QA Authority)",
    safe.approvedByName || "Pending QA Approval",
    safe.approvedBySignature,
    safe.approvedAt ? formatDateTimeShort(safe.approvedAt) : "Pending",
  );

  drawSmartQcFooter(
    doc,
    plan,
    `${toPdfAscii(safe.companyName)}  |  Certificate ${toPdfAscii(safe.reportNo)}`,
  );

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const slug = sanitizeAuditFilenamePart(safe.reportNo, "certificate");
    doc.save(`customer-qc-${slug}.pdf`);
  }

  return doc;
}

/**
 * Consolidated Batch / Lot IPQC PDF combining all checks for a single Batch/Lot No.
 * Respects `mode === 'internal' | 'customer'` redaction and plan watermark rules.
 */
export async function exportBatchIpqcPdf(
  qr: QrCodeRow,
  logsForBatch: InspectionLogRow[],
  mode: "internal" | "customer",
  plan: PlanTier,
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const agg = aggregateBatchIpqcLogs(logsForBatch);
  const latestRun = agg.runs.length > 0 ? agg.runs[agg.runs.length - 1] : null;
  const { specs } = resolveSnapshotSpecs(qr, latestRun?.log ?? null);
  const companyName = specs.company_name.trim() || qr.title;
  const badge = getDispositionBadgeStyle(agg.latestDisposition);

  const masterUrl =
    latestRun?.payload.photo_meta.master_sample_photo_url ||
    specs.master_sample_photo_url;
  const actualUrl = latestRun ? inspectionLink(latestRun.log) : null;
  const [masterImg, actualImg] = await Promise.all([
    fetchSafePdfImage(masterUrl),
    fetchSafePdfImage(actualUrl),
  ]);

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, 10, CONTENT_W, 15, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(
    mode === "internal"
      ? "BATCH / LOT CONSOLIDATED IPQC REPORT"
      : "BATCH / LOT QUALITY INSPECTION CERTIFICATE",
    MARGIN + 3,
    16,
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${toPdfAscii(companyName)}  |  Batch/Lot: ${toPdfAscii(agg.batchLotNo)}  |  Part: ${toPdfAscii(specs.product_name_part_no)}`,
    MARGIN + 3,
    21.5,
  );

  doc.setFillColor(...badge.bgRgb);
  doc.rect(A4_W - MARGIN - 31, 13, 28, 7.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...badge.rgb);
  doc.text(badge.label, A4_W - MARGIN - 17, 18, { align: "center" });

  let y = 29;

  // Aggregate Batch KPIs
  y = drawSectionHeading(doc, "1. Batch / Lot Aggregate Summary", y);
  y += 2;
  const kpiW = (CONTENT_W - 8) / 5;
  const kpiList: Array<[string, string]> = [
    ["Total Checks", String(agg.totalChecks)],
    ["Inspected Pcs", String(agg.totalInspectedPcs)],
    ["Accepted Pcs", String(agg.totalAcceptedPcs)],
    ["Rejected Pcs", String(agg.totalRejectedPcs)],
    ["Combined Rej. %", `${agg.combinedRejectionPct.toFixed(2)}%`],
  ];
  kpiList.forEach(([lbl, val], idx) => {
    const kx = MARGIN + idx * (kpiW + 2);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(kx, y, kpiW, 12.5, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, kx + 2, y + 4.3);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(val, kx + 2, y + 10.2);
  });
  y += 16;

  if (mode === "internal" && agg.totalHeldQty > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(185, 28, 28);
    doc.text(`Total Held Quantity Across Lot: ${agg.totalHeldQty} pcs`, MARGIN, y);
    y += 5;
  }

  // Chronological runs table
  y = drawSectionHeading(doc, "2. Chronological Inspection Runs", y);
  const runCols = [20, 34, 17, 17, 17, 16, 21, 22, CONTENT_W - 164];
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, y, CONTENT_W, 5.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(51, 65, 85);
  let rx = MARGIN;
  [
    "Time",
    "Report No.",
    "Insp.",
    "Acc.",
    "Rej.",
    "Rej.%",
    "Disposition",
    "Checked By",
    "Approved By",
  ].forEach((h, i) => {
    doc.text(h, rx + 1.2, y + 4);
    rx += runCols[i];
  });
  y += 5.8;

  for (const run of agg.runs) {
    if (y > A4_H - 30) {
      drawSmartQcFooter(doc, plan);
      doc.addPage();
      y = 16;
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(MARGIN, y, CONTENT_W, 5.8, "D");
    const cells = [
      run.timeLabel,
      toPdfAscii(run.reportNo).slice(0, 19),
      String(run.inspectedPcs),
      String(run.acceptedPcs),
      String(run.rejectedPcs),
      `${run.rejectionPct.toFixed(1)}%`,
      run.disposition.toUpperCase(),
      toPdfAscii(run.checkedBy).slice(0, 12),
      toPdfAscii(run.approvedBy, "Pending").slice(0, 12),
    ];
    let cx = MARGIN;
    cells.forEach((val, idx) => {
      if (idx > 0) doc.line(cx, y, cx, y + 5.8);
      doc.setFont("helvetica", idx === 6 ? "bold" : "normal");
      doc.setFontSize(6.8);
      if (idx === 6) {
        const st = getDispositionBadgeStyle(run.disposition);
        doc.setTextColor(...st.rgb);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(val, cx + 1.2, y + 4);
      cx += runCols[idx];
    });
    y += 5.8;
  }

  y += 5;
  if (y + 58 > A4_H - 18) {
    drawSmartQcFooter(doc, plan);
    doc.addPage();
    y = 16;
  }

  // Representative Photo Proof
  y = drawSectionHeading(doc, "3. Lot Verification Photographs", y);
  y += 2;
  const pW = (CONTENT_W - 4) / 2;
  const pH = 50;
  drawImageBox(
    doc,
    MARGIN,
    y,
    pW,
    pH,
    "Approved Master Sample",
    masterImg,
    `Ref: ${toPdfAscii(specs.master_sample_ref)} | ${toPdfAscii(specs.drawing_revision)}`,
  );
  drawImageBox(
    doc,
    MARGIN + pW + 4,
    y,
    pW,
    pH,
    "Latest Production Sample",
    actualImg,
    `Batch: ${toPdfAscii(agg.batchLotNo)}`,
    mode === "internal" && latestRun?.log.is_duplicate_photo
      ? "DUPLICATE PHOTO FLAGGED"
      : undefined,
  );

  drawSmartQcFooter(
    doc,
    plan,
    `${toPdfAscii(companyName)}  |  Batch ${toPdfAscii(agg.batchLotNo)} (${mode.toUpperCase()})`,
  );

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const slug = sanitizeAuditFilenamePart(agg.batchLotNo, "batch");
    doc.save(`batch-${mode}-qc-${slug}.pdf`);
  }

  return doc;
}
