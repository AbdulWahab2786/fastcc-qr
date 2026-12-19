import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  buildUpdatedWorkerSessionCookie,
  verifyStaffPin,
  WORKER_SESSION_COOKIE_NAME,
  WORKER_SESSION_MAX_AGE_SECONDS,
} from "@/lib/worker-session";

const MAX_FAILED_ATTEMPTS = 5;
const MAX_OWNER_FAILED_ATTEMPTS = 25;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const PIN_PATTERN = /^\d{4}$/;

interface VerifyPinBody {
  pin?: unknown;
  qrCodeId?: unknown;
}

function getClientIp(hdrs: Headers): string {
  const vercelIp = hdrs.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;
  const cfIp = hdrs.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}

function buildAttemptKey(ownerId: string, ip: string): string {
  return crypto
    .createHash("sha256")
    .update(`${ownerId}:${ip}`)
    .digest("hex");
}

function buildOwnerAttemptKey(ownerId: string): string {
  return crypto
    .createHash("sha256")
    .update(`global:${ownerId}`)
    .digest("hex");
}

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Server PIN verification requires SUPABASE_SERVICE_ROLE_KEY." },
      { status: 503 },
    );
  }

  let body: VerifyPinBody;
  try {
    body = (await request.json()) as VerifyPinBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 },
    );
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const qrCodeId =
    typeof body.qrCodeId === "string" ? body.qrCodeId.trim() : "";

  if (!qrCodeId || !PIN_PATTERN.test(pin)) {
    return NextResponse.json(
      { error: "Please enter a valid 4-digit PIN." },
      { status: 400 },
    );
  }

  const { data: qr, error: qrError } = await admin.from("qr_codes")
    .select("user_id").eq("id", qrCodeId).maybeSingle();
  const ownerId = qr?.user_id;
  if (qrError || !ownerId) return NextResponse.json({ error: "Unavailable" }, { status: 404 });

  const hdrs = await headers();
  const attemptKey = buildAttemptKey(ownerId, getClientIp(hdrs));
  const ownerAttemptKey = buildOwnerAttemptKey(ownerId);

  const [{ data: attemptRow, error: ipError }, { data: ownerAttemptRow, error: ownerError }] = await Promise.all([
    admin
      .from("pin_verification_attempts")
      .select("failed_count, locked_until")
      .eq("attempt_key", attemptKey)
      .maybeSingle(),
    admin
      .from("pin_verification_attempts")
      .select("failed_count, locked_until")
      .eq("attempt_key", ownerAttemptKey)
      .maybeSingle(),
  ]);

  if (ipError || ownerError) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  const nowMs = Date.now();
  for (const row of [attemptRow, ownerAttemptRow]) {
    if (row?.locked_until) {
      const lockedUntilMs = Date.parse(row.locked_until);
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((lockedUntilMs - nowMs) / 1000),
        );
        return NextResponse.json(
          {
            error: "Too many failed attempts. Try again in 15 minutes.",
            locked: true,
            retryAfterSeconds,
          },
          { status: 429 },
        );
      }
    }
  }

  const [{ data: settingsRow, error: policyError }, { data: staffRows, error: staffError }] =
    await Promise.all([
      admin
        .from("workspace_settings")
        .select("require_staff_pin, pin_version")
        .eq("owner_id", ownerId)
        .maybeSingle(),
      admin
        .from("staff_pins")
        .select("id, staff_name, pin_hash")
        .eq("owner_id", ownerId)
        .eq("is_active", true),
    ]);

  if (staffError || policyError || settingsRow?.require_staff_pin !== true ||
      !Number.isSafeInteger(settingsRow.pin_version) || settingsRow.pin_version < 1) {
    return NextResponse.json(
      { error: "Could not verify staff PIN." },
      { status: 500 },
    );
  }

  const matchedStaff = (staffRows ?? []).find((row) =>
    verifyStaffPin(pin, row.pin_hash),
  );

  if (!matchedStaff) {
    const prevCount =
      attemptRow?.locked_until &&
      Date.parse(attemptRow.locked_until) <= Date.now()
        ? 0
        : (attemptRow?.failed_count ?? 0);
    const nextCount = prevCount + 1;
    const isIpLocked = nextCount >= MAX_FAILED_ATTEMPTS;

    const prevOwnerCount =
      ownerAttemptRow?.locked_until &&
      Date.parse(ownerAttemptRow.locked_until) <= Date.now()
        ? 0
        : (ownerAttemptRow?.failed_count ?? 0);
    const nextOwnerCount = prevOwnerCount + 1;
    const isOwnerLocked = nextOwnerCount >= MAX_OWNER_FAILED_ATTEMPTS;

    const nowIso = new Date().toISOString();
    const lockedUntilIso = new Date(Date.now() + LOCKOUT_MS).toISOString();

    await admin.from("pin_verification_attempts").upsert([
      {
        attempt_key: attemptKey,
        failed_count: nextCount,
        locked_until: isIpLocked ? lockedUntilIso : null,
        updated_at: nowIso,
      },
      {
        attempt_key: ownerAttemptKey,
        failed_count: nextOwnerCount,
        locked_until: isOwnerLocked ? lockedUntilIso : null,
        updated_at: nowIso,
      },
    ]);

    if (isIpLocked || isOwnerLocked) {
      return NextResponse.json(
        {
          error: "Too many failed attempts. Locked for 15 minutes.",
          locked: true,
          retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000),
        },
        { status: 429 },
      );
    }

    return NextResponse.json(
      {
        error: "Invalid 4-digit PIN.",
        attemptsRemaining: Math.max(0, MAX_FAILED_ATTEMPTS - nextCount),
      },
      { status: 401 },
    );
  }

  // Clear brute-force counter on success
  await admin
    .from("pin_verification_attempts")
    .delete()
    .eq("attempt_key", attemptKey);

  if (qrCodeId) {
    try {
      await admin
        .from("qr_codes")
        .update({ last_scanned_by: matchedStaff.staff_name })
        .eq("id", qrCodeId)
        .eq("user_id", ownerId);
    } catch {
      // Ignore if last_scanned_by column is not yet present.
    }
  }

  const pinVersion = settingsRow.pin_version;
  const cookieStore = await cookies();
  const existingCookie = cookieStore.get(WORKER_SESSION_COOKIE_NAME)?.value;
  const nextCookieValue = buildUpdatedWorkerSessionCookie(
    existingCookie,
    ownerId,
    {
      staffId: matchedStaff.id,
      staffName: matchedStaff.staff_name,
      pinVersion,
    },
  );

  const response = NextResponse.json({
    ok: true,
    staffName: matchedStaff.staff_name,
  });

  response.cookies.set(WORKER_SESSION_COOKIE_NAME, nextCookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: WORKER_SESSION_MAX_AGE_SECONDS,
    path: "/",
  });

  return response;
}
