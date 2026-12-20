import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { dispatchPendingWebhookDeliveries } from "@/lib/agent-ops/webhook-dispatcher";
import { inspectionAccess } from "@/lib/inspection-access";
import { acceptedPhoto, PRIVATE_BUCKET, proofKey } from "@/lib/inspection-photo";
import {
  extractIpqcConfig,
  generateIpqcReportNo,
  isIpqcDisposition,
  mapDispositionToEquipmentStatus,
  sanitizeIpqcPayload,
  type IpqcProductSpecs,
  type IpqcSubmissionPayload,
} from "@/lib/ipqc-schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { WORKER_SESSION_COOKIE_NAME } from "@/lib/worker-session";
import type {
  Database,
  EquipmentStatus,
  InspectionStatus,
  IpqcDisposition,
  Json,
} from "@/types/database";

interface SubmitInspectionBody {
  qrCodeId?: unknown;
  inspectorName?: unknown;
  status?: unknown;
  equipmentStatus?: unknown;
  notes?: unknown;
  photoUrl?: unknown;
  photoHash?: unknown;
  stepResults?: unknown;
  batch_lot_no?: unknown;
  disposition?: unknown;
  ipqc_payload?: unknown;
  report_no?: unknown;
  product_name?: unknown;
  selected_product_id?: unknown;
}

interface ProductSnapshotPayload {
  mode: "library" | "custom" | "qr_default";
  product_id: string | null;
  product_name: string;
  ipqc_specs: IpqcProductSpecs;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeProductSnapshot(
  rawIpqcPayload: unknown,
  fallbackProductName: string,
): ProductSnapshotPayload | null {
  if (!isPlainRecord(rawIpqcPayload)) return null;
  const rawSnap = rawIpqcPayload.product_snapshot;
  if (!isPlainRecord(rawSnap) && !fallbackProductName) return null;

  const snapObj = isPlainRecord(rawSnap) ? rawSnap : {};
  const rawMode = snapObj.mode;
  const mode: ProductSnapshotPayload["mode"] =
    rawMode === "library" || rawMode === "custom" ? rawMode : "qr_default";
  const productId =
    mode === "library" && typeof snapObj.product_id === "string" && snapObj.product_id.trim()
      ? snapObj.product_id.trim().slice(0, 64)
      : null;
  const rawName =
    typeof snapObj.product_name === "string" && snapObj.product_name.trim()
      ? snapObj.product_name.trim().slice(0, 160)
      : fallbackProductName;
  const extracted = extractIpqcConfig({
    ipqc_specs: isPlainRecord(snapObj.ipqc_specs) ? snapObj.ipqc_specs : {},
  }).ipqc_specs;

  const specs: IpqcProductSpecs =
    mode === "custom"
      ? {
          ...extracted,
          master_sample_photo_url: "",
          master_sample_ref: "",
        }
      : extracted;

  return {
    mode,
    product_id: productId,
    product_name: rawName || specs.product_name_part_no,
    ipqc_specs: specs,
  };
}

function isInspectionStatus(val: unknown): val is InspectionStatus {
  return val === "pass" || val === "fail" || val === "issue";
}

function isEquipmentStatus(val: unknown): val is EquipmentStatus {
  return val === "ok" || val === "maintenance" || val === "faulty";
}

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  let body: SubmitInspectionBody;
  let file: File | null = null;
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await request.formData();
      body = JSON.parse(String(form.get("inspection"))) as SubmitInspectionBody;
      const photo = form.get("photo");
      if (photo !== null && !(photo instanceof File)) throw new Error();
      file = photo;
    } else {
      body = (await request.json()) as SubmitInspectionBody;
    }
    if (!body || body.photoUrl != null || body.photoHash != null) {
      throw new Error();
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid inspection. Refresh and retry." },
      { status: 400 },
    );
  }

  const hasIpqcPayload =
    body.ipqc_payload !== undefined && body.ipqc_payload !== null;

  let status: InspectionStatus;
  let equipmentStatus: EquipmentStatus;
  let ipqcReportNo: string | null = null;
  let ipqcBatchLotNo: string | null = null;
  let ipqcDisposition: IpqcDisposition | null = null;
  let sanitizedIpqcPayload: IpqcSubmissionPayload | null = null;
  let productSnapshot: ProductSnapshotPayload | null = null;
  const rawProductName =
    typeof body.product_name === "string"
      ? body.product_name.trim().slice(0, 160)
      : "";
  const rawSelectedProductId =
    typeof body.selected_product_id === "string" && body.selected_product_id.trim()
      ? body.selected_product_id.trim().slice(0, 64)
      : null;

  if (hasIpqcPayload) {
    const rawBatchLot =
      typeof body.batch_lot_no === "string" ? body.batch_lot_no.trim() : "";
    if (!rawBatchLot) {
      return NextResponse.json(
        { error: "Batch / Lot No. is required for IPQC inspection." },
        { status: 400 },
      );
    }
    if (!isIpqcDisposition(body.disposition)) {
      return NextResponse.json(
        {
          error:
            "Valid disposition ('accepted', 'hold', or 'rejected') is required for IPQC inspection.",
        },
        { status: 400 },
      );
    }

    ipqcBatchLotNo = rawBatchLot.slice(0, 120);
    ipqcDisposition = body.disposition;
    sanitizedIpqcPayload = sanitizeIpqcPayload(body.ipqc_payload);
    productSnapshot = sanitizeProductSnapshot(body.ipqc_payload, rawProductName);

    const rawReportNo =
      typeof body.report_no === "string" ? body.report_no.trim() : "";
    ipqcReportNo = rawReportNo
      ? rawReportNo.slice(0, 48)
      : generateIpqcReportNo();

    const mappedStatus = mapDispositionToEquipmentStatus(ipqcDisposition);
    equipmentStatus = mappedStatus.equipment_status;
    status = mappedStatus.status;
  } else {
    if (!isInspectionStatus(body.status) || !isEquipmentStatus(body.equipmentStatus)) {
      return NextResponse.json(
        { error: "Invalid inspection. Refresh and retry." },
        { status: 400 },
      );
    }
    status = body.status;
    equipmentStatus = body.equipmentStatus;
  }

  const qrCodeId =
    typeof body.qrCodeId === "string" ? body.qrCodeId.trim() : "";
  const rawInspectorName =
    typeof body.inspectorName === "string" ? body.inspectorName.trim() : "";
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 2000)
      : null;
  const stepResults = (body.stepResults ?? {}) as Json;

  if (!qrCodeId) {
    return NextResponse.json(
      { error: "Missing qrCodeId." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }

  const { data: qrRow, error: qrError } = await admin
    .from("qr_codes")
    .select("id, user_id, config_json")
    .eq("id", qrCodeId)
    .maybeSingle();

  if (qrError) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  if (!qrRow) {
    return NextResponse.json(
      { error: "QR code not found." },
      { status: 404 },
    );
  }

  const cookie = (await cookies()).get(WORKER_SESSION_COOKIE_NAME)?.value;
  const access = await inspectionAccess(admin, qrRow.user_id, cookie);
  if (access.status === 409) {
    return NextResponse.json(
      { error: "Workspace deletion is in progress. Submissions are disabled." },
      { status: 409 },
    );
  }
  if (access.status !== 200) {
    return NextResponse.json(
      {
        error: "Could not verify worker access.",
        pinRequired: access.status === 401,
      },
      { status: access.status },
    );
  }

  let finalInspectorName =
    access.staff?.staff_name ??
    rawInspectorName ??
    "";
  if (!finalInspectorName && sanitizedIpqcPayload?.production.operator_inspector) {
    finalInspectorName = sanitizedIpqcPayload.production.operator_inspector;
  }

  if (!finalInspectorName) {
    return NextResponse.json(
      { error: "Worker name is required." },
      { status: 400 },
    );
  }

  if (sanitizedIpqcPayload) {
    sanitizedIpqcPayload = {
      ...sanitizedIpqcPayload,
      production: {
        ...sanitizedIpqcPayload.production,
        operator_inspector: finalInspectorName,
      },
    };
  }

  if (file && !qrRow.user_id) {
    return NextResponse.json(
      {
        error:
          "Guest QRs cannot store photos. Submit without a photo or ask for a workspace QR.",
      },
      { status: 422 },
    );
  }

  const id = randomUUID();
  const photo = file ? await acceptedPhoto(file) : null;
  if (file && !photo) {
    return NextResponse.json(
      { error: "Use JPEG, PNG or WebP up to 4 MiB." },
      { status: file.size > 4194304 ? 413 : 400 },
    );
  }

  let uploadedKey: string | null = null;
  if (photo) {
    uploadedKey = proofKey(qrRow.user_id, qrRow.id, id);
    const upload = await admin.storage
      .from(PRIVATE_BUCKET)
      .upload(uploadedKey, photo.bytes, {
        contentType: photo.mime,
        cacheControl: "0",
        upsert: false,
      });
    if (upload.error || !upload.data) {
      return NextResponse.json(
        { error: "Photo upload failed.", reference: id },
        { status: 503 },
      );
    }
  }

  const persistedIpqcPayload =
    sanitizedIpqcPayload && productSnapshot
      ? { ...sanitizedIpqcPayload, product_snapshot: productSnapshot }
      : sanitizedIpqcPayload;

  const ipqcColumns =
    persistedIpqcPayload && ipqcReportNo && ipqcBatchLotNo && ipqcDisposition
      ? {
          report_no: ipqcReportNo,
          batch_lot_no: ipqcBatchLotNo,
          disposition: ipqcDisposition,
          ipqc_payload: persistedIpqcPayload as unknown as Json,
        }
      : {};

  const resolvedProductName =
    productSnapshot?.product_name || rawProductName || null;

  const baseInsertRow: Database["public"]["Tables"]["inspection_logs"]["Insert"] = {
    id,
    qr_code_id: qrRow.id,
    inspector_name: finalInspectorName,
    status,
    equipment_status: equipmentStatus,
    notes,
    photo_url: photo ? "/api/inspection-photo/" + id : null,
    photo_hash: photo?.hash ?? null,
    verified_staff_id: access.staff?.id ?? null,
    ...(access.staff ? { verified_pin_version: access.staff.pinVersion } : {}),
    step_results: stepResults,
    ...ipqcColumns,
  };

  // Migration 011 checks current access, deletion fencing (013), and duplicate flag at insert.
  // On ambiguous failure preserve any uploaded proof for private reconciliation.
  let { data: saved, error } = await admin
    .from("inspection_logs")
    .insert(
      resolvedProductName
        ? { ...baseInsertRow, product_name: resolvedProductName }
        : baseInsertRow,
    )
    .select("created_at,is_duplicate_photo")
    .single();

  // Graceful fallback if migration 011 (`product_name` column) is not yet applied.
  if (
    error &&
    resolvedProductName &&
    (error.code === "42703" ||
      (typeof error.message === "string" &&
        error.message.toLowerCase().includes("product_name")))
  ) {
    const retry = await admin
      .from("inspection_logs")
      .insert(baseInsertRow)
      .select("created_at,is_duplicate_photo")
      .single();
    saved = retry.data;
    error = retry.error;
  }

  if (error || !saved) {
    const errMsg = typeof error?.message === "string" ? error.message : "";
    if (errMsg.includes("Workspace deletion in progress")) {
      if (uploadedKey) {
        await admin.storage
          .from(PRIVATE_BUCKET)
          .remove([uploadedKey])
          .catch(() => {});
      }
      return NextResponse.json(
        { error: "Workspace deletion is in progress. Submissions are disabled." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Inspection not confirmed.", reference: id },
      { status: 503 },
    );
  }

  const submittedAt = saved.created_at;
  const isDuplicatePhoto = saved.is_duplicate_photo;

  if (qrRow.user_id) {
    try {
      const switchedLibraryId =
        rawSelectedProductId ||
        (productSnapshot?.mode === "library" ? productSnapshot.product_id : null);
      const existingConfig = isPlainRecord(qrRow.config_json)
        ? qrRow.config_json
        : {};
      const existingIpqcMeta = isPlainRecord(existingConfig.ipqc)
        ? existingConfig.ipqc
        : {};
      const currentActiveProductId =
        typeof existingIpqcMeta.active_product_id === "string"
          ? existingIpqcMeta.active_product_id
          : null;

      const nextConfigJson =
        switchedLibraryId && switchedLibraryId !== currentActiveProductId
          ? ({
              ...existingConfig,
              ipqc: {
                ...existingIpqcMeta,
                active_product_id: switchedLibraryId,
              },
            } as Json)
          : undefined;

      await admin
        .from("qr_codes")
        .update({
          last_scanned_by: finalInspectorName,
          ...(nextConfigJson ? { config_json: nextConfigJson } : {}),
        })
        .eq("id", qrRow.id);
    } catch {
      // Non-fatal if metadata update fails.
    }

    const ownerId = qrRow.user_id;
    after(async () => {
      try {
        await dispatchPendingWebhookDeliveries({ ownerId, limit: 10 });
      } catch {
        // Non-fatal: cron/sweep fallback delivers pending outbox items.
      }
    });
  }

  return NextResponse.json({
    ok: true,
    inspectorName: finalInspectorName,
    isDuplicatePhoto,
    submittedAt,
    ...(ipqcReportNo ? { report_no: ipqcReportNo } : {}),
  });
}
