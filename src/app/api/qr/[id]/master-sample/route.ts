import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { inspectionAccess } from "@/lib/inspection-access";
import {
  acceptedPhoto,
  PRIVATE_BUCKET,
  removeStoragePrefix,
} from "@/lib/inspection-photo";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { WORKER_SESSION_COOKIE_NAME } from "@/lib/worker-session";
import type { Json } from "@/types/database";
import { isUuid } from "@/types/qr";

const MASTER_PREFIX = (ownerId: string, qrId: string) =>
  `${ownerId}/${qrId}/master-sample`;
const FILE_ID_PATTERN = /^[a-f0-9-]{36}$/i;

function isJsonRecord(val: unknown): val is Record<string, Json | undefined> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function extractVersionFromUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const match = /[?&]v=([a-f0-9-]{36})/i.exec(url);
  return match && FILE_ID_PATTERN.test(match[1]) ? match[1] : null;
}

function notFoundResponse() {
  return new Response(null, {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}

/**
 * Serves an IPQC master sample reference photo from the private bucket to either
 * the authenticated workspace owner or a worker passing `inspectionAccess`.
 */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseEnv()) return notFoundResponse();
  const { id } = await ctx.params;
  if (!isUuid(id)) return notFoundResponse();

  const admin = createAdminClient();
  if (!admin) return notFoundResponse();

  const { data: qr, error: qrError } = await admin
    .from("qr_codes")
    .select("id, user_id, config_json")
    .eq("id", id)
    .maybeSingle();

  if (qrError || !qr || !qr.user_id) return notFoundResponse();

  // Authorize either as the authenticated owner OR via valid worker PIN session/policy.
  let authorized = false;
  try {
    const db = await createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (user && user.id === qr.user_id) {
      authorized = true;
    }
  } catch {
    // Fall through to worker session check.
  }

  if (!authorized) {
    const workerCookie = (await cookies()).get(WORKER_SESSION_COOKIE_NAME)?.value;
    const access = await inspectionAccess(admin, qr.user_id, workerCookie);
    if (access.status === 200) {
      authorized = true;
    }
  }

  if (!authorized) return notFoundResponse();

  const reqUrl = new URL(request.url);
  const requestedVersion = reqUrl.searchParams.get("v");
  const configObj = isJsonRecord(qr.config_json) ? qr.config_json : {};
  const specsObj = isJsonRecord(configObj.ipqc_specs) ? configObj.ipqc_specs : {};
  const storedVersion = extractVersionFromUrl(specsObj.master_sample_photo_url);
  const version =
    requestedVersion && FILE_ID_PATTERN.test(requestedVersion)
      ? requestedVersion
      : storedVersion;

  if (!version || version !== storedVersion) {
    return notFoundResponse();
  }

  const key = `${MASTER_PREFIX(qr.user_id, qr.id)}/${version}`;
  const { data, error } = await admin.storage.from(PRIVATE_BUCKET).download(key);
  if (
    error ||
    !data ||
    !["image/jpeg", "image/png", "image/webp"].includes(data.type)
  ) {
    return notFoundResponse();
  }

  return new Response(data, {
    headers: {
      "Content-Type": data.type,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Owner-only server-mediated upload for an IPQC master sample reference photo.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid QR ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }

  const { data: policy, error: policyError } = await admin
    .from("workspace_settings")
    .select("deletion_started_at")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (policyError) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  if (policy?.deletion_started_at) {
    return NextResponse.json(
      { error: "Workspace deletion is in progress." },
      { status: 409 },
    );
  }

  const { data: qr, error: qrError } = await admin
    .from("qr_codes")
    .select("id, user_id, config_json")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (qrError) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  if (!qr || qr.user_id !== user.id) {
    return NextResponse.json({ error: "QR code not found." }, { status: 404 });
  }

  let file: File | null = null;
  try {
    const form = await request.formData();
    const raw = form.get("photo");
    if (!(raw instanceof File)) throw new Error();
    file = raw;
  } catch {
    return NextResponse.json(
      { error: "Please select a valid image file (JPG, PNG, or WebP)." },
      { status: 400 },
    );
  }

  const photo = await acceptedPhoto(file);
  if (!photo) {
    return NextResponse.json(
      { error: "Use JPEG, PNG or WebP up to 4 MiB." },
      { status: file.size > 4194304 ? 413 : 400 },
    );
  }

  const fileId = randomUUID();
  const key = `${MASTER_PREFIX(user.id, qr.id)}/${fileId}`;
  const { error: uploadError } = await admin.storage
    .from(PRIVATE_BUCKET)
    .upload(key, photo.bytes, {
      contentType: photo.mime,
      cacheControl: "0",
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: "Could not upload Master Sample photo." },
      { status: 503 },
    );
  }

  const nextUrl = `/api/qr/${qr.id}/master-sample?v=${fileId}`;
  const baseCfg = isJsonRecord(qr.config_json) ? { ...qr.config_json } : {};
  const existingSpecs = isJsonRecord(baseCfg.ipqc_specs)
    ? { ...baseCfg.ipqc_specs }
    : {};
  const previousVersion = extractVersionFromUrl(
    existingSpecs.master_sample_photo_url,
  );
  existingSpecs.master_sample_photo_url = nextUrl;
  baseCfg.qc_mode = "ipqc";
  baseCfg.ipqc_specs = existingSpecs as unknown as Json;

  const { data: updatedQr, error: updateError } = await admin
    .from("qr_codes")
    .update({ config_json: baseCfg as Json })
    .eq("id", qr.id)
    .eq("user_id", user.id)
    .select()
    .single();

  if (updateError || !updatedQr) {
    await admin.storage.from(PRIVATE_BUCKET).remove([key]).catch(() => {});
    const msg = typeof updateError?.message === "string" ? updateError.message : "";
    if (msg.includes("Workspace deletion in progress")) {
      return NextResponse.json(
        { error: "Workspace deletion is in progress." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Could not save Master Sample photo reference." },
      { status: 500 },
    );
  }

  if (previousVersion && previousVersion !== fileId) {
    await admin.storage
      .from(PRIVATE_BUCKET)
      .remove([`${MASTER_PREFIX(user.id, qr.id)}/${previousVersion}`])
      .catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    masterSamplePhotoUrl: nextUrl,
    qr: updatedQr,
  });
}

/**
 * Owner-only removal of an IPQC master sample reference photo.
 */
export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid QR ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }

  const { data: qr, error: qrError } = await admin
    .from("qr_codes")
    .select("id, user_id, config_json")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (qrError) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  if (!qr || qr.user_id !== user.id) {
    return NextResponse.json({ error: "QR code not found." }, { status: 404 });
  }

  try {
    await removeStoragePrefix(
      admin,
      PRIVATE_BUCKET,
      MASTER_PREFIX(user.id, qr.id),
      2,
    );
  } catch {
    return NextResponse.json(
      { error: "Could not remove Master Sample photo from storage." },
      { status: 500 },
    );
  }

  const baseCfg = isJsonRecord(qr.config_json) ? { ...qr.config_json } : {};
  const existingSpecs = isJsonRecord(baseCfg.ipqc_specs)
    ? { ...baseCfg.ipqc_specs }
    : {};
  existingSpecs.master_sample_photo_url = "";
  baseCfg.qc_mode = "ipqc";
  baseCfg.ipqc_specs = existingSpecs as unknown as Json;

  const { data: updatedQr, error: updateError } = await admin
    .from("qr_codes")
    .update({ config_json: baseCfg as Json })
    .eq("id", qr.id)
    .eq("user_id", user.id)
    .select()
    .single();

  if (updateError || !updatedQr) {
    return NextResponse.json(
      { error: "Failed to update QR configuration." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, qr: updatedQr });
}
