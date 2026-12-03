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
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const PIN_PATTERN = /^\d{4}$/;

interface VerifyPinBody {
  ownerId?: unknown;
  pin?: unknown;
  qrCodeId?: unknown;
}

function getClientIp(hdrs: Headers): string {
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return hdrs.get("x-real-ip")?.trim() || "unknown";
}

function buildAttemptKey(ownerId: string, ip: string): string {
  return crypto
    .createHash("sha256")
    .update(`${ownerId}:${ip}`)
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

  const ownerId =
    typeof body.ownerId === "string" ? body.ownerId.trim() : "";
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const qrCodeId =
    typeof body.qrCodeId === "string" ? body.qrCodeId.trim() : "";

  if (!ownerId || !PIN_PATTERN.test(pin)) {
    return NextResponse.json(
      { error: "Please enter a valid 4-digit PIN." },
      { status: 400 },
    );
  }

  const hdrs = await headers();
  const attemptKey = buildAttemptKey(ownerId, getClientIp(hdrs));

  const { data: attemptRow } = await admin
    .from("pin_verification_attempts")
    .select("failed_count, locked_until")
    .eq("attempt_key", attemptKey)
    .maybeSingle();

  if (attemptRow?.locked_until) {
    const lockedUntilMs = Date.parse(attemptRow.locked_until);
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((lockedUntilMs - Date.now()) / 1000),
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

  const [{ data: settingsRow }, { data: staffRows, error: staffError }] =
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

  if (staffError) {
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
    const isNowLocked = nextCount >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = isNowLocked
      ? new Date(Date.now() + LOCKOUT_MS).toISOString()
      : null;

    await admin.from("pin_verification_attempts").upsert({
      attempt_key: attemptKey,
      failed_count: nextCount,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    });

    if (isNowLocked) {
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

  const pinVersion = settingsRow?.pin_version ?? 1;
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
    staffId: matchedStaff.id,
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
