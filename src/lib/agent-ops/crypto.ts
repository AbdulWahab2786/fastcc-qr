import crypto from "node:crypto";

export const API_KEY_PREFIX = "qrfast_live_";
export const WEBHOOK_SECRET_PREFIX = "whsec_";
export const WEBHOOK_REPLAY_WINDOW_SECONDS = 300;
const ENCRYPTED_SECRET_PREFIX = "enc:v1:";

export interface GeneratedApiKey {
  plaintextKey: string;
  keyPrefix: string;
  keyHash: string;
}

function getWebhookEncryptionKey(): Buffer {
  if (typeof window !== "undefined") {
    throw new Error("Webhook encryption must only run on the server.");
  }
  const configured =
    process.env.WEBHOOK_ENCRYPTION_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error(
      "WEBHOOK_ENCRYPTION_KEY or SUPABASE_SERVICE_ROLE_KEY must be set in production.",
    );
  }
  const raw = configured || "fastcc-dev-webhook-encryption-key";
  return crypto
    .createHash("sha256")
    .update(`fastcc:webhook-secret:v1:${raw}`)
    .digest();
}

/** Generates a new workspace API key. Plaintext is returned once and never stored. */
export function generateApiKey(): GeneratedApiKey {
  const randomPart = crypto.randomBytes(24).toString("base64url");
  const plaintextKey = `${API_KEY_PREFIX}${randomPart}`;
  const keyPrefix = plaintextKey.slice(0, 20);
  const keyHash = hashApiKey(plaintextKey);
  return { plaintextKey, keyPrefix, keyHash };
}

/** Computes the lowercase SHA-256 hex digest of an API key. */
export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

/** Constant-time equality comparison for equal-length hex digests or ASCII signatures. */
export function timingSafeEqualString(expected: string, received: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(received, "utf8");
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/** Generates a random `whsec_...` webhook signing secret. */
export function generateWebhookSecret(): string {
  return `${WEBHOOK_SECRET_PREFIX}${crypto.randomBytes(24).toString("base64url")}`;
}

/** Encrypts a webhook signing secret using AES-256-GCM before persisting in Postgres. */
export function sealWebhookSecret(plaintextSecret: string): string {
  const key = getWebhookEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintextSecret, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_SECRET_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

/** Decrypts a stored AES-256-GCM webhook signing secret. */
export function unsealWebhookSecret(storedValue: string): string {
  if (!storedValue.startsWith(ENCRYPTED_SECRET_PREFIX)) {
    return storedValue;
  }
  const rest = storedValue.slice(ENCRYPTED_SECRET_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted webhook secret envelope.");
  }
  const [ivB64, tagB64, cipherB64] = parts;
  const key = getWebhookEncryptionKey();
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(cipherB64, "base64url");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/**
 * Builds the `X-FastCC-Signature` header value: `t=<unix>,v1=<hmac_sha256>`.
 * Signed string is `${timestampSec}.${rawBody}`.
 */
export function signWebhookPayload(
  signingSecret: string,
  timestampSec: number,
  rawBody: string,
): string {
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(`${timestampSec}.${rawBody}`, "utf8")
    .digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

/** Verifies an incoming `X-FastCC-Signature` header with replay-window protection. */
export function verifyWebhookSignature(
  signingSecret: string,
  signatureHeader: string,
  rawBody: string,
  nowUnixSec: number = Math.floor(Date.now() / 1000),
  maxSkewSec: number = WEBHOOK_REPLAY_WINDOW_SECONDS,
): { valid: boolean; reason?: string } {
  if (!signatureHeader) {
    return { valid: false, reason: "Missing X-FastCC-Signature header." };
  }

  let parsedTimestamp: number | null = null;
  let receivedHex = "";

  for (const part of signatureHeader.split(",")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k === "t") {
      const n = Number.parseInt(v, 10);
      if (Number.isFinite(n) && n > 0) parsedTimestamp = n;
    } else if (k === "v1") {
      receivedHex = v.toLowerCase();
    }
  }

  if (parsedTimestamp === null || !/^[a-f0-9]{64}$/.test(receivedHex)) {
    return { valid: false, reason: "Malformed signature header format." };
  }

  if (Math.abs(nowUnixSec - parsedTimestamp) > maxSkewSec) {
    return {
      valid: false,
      reason: `Timestamp outside ${maxSkewSec}s replay window.`,
    };
  }

  const expectedHex = crypto
    .createHmac("sha256", signingSecret)
    .update(`${parsedTimestamp}.${rawBody}`, "utf8")
    .digest("hex");

  if (!timingSafeEqualString(expectedHex, receivedHex)) {
    return { valid: false, reason: "HMAC signature mismatch." };
  }

  return { valid: true };
}
