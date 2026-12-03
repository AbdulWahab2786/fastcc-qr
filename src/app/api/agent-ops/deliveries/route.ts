import { NextResponse } from "next/server";
import {
  agentOpsMigrationPendingResponse,
  isMissingAgentOpsMigrationError,
  requirePaidDashboardAgentOpsSession,
} from "@/lib/agent-ops/dashboard-auth";
import { dispatchPendingWebhookDeliveries } from "@/lib/agent-ops/webhook-dispatcher";
import type { WebhookDeliveryStatus } from "@/types/database";

const VALID_STATUSES = new Set<WebhookDeliveryStatus>([
  "pending",
  "delivering",
  "delivered",
  "retrying",
  "dead_letter",
]);

export async function GET(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status")?.trim() ?? "";
  const endpointFilter = searchParams.get("endpoint_id")?.trim() ?? "";
  const shouldFlush = searchParams.get("flush") === "1";

  if (shouldFlush) {
    try {
      await dispatchPendingWebhookDeliveries({
        ownerId: auth.session.userId,
        limit: 10,
      });
    } catch {
      // Non-fatal opportunistic sweep
    }
  }

  let query = auth.session.admin
    .from("webhook_deliveries")
    .select(
      "id, endpoint_id, event_id, event_type, inspection_log_id, qr_code_id, idempotency_key, payload, status, attempt_count, max_attempts, next_retry_at, delivered_at, response_status, latency_ms, last_error, response_body_snippet, created_at",
    )
    .eq("owner_id", auth.session.userId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (statusFilter && VALID_STATUSES.has(statusFilter as WebhookDeliveryStatus)) {
    query = query.eq("status", statusFilter as WebhookDeliveryStatus);
  }

  if (endpointFilter) {
    query = query.eq("endpoint_id", endpointFilter);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to load webhook delivery logs." },
      { status: 500 },
    );
  }

  return NextResponse.json({ deliveries: data ?? [] });
}
