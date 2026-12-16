import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { GUEST_DEMO_QR_LIMIT } from "@/lib/billing/constants";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const COOKIE_NAME = "fastcc_guest_qr_count";
const IP_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ipGuestCounts = new Map<string, { count: number; updatedAt: number }>();

function getSigningSecret(): string {
  const configured =
    process.env.GUEST_QUOTA_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "GUEST_QUOTA_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set in production.",
    );
  }
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "fastcc-guest-quota-dev-secret"
  );
}

function signCount(count: number): string {
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(String(count))
    .digest("hex")
    .slice(0, 16);
  return `${count}.${sig}`;
}

function parseSignedCount(raw: string | undefined): number {
  if (!raw) return 0;
  const [countStr, sig] = raw.split(".");
  const parsed = Number.parseInt(countStr ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 0 || !sig) return 0;
  const expected = signCount(parsed).split(".")[1];
  if (sig.length !== expected.length) return 0;
  const valid = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  return valid ? parsed : 0;
}

function getClientIp(hdrs: Headers): string {
  const forwarded = hdrs.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = hdrs.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function getIpCount(ip: string): number {
  if (ip === "unknown") return 0;
  const entry = ipGuestCounts.get(ip);
  if (!entry) return 0;
  if (Date.now() - entry.updatedAt > IP_TTL_MS) {
    ipGuestCounts.delete(ip);
    return 0;
  }
  return entry.count;
}

function setIpCount(ip: string, count: number): void {
  if (ip === "unknown") return;
  ipGuestCounts.set(ip, { count, updatedAt: Date.now() });
  if (ipGuestCounts.size > 5000) {
    const now = Date.now();
    for (const [key, entry] of ipGuestCounts.entries()) {
      if (now - entry.updatedAt > IP_TTL_MS) {
        ipGuestCounts.delete(key);
      }
    }
  }
}

async function isAuthenticatedUser(): Promise<boolean> {
  if (!hasSupabaseEnv()) return false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

export async function GET() {
  if (await isAuthenticatedUser()) {
    return NextResponse.json({
      isGuest: false,
      used: 0,
      limit: null,
      allowed: true,
    });
  }

  const cookieStore = await cookies();
  const hdrs = await headers();
  const ip = getClientIp(hdrs);
  const cookieCount = parseSignedCount(cookieStore.get(COOKIE_NAME)?.value);
  const ipCount = getIpCount(ip);
  const used = Math.max(cookieCount, ipCount);

  return NextResponse.json({
    isGuest: true,
    used,
    limit: GUEST_DEMO_QR_LIMIT,
    allowed: used < GUEST_DEMO_QR_LIMIT,
  });
}

export async function POST() {
  if (await isAuthenticatedUser()) {
    return NextResponse.json({
      isGuest: false,
      used: 0,
      limit: null,
      allowed: true,
    });
  }

  const cookieStore = await cookies();
  const hdrs = await headers();
  const ip = getClientIp(hdrs);
  const cookieCount = parseSignedCount(cookieStore.get(COOKIE_NAME)?.value);
  const ipCount = getIpCount(ip);
  const used = Math.max(cookieCount, ipCount);

  if (used >= GUEST_DEMO_QR_LIMIT) {
    return NextResponse.json(
      {
        isGuest: true,
        used,
        limit: GUEST_DEMO_QR_LIMIT,
        allowed: false,
        error: "You've used your 2 free demo QRs.",
      },
      { status: 429 },
    );
  }

  const nextUsed = used + 1;
  setIpCount(ip, nextUsed);

  const response = NextResponse.json({
    isGuest: true,
    used: nextUsed,
    limit: GUEST_DEMO_QR_LIMIT,
    allowed: true,
  });

  response.cookies.set(COOKIE_NAME, signCount(nextUsed), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: process.env.NODE_ENV === "production",
  });

  return response;
}
