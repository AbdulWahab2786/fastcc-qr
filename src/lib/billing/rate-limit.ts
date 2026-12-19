const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const AGENT_CHAT_MAX_PER_WINDOW = 30;

const requestBuckets = new Map<string, number[]>();
const agentChatBuckets = new Map<string, number[]>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

function evaluateBucket(
  buckets: Map<string, number[]>,
  userId: string,
  maxRequests: number,
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - WINDOW_MS;

  const existing = buckets.get(userId) ?? [];
  const activeTimestamps = existing.filter((ts) => ts > windowStart);

  if (activeTimestamps.length >= maxRequests) {
    const oldestActive = activeTimestamps[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestActive + WINDOW_MS - now) / 1000),
    );
    buckets.set(userId, activeTimestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  activeTimestamps.push(now);
  buckets.set(userId, activeTimestamps);

  // Opportunistic cleanup when map grows large.
  if (buckets.size > 1000) {
    for (const [key, timestamps] of buckets.entries()) {
      if (timestamps.every((ts) => ts <= windowStart)) {
        buckets.delete(key);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - activeTimestamps.length),
    retryAfterSec: 0,
  };
}

const BILLING_VERIFY_WINDOW_MS = 60 * 1000;
const BILLING_VERIFY_MAX_PER_WINDOW = 10;
const billingVerifyBuckets = new Map<string, number[]>();

/**
 * In-memory fallback per-user sliding-window rate limiter for Razorpay payment
 * verification and recovery requests (max 10 requests per 60 seconds per user).
 */
export function checkBillingVerifyRateLimit(userId: string): RateLimitResult {
  const now = Date.now();
  const windowStart = now - BILLING_VERIFY_WINDOW_MS;
  const existing = billingVerifyBuckets.get(userId) ?? [];
  const activeTimestamps = existing.filter((ts) => ts > windowStart);

  if (activeTimestamps.length >= BILLING_VERIFY_MAX_PER_WINDOW) {
    const oldestActive = activeTimestamps[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestActive + BILLING_VERIFY_WINDOW_MS - now) / 1000),
    );
    billingVerifyBuckets.set(userId, activeTimestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  activeTimestamps.push(now);
  billingVerifyBuckets.set(userId, activeTimestamps);

  if (billingVerifyBuckets.size > 1000) {
    for (const [key, timestamps] of billingVerifyBuckets.entries()) {
      if (timestamps.every((ts) => ts <= windowStart)) {
        billingVerifyBuckets.delete(key);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, BILLING_VERIFY_MAX_PER_WINDOW - activeTimestamps.length),
    retryAfterSec: 0,
  };
}

/**
 * In-memory per-user sliding-window rate limiter for AI media extraction endpoints
 * (max 5 requests per 10 minutes per user).
 */
export function checkAiRateLimit(userId: string): RateLimitResult {
  return evaluateBucket(requestBuckets, userId, MAX_REQUESTS_PER_WINDOW);
}

/**
 * In-memory per-user sliding-window rate limiter for conversational AI QR Agent
 * turns and per-QR revisions (max 30 requests per 10 minutes per user).
 */
export function checkAgentChatRateLimit(userId: string): RateLimitResult {
  return evaluateBucket(agentChatBuckets, userId, AGENT_CHAT_MAX_PER_WINDOW);
}
