import { NextResponse } from "next/server";
import { getMaxWebhookEndpoints } from "@/lib/billing/constants";
import { assertSafeWebhookUrl } from "@/lib/ssrf-guard";
import {
  generateWebhookSecret,
  sealWebhookSecret,
} from "@/lib/agent-ops/crypto";
import {
  agentOpsMigrationPendingResponse,
  isMissingAgentOpsMigrationError,
  requirePaidDashboardAgentOpsSession,
} from "@/lib/agent-ops/dashboard-auth";
import type { Database } from "@/types/database";

const ALLOWED_EVENTS = new Set([
  "inspection.logged",
  "inspection.failed",
  "duplicate_photo.flagged",
]);

const SAFE_ENDPOINT_SELECT =
  "id, name, url, secret_last4, subscribed_events, enabled, consecutive_failures, circuit_open_until, last_delivery_at, last_status_code, created_at, updated_at";

export async function GET() {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.session.admin
    .from("webhook_endpoints")
    .select(SAFE_ENDPOINT_SELECT)
    .eq("owner_id", auth.session.userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to load webhook endpoints." },
      { status: 500 },
    );
  }

  return NextResponse.json({ endpoints: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  let body: {
    name?: unknown;
    url?: unknown;
    subscribed_events?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name =
    typeof body.name === "string" && body.name.trim()
      ? body.name.trim().slice(0, 80)
      : "Ops Webhook";
  const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
  const ssrfCheck = await assertSafeWebhookUrl(rawUrl);

  if (!ssrfCheck.ok || !ssrfCheck.normalizedUrl) {
    return NextResponse.json(
      {
        error: ssrfCheck.error ?? "Webhook URL rejected by security policy.",
        code: "ssrf_blocked",
      },
      { status: 400 },
    );
  }

  const rawEvents = Array.isArray(body.subscribed_events)
    ? body.subscribed_events
    : ["inspection.logged", "inspection.failed", "duplicate_photo.flagged"];
  const subscribedEvents = Array.from(
    new Set(
      rawEvents.filter(
        (ev): ev is string => typeof ev === "string" && ALLOWED_EVENTS.has(ev),
      ),
    ),
  );
  if (subscribedEvents.length === 0) {
    return NextResponse.json(
      { error: "Select at least one valid webhook event." },
      { status: 400 },
    );
  }

  const maxEndpoints = getMaxWebhookEndpoints(auth.session.plan);
  const { count, error: countErr } = await auth.session.admin
    .from("webhook_endpoints")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", auth.session.userId);

  if (countErr) {
    if (isMissingAgentOpsMigrationError(countErr)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to check webhook quota." },
      { status: 500 },
    );
  }

  if ((count ?? 0) >= maxEndpoints) {
    return NextResponse.json(
      {
        error: `Webhook endpoint limit (${maxEndpoints}) reached for your plan.`,
      },
      { status: 403 },
    );
  }

  const plaintextSecret = generateWebhookSecret();
  const sealedSecret = sealWebhookSecret(plaintextSecret);
  const secretLast4 = plaintextSecret.slice(-4);

  const { data: inserted, error: insertErr } = await auth.session.admin
    .from("webhook_endpoints")
    .insert({
      owner_id: auth.session.userId,
      name,
      url: ssrfCheck.normalizedUrl,
      signing_secret: sealedSecret,
      secret_last4: secretLast4,
      subscribed_events: subscribedEvents,
      enabled: true,
    })
    .select(SAFE_ENDPOINT_SELECT)
    .single();

  if (insertErr || !inserted) {
    if (isMissingAgentOpsMigrationError(insertErr)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: insertErr?.message ?? "Failed to create webhook endpoint." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      endpoint: inserted,
      signingSecret: plaintextSecret,
    },
    { status: 201 },
  );
}

export async function PATCH(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  let body: {
    id?: unknown;
    enabled?: unknown;
    reset_circuit?: unknown;
    subscribed_events?: unknown;
    url?: unknown;
    name?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Missing endpoint id." }, { status: 400 });
  }

  const updates: Database["public"]["Tables"]["webhook_endpoints"]["Update"] =
    {};
  if (typeof body.enabled === "boolean") {
    updates.enabled = body.enabled;
  }
  if (body.reset_circuit === true) {
    updates.consecutive_failures = 0;
    updates.circuit_open_until = null;
  }
  if (typeof body.name === "string" && body.name.trim()) {
    updates.name = body.name.trim().slice(0, 80);
  }
  if (typeof body.url === "string" && body.url.trim()) {
    const ssrfCheck = await assertSafeWebhookUrl(body.url.trim());
    if (!ssrfCheck.ok || !ssrfCheck.normalizedUrl) {
      return NextResponse.json(
        {
          error: ssrfCheck.error ?? "Webhook URL rejected by SSRF guard.",
          code: "ssrf_blocked",
        },
        { status: 400 },
      );
    }
    updates.url = ssrfCheck.normalizedUrl;
  }
  if (Array.isArray(body.subscribed_events)) {
    const valid = Array.from(
      new Set(
        body.subscribed_events.filter(
          (ev): ev is string => typeof ev === "string" && ALLOWED_EVENTS.has(ev),
        ),
      ),
    );
    if (valid.length === 0) {
      return NextResponse.json(
        { error: "Select at least one valid webhook event." },
        { status: 400 },
      );
    }
    updates.subscribed_events = valid;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const { data: updated, error } = await auth.session.admin
    .from("webhook_endpoints")
    .update(updates)
    .eq("id", id)
    .eq("owner_id", auth.session.userId)
    .select(SAFE_ENDPOINT_SELECT)
    .maybeSingle();

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to update webhook endpoint." },
      { status: 500 },
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Webhook endpoint not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({ endpoint: updated });
}

export async function DELETE(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return NextResponse.json({ error: "Missing endpoint id." }, { status: 400 });
  }

  const { error } = await auth.session.admin
    .from("webhook_endpoints")
    .delete()
    .eq("id", id)
    .eq("owner_id", auth.session.userId);

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to delete webhook endpoint." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
