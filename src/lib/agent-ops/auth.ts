import { after, NextResponse } from "next/server";
import {
  canUseAgentOps,
  getApiRateLimitPerMin,
  resolveEffectivePlan,
} from "@/lib/billing/constants";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  API_KEY_PREFIX,
  hashApiKey,
  timingSafeEqualString,
} from "@/lib/agent-ops/crypto";
import type { ApiKeyScope, PlanTier } from "@/types/database";

const BEARER_KEY_PATTERN = /^qrfast_live_[A-Za-z0-9_-]{24,80}$/;
const LAST_USED_THROTTLE_MS = 60_000;

export interface AuthenticatedAgentContext {
  ownerId: string;
  keyId: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  plan: PlanTier;
  rateLimit: {
    limit: number;
    remaining: number;
    resetAtIso: string;
  };
}

export type AgentAuthResult =
  | { ok: true; context: AuthenticatedAgentContext }
  | { ok: false; response: NextResponse };

const memoryRateBuckets = new Map<string, { count: number; resetAtMs: number }>();

function checkMemoryRateLimit(
  ownerId: string,
  limit: number,
  windowSec = 60,
): { allowed: boolean; remaining: number; resetAtIso: string } {
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const bucketKey = `${ownerId}:${Math.floor(now / windowMs)}`;
  const existing = memoryRateBuckets.get(bucketKey);

  const resetAtMs = (Math.floor(now / windowMs) + 1) * windowMs;
  const nextCount = (existing?.count ?? 0) + 1;
  memoryRateBuckets.set(bucketKey, { count: nextCount, resetAtMs });

  if (memoryRateBuckets.size > 1000) {
    for (const [k, v] of memoryRateBuckets.entries()) {
      if (v.resetAtMs <= now) memoryRateBuckets.delete(k);
    }
  }

  return {
    allowed: nextCount <= limit,
    remaining: Math.max(0, limit - nextCount),
    resetAtIso: new Date(resetAtMs).toISOString(),
  };
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

export function buildRateLimitHeaders(
  rateLimit: AuthenticatedAgentContext["rateLimit"],
): Record<string, string> {
  const resetUnix = Math.max(
    1,
    Math.ceil(Date.parse(rateLimit.resetAtIso) / 1000),
  );
  return {
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "X-RateLimit-Reset": String(resetUnix),
  };
}

export function hasScope(
  context: AuthenticatedAgentContext,
  requiredScope: ApiKeyScope,
): boolean {
  return context.scopes.includes(requiredScope);
}

export function insufficientScopeResponse(requiredScope: ApiKeyScope): NextResponse {
  return NextResponse.json(
    {
      error: `API key lacks required '${requiredScope}' scope.`,
      code: "insufficient_scope",
      required_scope: requiredScope,
    },
    { status: 403 },
  );
}

/**
 * Authenticates an incoming `/api/v1/*` or `/api/mcp` request using a Bearer API key:
 *  - Constant-time SHA-256 hash comparison
 *  - Revocation enforcement (`revoked_at IS NULL`)
 *  - Active Pro/Business plan verification
 *  - Multi-instance workspace rate limiting
 */
export async function authenticateAgentRequest(
  request: Request,
): Promise<AgentAuthResult> {
  if (!hasSupabaseEnv()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase is not configured.", code: "service_unavailable" },
        { status: 503 },
      ),
    };
  }

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "API key authentication requires SUPABASE_SERVICE_ROLE_KEY.",
          code: "service_unavailable",
        },
        { status: 503 },
      ),
    };
  }

  const token = extractBearerToken(request);
  if (!token || !token.startsWith(API_KEY_PREFIX) || !BEARER_KEY_PATTERN.test(token)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Missing or malformed Bearer API key.",
          code: "unauthorized",
        },
        { status: 401 },
      ),
    };
  }

  const keyPrefix = token.slice(0, 20);
  const computedHash = hashApiKey(token);

  const { data: candidates, error: keyError } = await admin
    .from("workspace_api_keys")
    .select("id, owner_id, key_prefix, key_hash, scopes, last_used_at, revoked_at")
    .eq("key_prefix", keyPrefix)
    .limit(5);

  if (keyError) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Failed to verify API key.", code: "auth_error" },
        { status: 500 },
      ),
    };
  }

  const matchedKey = (candidates ?? []).find((row) =>
    timingSafeEqualString(row.key_hash, computedHash),
  );

  if (!matchedKey) {
    // Perform dummy constant-time compare to keep failure timing uniform
    timingSafeEqualString(computedHash, "0".repeat(64));
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid API key.", code: "unauthorized" },
        { status: 401 },
      ),
    };
  }

  if (matchedKey.revoked_at !== null) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "API key has been revoked.", code: "key_revoked" },
        { status: 401 },
      ),
    };
  }

  const { data: planRow } = await admin
    .from("user_plans")
    .select("plan, plan_expires_at")
    .eq("user_id", matchedKey.owner_id)
    .maybeSingle();

  const effectivePlan = resolveEffectivePlan(
    planRow?.plan,
    planRow?.plan_expires_at,
  );

  if (!canUseAgentOps(effectivePlan)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Active Pro or Business plan required for REST API and MCP access.",
          code: "plan_upgrade_required",
        },
        { status: 403 },
      ),
    };
  }

  const limit = getApiRateLimitPerMin(effectivePlan);
  let rateCheck = {
    allowed: true,
    remaining: Math.max(0, limit - 1),
    resetAtIso: new Date(Date.now() + 60_000).toISOString(),
  };

  try {
    const { data: rpcRows, error: rpcErr } = await admin.rpc(
      "check_workspace_api_rate_limit",
      {
        p_owner_id: matchedKey.owner_id,
        p_limit: limit,
        p_window_seconds: 60,
      },
    );
    const first = Array.isArray(rpcRows) ? rpcRows[0] : null;
    if (!rpcErr && first) {
      rateCheck = {
        allowed: Boolean(first.allowed),
        remaining: Number(first.remaining ?? 0),
        resetAtIso: String(first.reset_at ?? rateCheck.resetAtIso),
      };
    } else {
      rateCheck = checkMemoryRateLimit(matchedKey.owner_id, limit, 60);
    }
  } catch {
    rateCheck = checkMemoryRateLimit(matchedKey.owner_id, limit, 60);
  }

  const rateLimitInfo = {
    limit,
    remaining: rateCheck.remaining,
    resetAtIso: rateCheck.resetAtIso,
  };

  if (!rateCheck.allowed) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((Date.parse(rateCheck.resetAtIso) - Date.now()) / 1000),
    );
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Workspace API rate limit exceeded (${limit} requests/min).`,
          code: "rate_limit_exceeded",
          retry_after_seconds: retryAfterSec,
        },
        {
          status: 429,
          headers: {
            ...buildRateLimitHeaders(rateLimitInfo),
            "Retry-After": String(retryAfterSec),
          },
        },
      ),
    };
  }

  // Throttle last_used_at updates to at most once per 60 seconds per key
  const lastUsedMs = matchedKey.last_used_at
    ? Date.parse(matchedKey.last_used_at)
    : 0;
  if (!lastUsedMs || Date.now() - lastUsedMs > LAST_USED_THROTTLE_MS) {
    after(async () => {
      try {
        await admin
          .from("workspace_api_keys")
          .update({ last_used_at: new Date().toISOString() })
          .eq("id", matchedKey.id);
      } catch {
        // Non-fatal telemetry update
      }
    });
  }

  const scopes: ApiKeyScope[] = matchedKey.scopes.filter(
    (s): s is ApiKeyScope => s === "read" || s === "write",
  );

  return {
    ok: true,
    context: {
      ownerId: matchedKey.owner_id,
      keyId: matchedKey.id,
      keyPrefix: matchedKey.key_prefix,
      scopes: scopes.length > 0 ? scopes : ["read"],
      plan: effectivePlan,
      rateLimit: rateLimitInfo,
    },
  };
}
