import crypto from "node:crypto";

export const WORKER_SESSION_COOKIE_NAME = "fastcc_worker_session";
export const WORKER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const MAX_STORED_WORKSPACES = 10;

export interface WorkerStaffGrant {
  staffId: string;
  staffName: string;
  pinVersion: number;
  exp: number;
}

type WorkerSessionMap = Record<string, WorkerStaffGrant>;

function getSessionSecret(): string {
  const configured =
    process.env.WORKER_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "WORKER_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set in production.",
    );
  }
  return "fastcc-worker-session-dev-secret";
}

/** Hashes a 4-digit staff PIN with a random 16-byte salt using scrypt. */
export function hashStaffPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

/** Verifies a candidate 4-digit PIN against a stored scrypt salt:hash string. */
export function verifyStaffPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

function isValidGrant(value: unknown): value is WorkerStaffGrant {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.staffId === "string" &&
    obj.staffId.length > 0 &&
    typeof obj.staffName === "string" &&
    obj.staffName.length > 0 &&
    typeof obj.pinVersion === "number" &&
    Number.isFinite(obj.pinVersion) &&
    typeof obj.exp === "number" &&
    Number.isFinite(obj.exp)
  );
}

/** Parses and verifies the signed worker session cookie payload. */
export function parseWorkerSessionCookie(
  rawCookie: string | undefined,
): WorkerSessionMap {
  if (!rawCookie) return {};
  const dotIdx = rawCookie.indexOf(".");
  if (dotIdx <= 0) return {};

  const encoded = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!encoded || !sig) return {};

  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return {};
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }

    const now = Date.now();
    const result: WorkerSessionMap = {};
    for (const [ownerId, grant] of Object.entries(parsed)) {
      if (isValidGrant(grant) && grant.exp > now) {
        result[ownerId] = grant;
      }
    }
    return result;
  } catch {
    return {};
  }
}

/** Returns the verified grant for a specific owner workspace if active and matching pinVersion. */
export function getVerifiedStaffGrant(
  rawCookie: string | undefined,
  ownerId: string,
  expectedPinVersion: number,
): WorkerStaffGrant | null {
  const map = parseWorkerSessionCookie(rawCookie);
  const grant = map[ownerId];
  if (!grant) return null;
  if (grant.exp <= Date.now()) return null;
  if (grant.pinVersion !== expectedPinVersion) return null;
  return grant;
}

/** Adds or updates a workspace grant and returns the newly signed cookie string. */
export function buildUpdatedWorkerSessionCookie(
  rawCookie: string | undefined,
  ownerId: string,
  grant: Omit<WorkerStaffGrant, "exp">,
): string {
  const existing = parseWorkerSessionCookie(rawCookie);
  const exp = Date.now() + WORKER_SESSION_MAX_AGE_SECONDS * 1000;
  const merged: WorkerSessionMap = {
    ...existing,
    [ownerId]: {
      ...grant,
      exp,
    },
  };

  // Cap number of stored workspace grants to keep cookie well below 4KB.
  const entries = Object.entries(merged)
    .sort(([, a], [, b]) => b.exp - a.exp)
    .slice(0, MAX_STORED_WORKSPACES);

  const trimmed = Object.fromEntries(entries);
  const encoded = Buffer.from(JSON.stringify(trimmed), "utf8").toString(
    "base64url",
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}
