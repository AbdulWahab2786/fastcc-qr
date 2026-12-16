import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { dispatchPendingWebhookDeliveries } from "@/lib/agent-ops/webhook-dispatcher";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  getVerifiedStaffGrant,
  WORKER_SESSION_COOKIE_NAME,
} from "@/lib/worker-session";
import type { EquipmentStatus, InspectionStatus, Json } from "@/types/database";

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/i;
const INSPECTION_PHOTOS_PATH_PREFIX =
  "/storage/v1/object/public/inspection-photos/";

function sanitizeInspectionPhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const supabaseBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(
    /\/+$/,
    "",
  );
  if (!supabaseBaseUrl) return null;

  try {
    const parsed = new URL(trimmed);
    const expectedOrigin = new URL(supabaseBaseUrl).origin;
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== expectedOrigin ||
      !parsed.pathname.startsWith(INSPECTION_PHOTOS_PATH_PREFIX)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

interface SubmitInspectionBody {
  qrCodeId?: unknown;
  inspectorName?: unknown;
  status?: unknown;
  equipmentStatus?: unknown;
  notes?: unknown;
  photoUrl?: unknown;
  photoHash?: unknown;
  stepResults?: unknown;
}

function isInspectionStatus(val: unknown): val is InspectionStatus {
  return val === "pass" || val === "fail" || val === "issue";
}

function isEquipmentStatus(val: unknown): val is EquipmentStatus {
  return val === "ok" || val === "maintenance" || val === "faulty";
}

function isMissingColumnError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    (typeof err.message === "string" &&
      (err.message.includes("does not exist") ||
        err.message.includes("schema cache")))
  );
}

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  let body: SubmitInspectionBody;
  try {
    body = (await request.json()) as SubmitInspectionBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const qrCodeId =
    typeof body.qrCodeId === "string" ? body.qrCodeId.trim() : "";
  const rawInspectorName =
    typeof body.inspectorName === "string" ? body.inspectorName.trim() : "";
  const status: InspectionStatus = isInspectionStatus(body.status)
    ? body.status
    : "pass";
  const equipmentStatus: EquipmentStatus = isEquipmentStatus(
    body.equipmentStatus,
  )
    ? body.equipmentStatus
    : "ok";
  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 2000)
      : null;
  const photoUrl = sanitizeInspectionPhotoUrl(body.photoUrl);
  const photoHash =
    typeof body.photoHash === "string" &&
    SHA256_HEX_PATTERN.test(body.photoHash.trim())
      ? body.photoHash.trim().toLowerCase()
      : null;
  const stepResults = (body.stepResults ?? {}) as Json;

  if (!qrCodeId) {
    return NextResponse.json(
      { error: "Missing qrCodeId." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const db = admin ?? (await createClient());

  const { data: qrRow, error: qrError } = await db
    .from("qr_codes")
    .select("id, user_id")
    .eq("id", qrCodeId)
    .maybeSingle();

  if (qrError || !qrRow) {
    return NextResponse.json(
      { error: "QR code not found." },
      { status: 404 },
    );
  }

  let verifiedStaffId: string | null = null;
  let finalInspectorName = rawInspectorName;

  if (qrRow.user_id) {
    let requirePin = false;
    let pinVersion = 1;

    if (admin) {
      const { data: ws } = await admin
        .from("workspace_settings")
        .select("require_staff_pin, pin_version")
        .eq("owner_id", qrRow.user_id)
        .maybeSingle();
      requirePin = ws?.require_staff_pin ?? false;
      pinVersion = ws?.pin_version ?? 1;
    } else {
      const { data: reqRows } = await db.rpc("get_qr_pin_requirement", {
        p_owner_id: qrRow.user_id,
      });
      const first = Array.isArray(reqRows) ? reqRows[0] : null;
      requirePin = first?.require_staff_pin ?? false;
      pinVersion = first?.pin_version ?? 1;
    }

    if (requirePin) {
      if (!admin) {
        return NextResponse.json(
          {
            error:
              "PIN-protected submission requires SUPABASE_SERVICE_ROLE_KEY.",
          },
          { status: 503 },
        );
      }

      const cookieStore = await cookies();
      const rawCookie = cookieStore.get(WORKER_SESSION_COOKIE_NAME)?.value;
      const grant = getVerifiedStaffGrant(
        rawCookie,
        qrRow.user_id,
        pinVersion,
      );

      if (!grant) {
        return NextResponse.json(
          { error: "Staff PIN verification required.", pinRequired: true },
          { status: 401 },
        );
      }

      const { data: activeStaff } = await admin
        .from("staff_pins")
        .select("id, staff_name, is_active")
        .eq("id", grant.staffId)
        .eq("owner_id", qrRow.user_id)
        .maybeSingle();

      if (!activeStaff || !activeStaff.is_active) {
        return NextResponse.json(
          { error: "Staff PIN access has been revoked.", pinRequired: true },
          { status: 401 },
        );
      }

      verifiedStaffId = activeStaff.id;
      finalInspectorName = activeStaff.staff_name;
    }
  }

  if (!finalInspectorName) {
    return NextResponse.json(
      { error: "Worker name is required." },
      { status: 400 },
    );
  }

  // Server-authoritative duplicate photo hash detection
  let isDuplicatePhoto = false;
  if (photoHash && admin) {
    let dupQuery = admin
      .from("inspection_logs")
      .select("id")
      .eq("photo_hash", photoHash)
      .limit(1);

    if (qrRow.user_id) {
      const { data: ownerQrs } = await admin
        .from("qr_codes")
        .select("id")
        .eq("user_id", qrRow.user_id);
      const ownerQrIds = (ownerQrs ?? []).map((q) => q.id);
      if (ownerQrIds.length > 0) {
        dupQuery = dupQuery.in("qr_code_id", ownerQrIds);
      } else {
        dupQuery = dupQuery.eq("qr_code_id", qrRow.id);
      }
    } else {
      dupQuery = dupQuery.eq("qr_code_id", qrRow.id);
    }

    const { data: dupRows, error: dupError } = await dupQuery;
    isDuplicatePhoto =
      !dupError && Array.isArray(dupRows) && dupRows.length > 0;
  }

  const submittedAt = new Date().toISOString();
  const basePayload = {
    qr_code_id: qrRow.id,
    inspector_name: finalInspectorName,
    status,
    equipment_status: equipmentStatus,
    notes,
    ...(photoUrl ? { photo_url: photoUrl } : {}),
    step_results: stepResults,
  };

  let { error: insertError } = await db.from("inspection_logs").insert({
    ...basePayload,
    ...(photoHash ? { photo_hash: photoHash } : {}),
    is_duplicate_photo: isDuplicatePhoto,
    ...(verifiedStaffId ? { verified_staff_id: verifiedStaffId } : {}),
  });

  if (isMissingColumnError(insertError)) {
    // Allow unlocked worker submissions to succeed even before migration 007 is applied.
    const retry = await db.from("inspection_logs").insert(basePayload);
    insertError = retry.error;
  }

  if (insertError) {
    return NextResponse.json(
      { error: insertError.message || "Could not save inspection log." },
      { status: 500 },
    );
  }

  if (admin && finalInspectorName) {
    try {
      await admin
        .from("qr_codes")
        .update({ last_scanned_by: finalInspectorName })
        .eq("id", qrRow.id);
    } catch {
      // Ignore if migration 007 (last_scanned_by) is not yet applied.
    }
  }

  if (admin && qrRow.user_id) {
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
  });
}
