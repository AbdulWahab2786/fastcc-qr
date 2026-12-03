import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSsrfSafeLookup, validateWebhookUrlStructure } from "@/lib/ssrf-guard";
import { signWebhookPayload, unsealWebhookSecret } from "@/lib/agent-ops/crypto";
import type { Json } from "@/types/database";
import type { WebhookDeliveryRow } from "@/types/qr";

export const WEBHOOK_TIMEOUT_MS = 5000;
export const WEBHOOK_MAX_RESPONSE_BYTES = 16 * 1024; // 16KB cap

export interface OutboundWebhookResponse {
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  responseSnippet: string | null;
  error: string | null;
}

export type WebhookHttpTransport = (params: {
  url: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}) => Promise<OutboundWebhookResponse>;

/**
 * Default SSRF-hardened Node.js HTTP/HTTPS transport:
 *  - Custom `lookup` validates every resolved IP at socket connect time (anti-DNS rebinding)
 *  - Never follows HTTP redirects (3xx responses fail SSRF policy immediately)
 *  - Enforces strict 5,000ms timeout and 16KB response body cap
 */
export async function defaultWebhookTransport(params: {
  url: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}): Promise<OutboundWebhookResponse> {
  const startedAt = Date.now();
  const structural = validateWebhookUrlStructure(params.url);
  if (!structural.ok || !structural.normalizedUrl) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: Date.now() - startedAt,
      responseSnippet: null,
      error: structural.error ?? "Blocked by SSRF guard",
    };
  }

  const parsed = new URL(structural.normalizedUrl);
  const client = parsed.protocol === "https:" ? https : http;
  const safeLookup = createSsrfSafeLookup();

  return new Promise<OutboundWebhookResponse>((resolve) => {
    let settled = false;
    const finish = (result: OutboundWebhookResponse) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = client.request(
      parsed,
      {
        method: "POST",
        headers: {
          ...params.headers,
          "Content-Length": String(Buffer.byteLength(params.body, "utf8")),
        },
        lookup: safeLookup,
        timeout: params.timeoutMs,
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;

        if (statusCode >= 300 && statusCode < 400) {
          res.resume();
          finish({
            ok: false,
            statusCode,
            latencyMs: Date.now() - startedAt,
            responseSnippet: null,
            error: `HTTP ${statusCode} redirect blocked by SSRF guard`,
          });
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on("data", (chunk: Buffer) => {
          if (totalBytes < WEBHOOK_MAX_RESPONSE_BYTES) {
            const remaining = WEBHOOK_MAX_RESPONSE_BYTES - totalBytes;
            chunks.push(chunk.subarray(0, remaining));
          }
          totalBytes += chunk.length;
          if (totalBytes >= WEBHOOK_MAX_RESPONSE_BYTES) {
            res.destroy();
          }
        });

        const finalizeResponse = () => {
          const snippet =
            chunks.length > 0
              ? Buffer.concat(chunks).toString("utf8").trim().slice(0, 512)
              : null;
          const ok = statusCode >= 200 && statusCode < 300;
          finish({
            ok,
            statusCode,
            latencyMs: Date.now() - startedAt,
            responseSnippet: snippet,
            error: ok ? null : `Webhook returned HTTP ${statusCode}`,
          });
        };

        res.on("end", finalizeResponse);
        res.on("close", finalizeResponse);
        res.on("error", (err) => {
          finish({
            ok: false,
            statusCode,
            latencyMs: Date.now() - startedAt,
            responseSnippet: null,
            error: err.message,
          });
        });
      },
    );

    req.setTimeout(params.timeoutMs, () => {
      req.destroy(new Error(`Webhook request timed out after ${params.timeoutMs}ms`));
    });

    req.on("error", (err) => {
      finish({
        ok: false,
        statusCode: null,
        latencyMs: Date.now() - startedAt,
        responseSnippet: null,
        error: err.message || "Outbound webhook network error",
      });
    });

    req.write(params.body, "utf8");
    req.end();
  });
}

export function buildSignedWebhookHeaders(params: {
  eventType: string;
  deliveryId: string;
  idempotencyKey: string;
  signingSecret: string;
  rawBody: string;
  timestampSec?: number;
}): Record<string, string> {
  const timestampSec = params.timestampSec ?? Math.floor(Date.now() / 1000);
  const signature = signWebhookPayload(
    params.signingSecret,
    timestampSec,
    params.rawBody,
  );
  return {
    "Content-Type": "application/json; charset=utf-8",
    "User-Agent": "FastCC-QR-Webhooks/1.0 (+https://qrfast.cc)",
    "X-FastCC-Event": params.eventType,
    "X-FastCC-Delivery-Id": params.deliveryId,
    "X-FastCC-Idempotency-Key": params.idempotencyKey,
    "X-FastCC-Timestamp": String(timestampSec),
    "X-FastCC-Signature": signature,
  };
}

async function deliverSingleClaimedRow(
  delivery: WebhookDeliveryRow,
  endpoint: { id: string; url: string; signing_secret: string },
  transport: WebhookHttpTransport,
): Promise<OutboundWebhookResponse> {
  let plainSecret: string;
  try {
    plainSecret = unsealWebhookSecret(endpoint.signing_secret);
  } catch (err) {
    return {
      ok: false,
      statusCode: null,
      latencyMs: 0,
      responseSnippet: null,
      error:
        err instanceof Error
          ? err.message
          : "Failed to decrypt webhook signing secret.",
    };
  }

  const rawBody = JSON.stringify(delivery.payload);
  const headers = buildSignedWebhookHeaders({
    eventType: delivery.event_type,
    deliveryId: delivery.id,
    idempotencyKey: delivery.idempotency_key,
    signingSecret: plainSecret,
    rawBody,
  });

  return transport({
    url: endpoint.url,
    headers,
    body: rawBody,
    timeoutMs: WEBHOOK_TIMEOUT_MS,
  });
}

export interface DispatchBatchResult {
  claimed: number;
  delivered: number;
  failed: number;
}

/**
 * Claims pending/retrying/stale-lease webhook deliveries via `FOR UPDATE OF d SKIP LOCKED`
 * and dispatches them concurrently with strict 5s timeouts and SSRF protection.
 */
export async function dispatchPendingWebhookDeliveries(options?: {
  ownerId?: string | null;
  limit?: number;
  transport?: WebhookHttpTransport;
}): Promise<DispatchBatchResult> {
  const admin = createAdminClient();
  if (!admin) {
    return { claimed: 0, delivered: 0, failed: 0 };
  }

  const { data: claimedRows, error: claimErr } = await admin.rpc(
    "claim_webhook_deliveries",
    {
      p_limit: options?.limit ?? 10,
      p_owner_id: options?.ownerId ?? null,
    },
  );

  if (claimErr || !Array.isArray(claimedRows) || claimedRows.length === 0) {
    return { claimed: 0, delivered: 0, failed: 0 };
  }

  const endpointIds = Array.from(
    new Set(claimedRows.map((d) => d.endpoint_id)),
  );
  const { data: endpoints } = await admin
    .from("webhook_endpoints")
    .select("id, url, signing_secret")
    .in("id", endpointIds);

  const endpointMap = new Map(
    (endpoints ?? []).map((ep) => [ep.id, ep]),
  );
  const transport = options?.transport ?? defaultWebhookTransport;

  let delivered = 0;
  let failed = 0;

  // Bounded concurrency: process in chunks of 5
  for (let i = 0; i < claimedRows.length; i += 5) {
    const chunk = claimedRows.slice(i, i + 5);
    await Promise.allSettled(
      chunk.map(async (delivery) => {
        const ep = endpointMap.get(delivery.endpoint_id);
        const outcome: OutboundWebhookResponse = ep
          ? await deliverSingleClaimedRow(delivery, ep, transport)
          : {
              ok: false,
              statusCode: null,
              latencyMs: 0,
              responseSnippet: null,
              error: "Webhook endpoint no longer exists.",
            };

        if (outcome.ok) delivered += 1;
        else failed += 1;

        await admin.rpc("record_webhook_delivery_result", {
          p_delivery_id: delivery.id,
          p_success: outcome.ok,
          p_response_status: outcome.statusCode,
          p_latency_ms: outcome.latencyMs,
          p_last_error: outcome.error,
          p_response_snippet: outcome.responseSnippet,
        });
      }),
    );
  }

  return {
    claimed: claimedRows.length,
    delivered,
    failed,
  };
}

export interface LiveTestDeliveryTrace {
  deliveryId: string;
  status: string;
  responseStatus: number | null;
  latencyMs: number;
  requestHeaders: Record<string, string>;
  payload: Json;
  responseSnippet: string | null;
  error: string | null;
}

/**
 * Creates a `webhook.test` delivery row, dispatches it immediately with full HMAC
 * signature headers, records the result, and returns the live trace for Dashboard UI.
 */
export async function sendTestWebhookEvent(
  ownerId: string,
  endpointId: string,
  transport: WebhookHttpTransport = defaultWebhookTransport,
): Promise<LiveTestDeliveryTrace> {
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("Server admin client is not configured.");
  }

  const { data: endpoint, error: epErr } = await admin
    .from("webhook_endpoints")
    .select("id, owner_id, name, url, signing_secret")
    .eq("id", endpointId)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (epErr || !endpoint) {
    throw new Error("Webhook endpoint not found.");
  }

  const eventId = crypto.randomUUID();
  const idempotencyKey = `test:${eventId}`;
  const nowIso = new Date().toISOString();
  const payload = {
    id: eventId,
    type: "webhook.test",
    created_at: nowIso,
    idempotency_key: idempotencyKey,
    workspace_id: ownerId,
    data: {
      message: "FastCC QR live webhook test event",
      endpoint_id: endpoint.id,
      endpoint_name: endpoint.name,
      sample_asset: {
        short_code: "TEST0001",
        asset_title: "DG Set 125 kVA (Test)",
        equipment_status: "faulty",
        inspector_name: "Ramesh Kumar",
        is_duplicate_photo: false,
      },
    },
  } satisfies Json;

  const { data: inserted, error: insErr } = await admin
    .from("webhook_deliveries")
    .insert({
      owner_id: ownerId,
      endpoint_id: endpoint.id,
      event_id: eventId,
      event_type: "webhook.test",
      idempotency_key: idempotencyKey,
      payload,
      status: "delivering",
      claimed_at: nowIso,
      max_attempts: 1,
    })
    .select()
    .single();

  if (insErr || !inserted) {
    throw new Error(insErr?.message ?? "Failed to create test delivery.");
  }

  const plainSecret = unsealWebhookSecret(endpoint.signing_secret);
  const rawBody = JSON.stringify(payload);
  const requestHeaders = buildSignedWebhookHeaders({
    eventType: "webhook.test",
    deliveryId: inserted.id,
    idempotencyKey,
    signingSecret: plainSecret,
    rawBody,
  });

  const outcome = await transport({
    url: endpoint.url,
    headers: requestHeaders,
    body: rawBody,
    timeoutMs: WEBHOOK_TIMEOUT_MS,
  });

  const { data: updated } = await admin.rpc("record_webhook_delivery_result", {
    p_delivery_id: inserted.id,
    p_success: outcome.ok,
    p_response_status: outcome.statusCode,
    p_latency_ms: outcome.latencyMs,
    p_last_error: outcome.error,
    p_response_snippet: outcome.responseSnippet,
  });

  return {
    deliveryId: inserted.id,
    status: updated?.status ?? (outcome.ok ? "delivered" : "dead_letter"),
    responseStatus: outcome.statusCode,
    latencyMs: outcome.latencyMs,
    requestHeaders,
    payload,
    responseSnippet: outcome.responseSnippet,
    error: outcome.error,
  };
}

/**
 * Resets circuit breaker & delivery attempt state for an owner's DLQ/retrying item
 * and dispatches it immediately.
 */
export async function replayWebhookDelivery(
  ownerId: string,
  deliveryId: string,
  transport: WebhookHttpTransport = defaultWebhookTransport,
): Promise<WebhookDeliveryRow | null> {
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("Server admin client is not configured.");
  }

  const { data: prepared, error: prepErr } = await admin.rpc(
    "prepare_webhook_delivery_replay",
    {
      p_delivery_id: deliveryId,
      p_owner_id: ownerId,
    },
  );

  if (prepErr || !prepared) {
    return null;
  }

  const { data: endpoint } = await admin
    .from("webhook_endpoints")
    .select("id, url, signing_secret")
    .eq("id", prepared.endpoint_id)
    .maybeSingle();

  const outcome: OutboundWebhookResponse = endpoint
    ? await deliverSingleClaimedRow(prepared, endpoint, transport)
    : {
        ok: false,
        statusCode: null,
        latencyMs: 0,
        responseSnippet: null,
        error: "Webhook endpoint no longer exists.",
      };

  const { data: finalized } = await admin.rpc(
    "record_webhook_delivery_result",
    {
      p_delivery_id: prepared.id,
      p_success: outcome.ok,
      p_response_status: outcome.statusCode,
      p_latency_ms: outcome.latencyMs,
      p_last_error: outcome.error,
      p_response_snippet: outcome.responseSnippet,
    },
  );

  return finalized ?? prepared;
}
