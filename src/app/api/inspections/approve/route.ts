import { NextResponse } from "next/server";
import {
  isIpqcDisposition,
  mapDispositionToEquipmentStatus,
} from "@/lib/ipqc-schema";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { isUuid } from "@/types/qr";

const SIGNATURE_DATA_URL_PATTERN =
  /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const MAX_SIGNATURE_DATA_LEN = 250_000;

interface ApproveInspectionBody {
  logId?: unknown;
  disposition?: unknown;
  approvedByName?: unknown;
  approvedSignatureData?: unknown;
  reinspectionResult?: unknown;
}

function isJsonRecord(
  value: Json | unknown,
): value is Record<string, Json | undefined> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase environment is not configured." },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: ApproveInspectionBody;
  try {
    body = (await request.json()) as ApproveInspectionBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const logId = typeof body.logId === "string" ? body.logId.trim() : "";
  if (!isUuid(logId)) {
    return NextResponse.json(
      { error: "Valid logId is required." },
      { status: 400 },
    );
  }

  if (!isIpqcDisposition(body.disposition)) {
    return NextResponse.json(
      { error: "Disposition must be 'accepted', 'hold', or 'rejected'." },
      { status: 400 },
    );
  }

  const approvedByName =
    typeof body.approvedByName === "string"
      ? body.approvedByName.trim().slice(0, 120)
      : "";
  if (!approvedByName) {
    return NextResponse.json(
      { error: "Approved by name is required." },
      { status: 400 },
    );
  }

  let approvedSignatureData: string | null = null;
  if (
    typeof body.approvedSignatureData === "string" &&
    body.approvedSignatureData.trim().length > 0
  ) {
    const trimmedSig = body.approvedSignatureData.trim();
    if (
      trimmedSig.length > MAX_SIGNATURE_DATA_LEN ||
      !SIGNATURE_DATA_URL_PATTERN.test(trimmedSig)
    ) {
      return NextResponse.json(
        { error: "Invalid signature format. Expected compact PNG data URL." },
        { status: 400 },
      );
    }
    approvedSignatureData = trimmedSig;
  }

  const reinspectionResult =
    typeof body.reinspectionResult === "string"
      ? body.reinspectionResult.trim().slice(0, 300)
      : undefined;

  // Fetch the inspection log and verify ownership of the parent qr_codes row.
  const { data: existingLog, error: logError } = await supabase
    .from("inspection_logs")
    .select("*")
    .eq("id", logId)
    .maybeSingle();

  if (logError || !existingLog) {
    return NextResponse.json(
      { error: "Inspection log not found." },
      { status: 404 },
    );
  }

  const { data: parentQr, error: qrError } = await supabase
    .from("qr_codes")
    .select("id, user_id")
    .eq("id", existingLog.qr_code_id)
    .maybeSingle();

  if (qrError || !parentQr) {
    return NextResponse.json(
      { error: "Parent QR asset not found." },
      { status: 404 },
    );
  }

  if (parentQr.user_id !== user.id) {
    return NextResponse.json(
      { error: "Forbidden: you do not own this inspection asset." },
      { status: 403 },
    );
  }

  const mapped = mapDispositionToEquipmentStatus(body.disposition);
  const approvedAt = new Date().toISOString();

  let nextIpqcPayload = existingLog.ipqc_payload;
  if (reinspectionResult !== undefined) {
    const basePayload = isJsonRecord(existingLog.ipqc_payload)
      ? { ...existingLog.ipqc_payload }
      : {};
    const baseRemarks = isJsonRecord(basePayload.remarks)
      ? { ...basePayload.remarks }
      : {};
    baseRemarks.reinspection_result = reinspectionResult;
    basePayload.remarks = baseRemarks;
    nextIpqcPayload = basePayload as Json;
  }

  const { data: updatedLog, error: updateLogError } = await supabase
    .from("inspection_logs")
    .update({
      disposition: body.disposition,
      equipment_status: mapped.equipment_status,
      status: mapped.status,
      approved_by_name: approvedByName,
      approved_signature_data: approvedSignatureData,
      approved_at: approvedAt,
      ipqc_payload: nextIpqcPayload,
    })
    .eq("id", logId)
    .select("*")
    .single();

  if (updateLogError || !updatedLog) {
    return NextResponse.json(
      { error: updateLogError?.message || "Failed to update inspection log." },
      { status: 500 },
    );
  }

  const { error: updateQrError } = await supabase
    .from("qr_codes")
    .update({
      current_status: mapped.equipment_status,
    })
    .eq("id", parentQr.id)
    .eq("user_id", user.id);

  if (updateQrError) {
    return NextResponse.json(
      {
        error:
          updateQrError.message ||
          "Approved log, but failed to sync parent equipment status.",
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    log: updatedLog,
    current_status: mapped.equipment_status,
  });
}
