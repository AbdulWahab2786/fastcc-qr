"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Key,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Webhook,
  XCircle,
} from "lucide-react";
import {
  API_KEY_SCOPE_PRESETS,
  buildClaudeMcpSnippet,
  buildCurlHealthSnippet,
  buildCursorMcpSnippet,
  buildN8nWebhookVerifySnippet,
  WEBHOOK_EVENT_TYPES,
} from "@/lib/agent-ops/constants";
import { canUseAgentOps, PLAN_SPECS } from "@/lib/billing/constants";
import type {
  ApiKeyScope,
  Json,
  PlanTier,
  WebhookDeliveryStatus,
  WebhookEventType,
} from "@/types/database";

interface ApiKeyItem {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
  optimistic?: boolean;
}

interface WebhookEndpointItem {
  id: string;
  name: string;
  url: string;
  secret_last4: string;
  subscribed_events: string[];
  enabled: boolean;
  consecutive_failures: number;
  circuit_open_until: string | null;
  last_delivery_at: string | null;
  last_status_code: number | null;
  created_at: string;
}

interface WebhookDeliveryItem {
  id: string;
  endpoint_id: string;
  event_id: string;
  event_type: WebhookEventType;
  idempotency_key: string;
  payload: Json;
  status: WebhookDeliveryStatus;
  attempt_count: number;
  max_attempts: number;
  next_retry_at: string | null;
  delivered_at: string | null;
  response_status: number | null;
  latency_ms: number | null;
  last_error: string | null;
  response_body_snippet: string | null;
  created_at: string;
}

interface TestDeliveryTrace {
  deliveryId: string;
  status: string;
  responseStatus: number | null;
  latencyMs: number;
  requestHeaders: Record<string, string>;
  payload: Json;
  responseSnippet: string | null;
  error: string | null;
}

type ConsoleTab = "keys" | "webhooks" | "deliveries";
type SnippetTab = "claude" | "cursor" | "n8n" | "curl";
type DeliveryFilter = "all" | "delivered" | "retrying" | "dead_letter";

function formatShortTime(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DeliveryStatusBadge({
  status,
  hitStop,
}: {
  status: WebhookDeliveryStatus;
  hitStop?: boolean;
}) {
  const animClass = hitStop ? "fastcc-status-flash" : "";
  switch (status) {
    case "delivered":
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-action-green ${animClass}`}
        >
          <CheckCircle2 className="h-3 w-3" />
          Delivered
        </span>
      );
    case "retrying":
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ${animClass}`}
        >
          <RefreshCw className="h-3 w-3" />
          Retrying
        </span>
      );
    case "dead_letter":
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-alert-red ${animClass}`}
        >
          <XCircle className="h-3 w-3" />
          Dead Letter
        </span>
      );
    case "delivering":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-utility-blue/30 bg-utility-blue/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-utility-blue">
          <Loader2 className="h-3 w-3 animate-spin" />
          Delivering
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
          Pending
        </span>
      );
  }
}

export function AgentOpsPanel({ plan }: { plan: PlanTier }) {
  const isEnabledPlan = canUseAgentOps(plan);
  const planSpec = PLAN_SPECS[plan];

  const [activeTab, setActiveTab] = useState<ConsoleTab>("keys");
  const [snippetTab, setSnippetTab] = useState<SnippetTab>("claude");
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>("all");

  const [loading, setLoading] = useState(isEnabledPlan);
  const [migrationPending, setMigrationPending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [endpoints, setEndpoints] = useState<WebhookEndpointItem[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);

  // API key creation state
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyPreset, setNewKeyPreset] = useState<"read_write" | "read_only">(
    "read_write",
  );
  const [mintingKey, setMintingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{
    name: string;
    token: string;
  } | null>(null);
  const [keyHitStopId, setKeyHitStopId] = useState<string | null>(null);

  // Webhook creation state
  const [newHookName, setNewHookName] = useState("");
  const [newHookUrl, setNewHookUrl] = useState("");
  const [newHookEvents, setNewHookEvents] = useState<string[]>([
    "inspection.logged",
    "inspection.failed",
    "duplicate_photo.flagged",
  ]);
  const [creatingHook, setCreatingHook] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<{
    name: string;
    secret: string;
  } | null>(null);

  // Live test delivery trace
  const [testingEndpointId, setTestingEndpointId] = useState<string | null>(null);
  const [testTrace, setTestTrace] = useState<{
    endpointName: string;
    pending: boolean;
    trace: TestDeliveryTrace | null;
    error: string | null;
  } | null>(null);

  const emptySubscribe = () => () => {};
const getServerOrigin = () => "https://qrfast.cc";
const getClientOrigin = () =>
  typeof window !== "undefined" ? window.location.origin : "https://qrfast.cc";
  // Delivery replay & payload inspector
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [replayHitStopId, setReplayHitStopId] = useState<string | null>(null);
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(
    null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs] = useState<number>(() => Date.now());
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clientOrigin = useSyncExternalStore(
    emptySubscribe,
    getClientOrigin,
    getServerOrigin,
  );
  const mcpEndpointUrl = `${clientOrigin}/api/mcp`;

  const dlqCount = useMemo(
    () => deliveries.filter((d) => d.status === "dead_letter").length,
    [deliveries],
  );

  const filteredDeliveries = useMemo(() => {
    if (deliveryFilter === "all") return deliveries;
    return deliveries.filter((d) => d.status === deliveryFilter);
  }, [deliveries, deliveryFilter]);

  const endpointNameById = useMemo(
    () => new Map(endpoints.map((ep) => [ep.id, ep.name])),
    [endpoints],
  );

  async function loadAllAgentOps(flushRetries = false) {
    if (!isEnabledPlan) return;
    setErrorBanner(null);
    try {
      const [keysRes, hooksRes, delRes] = await Promise.all([
        fetch("/api/agent-ops/keys", { cache: "no-store" }),
        fetch("/api/agent-ops/webhooks", { cache: "no-store" }),
        fetch(`/api/agent-ops/deliveries${flushRetries ? "?flush=1" : ""}`, {
          cache: "no-store",
        }),
      ]);

      const [keysJson, hooksJson, delJson] = await Promise.all([
        keysRes.json().catch(() => ({})),
        hooksRes.json().catch(() => ({})),
        delRes.json().catch(() => ({})),
      ]);

      if (
        keysJson.migrationPending ||
        hooksJson.migrationPending ||
        delJson.migrationPending
      ) {
        setMigrationPending(true);
        return;
      }

      setMigrationPending(false);
      if (keysRes.ok && Array.isArray(keysJson.keys)) setKeys(keysJson.keys);
      if (hooksRes.ok && Array.isArray(hooksJson.endpoints))
        setEndpoints(hooksJson.endpoints);
      if (delRes.ok && Array.isArray(delJson.deliveries))
        setDeliveries(delJson.deliveries);
    } catch {
      // Non-fatal network error
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isEnabledPlan) return;
    let active = true;
    Promise.all([
      fetch("/api/agent-ops/keys", { cache: "no-store" }),
      fetch("/api/agent-ops/webhooks", { cache: "no-store" }),
      fetch("/api/agent-ops/deliveries?flush=1", { cache: "no-store" }),
    ])
      .then(async ([keysRes, hooksRes, delRes]) => {
        const [keysJson, hooksJson, delJson] = await Promise.all([
          keysRes.json().catch(() => ({})),
          hooksRes.json().catch(() => ({})),
          delRes.json().catch(() => ({})),
        ]);
        if (!active) return;
        if (
          keysJson.migrationPending ||
          hooksJson.migrationPending ||
          delJson.migrationPending
        ) {
          setMigrationPending(true);
          return;
        }
        setMigrationPending(false);
        if (keysRes.ok && Array.isArray(keysJson.keys)) setKeys(keysJson.keys);
        if (hooksRes.ok && Array.isArray(hooksJson.endpoints))
          setEndpoints(hooksJson.endpoints);
        if (delRes.ok && Array.isArray(delJson.deliveries))
          setDeliveries(delJson.deliveries);
      })
      .catch(() => {
        // Non-fatal network error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isEnabledPlan]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 2000);
    } catch {
      setErrorBanner("Could not copy to clipboard.");
    }
  }

  async function handleMintApiKey(e: FormEvent) {
    e.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      setErrorBanner("Enter a descriptive name for your API key.");
      return;
    }

    const preset = API_KEY_SCOPE_PRESETS.find((p) => p.id === newKeyPreset);
    const scopes: ApiKeyScope[] = preset?.scopes ?? ["read", "write"];
    const tempId = `opt-key-${Date.now()}`;
    const optimisticKey: ApiKeyItem = {
      id: tempId,
      name: trimmed,
      key_prefix: "qrfast_live_••••••••",
      scopes,
      last_used_at: null,
      revoked_at: null,
      created_at: new Date().toISOString(),
      optimistic: true,
    };

    setErrorBanner(null);
    setMintingKey(true);
    setKeys((prev) => [optimisticKey, ...prev]);

    try {
      const res = await fetch("/api/agent-ops/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, scopes }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        key?: ApiKeyItem;
        plaintextKey?: string;
        migrationPending?: boolean;
        error?: string;
      };

      if (!res.ok || !data.key || !data.plaintextKey) {
        setKeys((prev) => prev.filter((k) => k.id !== tempId));
        if (data.migrationPending) setMigrationPending(true);
        setErrorBanner(data.error || "Could not create API key.");
        return;
      }

      setKeys((prev) =>
        prev.map((k) => (k.id === tempId ? data.key! : k)),
      );
      setRevealedKey({ name: data.key.name, token: data.plaintextKey });
      setKeyHitStopId(data.key.id);
      setNewKeyName("");
    } catch {
      setKeys((prev) => prev.filter((k) => k.id !== tempId));
      setErrorBanner("Network error while creating API key.");
    } finally {
      setMintingKey(false);
    }
  }

  async function handleRevokeKey(item: ApiKeyItem) {
    if (item.optimistic || item.revoked_at) return;
    const prevSnapshot = keys;
    const optimisticRevokedAt = new Date().toISOString();

    setErrorBanner(null);
    setKeys((prev) =>
      prev.map((k) =>
        k.id === item.id ? { ...k, revoked_at: optimisticRevokedAt } : k,
      ),
    );

    try {
      const res = await fetch(
        `/api/agent-ops/keys?id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setKeys(prevSnapshot);
        setErrorBanner(data.error || "Failed to revoke API key.");
      }
    } catch {
      setKeys(prevSnapshot);
      setErrorBanner("Network error while revoking API key.");
    }
  }

  async function handleCreateWebhook(e: FormEvent) {
    e.preventDefault();
    const url = newHookUrl.trim();
    const name = newHookName.trim() || "Ops Webhook";
    if (!url || newHookEvents.length === 0) {
      setErrorBanner("Provide a valid HTTPS webhook URL and select at least one event.");
      return;
    }

    setErrorBanner(null);
    setCreatingHook(true);

    try {
      const res = await fetch("/api/agent-ops/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          url,
          subscribed_events: newHookEvents,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        endpoint?: WebhookEndpointItem;
        signingSecret?: string;
        migrationPending?: boolean;
        error?: string;
      };

      if (!res.ok || !data.endpoint || !data.signingSecret) {
        if (data.migrationPending) setMigrationPending(true);
        setErrorBanner(data.error || "Could not register webhook endpoint.");
        return;
      }

      setEndpoints((prev) => [data.endpoint!, ...prev]);
      setRevealedSecret({
        name: data.endpoint.name,
        secret: data.signingSecret,
      });
      setNewHookName("");
      setNewHookUrl("");
    } catch {
      setErrorBanner("Network error while creating webhook endpoint.");
    } finally {
      setCreatingHook(false);
    }
  }

  async function handleToggleWebhookEnabled(ep: WebhookEndpointItem) {
    const prevSnapshot = endpoints;
    const nextEnabled = !ep.enabled;
    setErrorBanner(null);
    setEndpoints((prev) =>
      prev.map((item) =>
        item.id === ep.id ? { ...item, enabled: nextEnabled } : item,
      ),
    );

    try {
      const res = await fetch("/api/agent-ops/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ep.id, enabled: nextEnabled }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        endpoint?: WebhookEndpointItem;
        error?: string;
      };
      if (!res.ok || !data.endpoint) {
        setEndpoints(prevSnapshot);
        setErrorBanner(data.error || "Could not update webhook status.");
        return;
      }
      setEndpoints((prev) =>
        prev.map((item) => (item.id === ep.id ? data.endpoint! : item)),
      );
    } catch {
      setEndpoints(prevSnapshot);
      setErrorBanner("Network error updating webhook.");
    }
  }

  async function handleResetCircuit(ep: WebhookEndpointItem) {
    setErrorBanner(null);
    try {
      const res = await fetch("/api/agent-ops/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: ep.id, reset_circuit: true, enabled: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        endpoint?: WebhookEndpointItem;
        error?: string;
      };
      if (!res.ok || !data.endpoint) {
        setErrorBanner(data.error || "Could not reset circuit breaker.");
        return;
      }
      setEndpoints((prev) =>
        prev.map((item) => (item.id === ep.id ? data.endpoint! : item)),
      );
    } catch {
      setErrorBanner("Network error resetting circuit breaker.");
    }
  }

  async function handleRotateSecret(ep: WebhookEndpointItem) {
    setErrorBanner(null);
    try {
      const res = await fetch(
        `/api/agent-ops/webhooks/${encodeURIComponent(ep.id)}/rotate-secret`,
        { method: "POST" },
      );
      const data = (await res.json().catch(() => ({}))) as {
        secret_last4?: string;
        signingSecret?: string;
        error?: string;
      };
      if (!res.ok || !data.signingSecret) {
        setErrorBanner(data.error || "Could not rotate signing secret.");
        return;
      }
      setEndpoints((prev) =>
        prev.map((item) =>
          item.id === ep.id
            ? { ...item, secret_last4: data.secret_last4 ?? item.secret_last4 }
            : item,
        ),
      );
      setRevealedSecret({ name: ep.name, secret: data.signingSecret });
    } catch {
      setErrorBanner("Network error rotating webhook secret.");
    }
  }

  async function handleDeleteWebhook(ep: WebhookEndpointItem) {
    const prevSnapshot = endpoints;
    setEndpoints((prev) => prev.filter((item) => item.id !== ep.id));
    try {
      const res = await fetch(
        `/api/agent-ops/webhooks?id=${encodeURIComponent(ep.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setEndpoints(prevSnapshot);
        setErrorBanner("Failed to delete webhook endpoint.");
      }
    } catch {
      setEndpoints(prevSnapshot);
      setErrorBanner("Network error deleting webhook.");
    }
  }

  async function handleSendTestEvent(ep: WebhookEndpointItem) {
    setErrorBanner(null);
    setTestingEndpointId(ep.id);
    setTestTrace({
      endpointName: ep.name,
      pending: true,
      trace: null,
      error: null,
    });

    try {
      const res = await fetch(
        `/api/agent-ops/webhooks/${encodeURIComponent(ep.id)}/test`,
        { method: "POST" },
      );
      const data = (await res.json().catch(() => ({}))) as {
        trace?: TestDeliveryTrace;
        error?: string;
      };
      if (!res.ok || !data.trace) {
        setTestTrace({
          endpointName: ep.name,
          pending: false,
          trace: null,
          error: data.error || "Test delivery failed.",
        });
        return;
      }
      setTestTrace({
        endpointName: ep.name,
        pending: false,
        trace: data.trace,
        error: null,
      });
      void loadAllAgentOps(false);
    } catch {
      setTestTrace({
        endpointName: ep.name,
        pending: false,
        trace: null,
        error: "Network error sending test event.",
      });
    } finally {
      setTestingEndpointId(null);
    }
  }

  async function handleReplayDelivery(item: WebhookDeliveryItem) {
    const prevSnapshot = deliveries;
    setErrorBanner(null);
    setReplayingId(item.id);
    setDeliveries((prev) =>
      prev.map((d) =>
        d.id === item.id ? { ...d, status: "delivering", last_error: null } : d,
      ),
    );

    try {
      const res = await fetch(
        `/api/agent-ops/deliveries/${encodeURIComponent(item.id)}/replay`,
        { method: "POST" },
      );
      const data = (await res.json().catch(() => ({}))) as {
        delivery?: WebhookDeliveryItem;
        error?: string;
      };
      if (!res.ok || !data.delivery) {
        setDeliveries(prevSnapshot);
        setErrorBanner(data.error || "Failed to replay delivery.");
        return;
      }
      setDeliveries((prev) =>
        prev.map((d) => (d.id === item.id ? data.delivery! : d)),
      );
      if (data.delivery.status === "delivered") {
        setReplayHitStopId(item.id);
      }
      void loadAllAgentOps(false);
    } catch {
      setDeliveries(prevSnapshot);
      setErrorBanner("Network error replaying webhook delivery.");
    } finally {
      setReplayingId(null);
    }
  }

  const snippetContent = useMemo(() => {
    const keyHint = revealedKey?.token ?? "";
    const origin = clientOrigin;
    if (snippetTab === "claude") return buildClaudeMcpSnippet(keyHint, origin);
    if (snippetTab === "cursor") return buildCursorMcpSnippet(keyHint, origin);
    if (snippetTab === "n8n") return buildN8nWebhookVerifySnippet();
    return buildCurlHealthSnippet(keyHint, origin);
  }, [snippetTab, revealedKey, clientOrigin]);

  return (
    <section
      aria-labelledby="agent-ops-heading"
      className="mb-8 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-action-green/10 text-action-green">
            <Bot className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="agent-ops-heading"
                className="text-base font-semibold tracking-tight text-ink"
              >
                Developer &amp; API (AI Tools &amp; Webhooks)
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  isEnabledPlan
                    ? "border-action-green/30 bg-action-green/10 text-action-green"
                    : "border-utility-blue/30 bg-utility-blue/10 text-utility-blue"
                }`}
              >
                {isEnabledPlan ? `${planSpec.name} Active` : "Pro / Business"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Optional for technical teams: connect AI assistants (Claude,
              Cursor) or send automatic alerts to Slack, Zapier, n8n, and your
              internal software.
            </p>
          </div>
        </div>

        {isEnabledPlan ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-ink">
              <Terminal className="h-3.5 w-3.5 text-utility-blue" />
              <span className="max-w-[200px] truncate">{mcpEndpointUrl}</span>
              <button
                type="button"
                onClick={() => handleCopyText("mcp-url", mcpEndpointUrl)}
                className="ml-1 rounded px-1 py-0.5 text-ink-muted hover:bg-canvas-muted hover:text-ink"
                aria-label="Copy MCP endpoint URL"
              >
                {copiedId === "mcp-url" ? (
                  <Check className="h-3 w-3 text-action-green" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </span>
            <button
              type="button"
              onClick={() => void loadAllAgentOps(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        ) : (
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Unlock on Pro (₹999/mo)</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {!isEnabledPlan ? (
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-border bg-canvas p-4 lg:grid-cols-2">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-utility-blue">
              Official Streamable HTTP MCP Server
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Expose <code className="font-mono">list_assets</code>,{" "}
              <code className="font-mono">get_failed_inspections</code>,{" "}
              <code className="font-mono">get_duplicate_photo_alerts</code>,{" "}
              <code className="font-mono">create_qr_asset</code>, and{" "}
              <code className="font-mono">get_audit_summary</code> directly to
              Claude &amp; Cursor.
            </p>
            <pre className="mt-2.5 overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-[11px] text-ink">
              {buildCursorMcpSnippet("qrfast_live_••••••••")}
            </pre>
          </div>
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-action-green">
              HMAC-Signed Webhooks + Dead-Letter Queue
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Instant outbox delivery on{" "}
              <code className="font-mono">inspection.failed</code> &amp;{" "}
              <code className="font-mono">duplicate_photo.flagged</code> with
              SSRF firewall, 5-failure circuit breaker, and 1-click DLQ replay.
            </p>
            <pre className="mt-2.5 overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-[11px] text-ink">
{`X-FastCC-Event: inspection.failed
X-FastCC-Signature: t=1764775246,v1=9f8e...
{
  "type": "inspection.failed",
  "data": { "asset_title": "DG Set 125 kVA", "equipment_status": "faulty" }
}`}
            </pre>
          </div>
        </div>
      ) : (
        <>
          {migrationPending ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Database setup required: run{" "}
                  <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                    supabase/migrations/008_agent_ops_api_webhooks.sql
                  </code>{" "}
                  in your Supabase SQL Editor to enable API Keys, Webhooks, and
                  MCP.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadAllAgentOps(false)}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-600/30 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-50"
              >
                <RefreshCw className="h-3 w-3" />
                Retry Check
              </button>
            </div>
          ) : null}

          {errorBanner ? (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs font-medium text-alert-red"
            >
              {errorBanner}
            </div>
          ) : null}

          {/* Sub-navigation Tabs */}
          <div
            role="tablist"
            aria-label="Agent Ops sections"
            className="mt-4 flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "keys"}
              onClick={() => setActiveTab("keys")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "keys"
                  ? "bg-ink text-white"
                  : "border border-border bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <Key className="h-3.5 w-3.5" />
              API Keys &amp; AI Setup (MCP) ({keys.filter((k) => !k.revoked_at).length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "webhooks"}
              onClick={() => setActiveTab("webhooks")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "webhooks"
                  ? "bg-ink text-white"
                  : "border border-border bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <Webhook className="h-3.5 w-3.5" />
              Webhooks ({endpoints.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "deliveries"}
              onClick={() => setActiveTab("deliveries")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "deliveries"
                  ? "bg-ink text-white"
                  : "border border-border bg-canvas text-ink-muted hover:text-ink"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              Delivery History
              {dlqCount > 0 ? (
                <span className="rounded-full bg-alert-red px-1.5 py-0.2 font-mono text-[10px] text-white">
                  {dlqCount}
                </span>
              ) : null}
            </button>
          </div>

          {/* TAB 1: API KEYS & MCP */}
          {activeTab === "keys" ? (
            <div className="mt-4 space-y-4">
              {revealedKey ? (
                <div
                  key={keyHitStopId ?? revealedKey.token}
                  className="fastcc-hit-stop flex flex-wrap items-center justify-between gap-3 rounded-lg border border-action-green/40 bg-action-green/10 px-4 py-3 text-xs text-ink"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-action-green">
                      API Key Minted: {revealedKey.name} (shown once — copy now)
                    </p>
                    <code className="mt-1 block break-all rounded bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-ink">
                      {revealedKey.token}
                    </code>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText("revealed-api-key", revealedKey.token)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                    >
                      {copiedId === "revealed-api-key" ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Key
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealedKey(null)}
                      className="text-xs font-semibold text-ink-muted hover:text-ink"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : null}

              <form
                onSubmit={handleMintApiKey}
                className="flex flex-col gap-2.5 sm:flex-row sm:items-end"
              >
                <div className="flex-1">
                  <label
                    htmlFor="agent-key-name"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Key Name
                  </label>
                  <input
                    id="agent-key-name"
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="e.g. Claude Ops Agent / n8n Plant Sync"
                    maxLength={80}
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                  />
                </div>
                <div className="w-full sm:w-56">
                  <label
                    htmlFor="agent-key-scope"
                    className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                  >
                    Access Scope
                  </label>
                  <select
                    id="agent-key-scope"
                    value={newKeyPreset}
                    onChange={(e) =>
                      setNewKeyPreset(
                        e.target.value as "read_write" | "read_only",
                      )
                    }
                    className="mt-1 h-9 w-full rounded-lg border border-border bg-canvas px-2.5 text-xs text-ink focus:border-ink focus:outline-none"
                  >
                    {API_KEY_SCOPE_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={mintingKey || loading}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-ink px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {mintingKey ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Mint API Key
                </button>
              </form>

              {keys.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-canvas-muted/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Prefix</th>
                        <th className="px-3 py-2">Scopes</th>
                        <th className="px-3 py-2">Last Used</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {keys.map((item) => (
                        <tr
                          key={item.id}
                          className={item.revoked_at ? "opacity-55" : ""}
                        >
                          <td className="px-3 py-2 font-medium text-ink">
                            {item.name}
                          </td>
                          <td className="px-3 py-2 font-mono text-ink-muted">
                            {item.key_prefix}•••
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex gap-1">
                              {item.scopes.map((sc) => (
                                <span
                                  key={sc}
                                  className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink"
                                >
                                  {sc}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">
                            {formatShortTime(item.last_used_at)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {item.revoked_at ? (
                              <span className="font-mono text-[11px] text-alert-red">
                                Revoked
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={item.optimistic}
                                onClick={() => void handleRevokeKey(item)}
                                className="inline-flex items-center gap-1 rounded border border-alert-red/30 px-2 py-1 text-[11px] font-medium text-alert-red hover:bg-alert-red/5 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : !loading ? (
                <p className="rounded-lg border border-dashed border-border bg-canvas px-4 py-4 text-center text-xs text-ink-muted">
                  No API keys minted yet. Mint a key above to connect Claude
                  Desktop, Cursor, or REST automations.
                </p>
              ) : null}

              {/* 1-Click Copy Config Snippets */}
              <div className="rounded-lg border border-border bg-canvas p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Code2 className="h-3.5 w-3.5 text-utility-blue" />
                    <span className="text-xs font-semibold text-ink">
                      1-Click Integration Snippets
                    </span>
                    {(
                      [
                        { id: "claude", label: "Claude Desktop" },
                        { id: "cursor", label: "Cursor MCP" },
                        { id: "n8n", label: "n8n / Zapier HMAC" },
                        { id: "curl", label: "cURL Health" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSnippetTab(t.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                          snippetTab === t.id
                            ? "bg-ink text-white"
                            : "border border-border bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(`snippet-${snippetTab}`, snippetContent)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-canvas-muted"
                  >
                    {copiedId === `snippet-${snippetTab}` ? (
                      <>
                        <Check className="h-3 w-3 text-action-green" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Snippet
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink">
                  {snippetContent}
                </pre>
              </div>
            </div>
          ) : null}

          {/* TAB 2: WEBHOOKS & CIRCUIT HEALTH */}
          {activeTab === "webhooks" ? (
            <div className="mt-4 space-y-4">
              {revealedSecret ? (
                <div className="fastcc-hit-stop flex flex-wrap items-center justify-between gap-3 rounded-lg border border-action-green/40 bg-action-green/10 px-4 py-3 text-xs text-ink">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-action-green">
                      Signing Secret for {revealedSecret.name} (shown once —
                      copy now)
                    </p>
                    <code className="mt-1 block break-all rounded bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-ink">
                      {revealedSecret.secret}
                    </code>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(
                          "revealed-whsec",
                          revealedSecret.secret,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      {copiedId === "revealed-whsec" ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Secret
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealedSecret(null)}
                      className="text-xs font-semibold text-ink-muted hover:text-ink"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : null}

              <form
                onSubmit={handleCreateWebhook}
                className="space-y-3 rounded-lg border border-border bg-canvas p-3.5"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="hook-name"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      Endpoint Name
                    </label>
                    <input
                      id="hook-name"
                      type="text"
                      value={newHookName}
                      onChange={(e) => setNewHookName(e.target.value)}
                      placeholder="e.g. n8n Maintenance Router"
                      maxLength={80}
                      className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-3 text-xs text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="hook-url"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
                    >
                      HTTPS Endpoint URL (SSRF-Protected)
                    </label>
                    <input
                      id="hook-url"
                      type="url"
                      value={newHookUrl}
                      onChange={(e) => setNewHookUrl(e.target.value)}
                      placeholder="https://hooks.example.com/fastcc-qr"
                      required
                      className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-3 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {WEBHOOK_EVENT_TYPES.map((ev) => {
                      const checked = newHookEvents.includes(ev.id);
                      return (
                        <label
                          key={ev.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setNewHookEvents((prev) =>
                                prev.includes(ev.id)
                                  ? prev.filter((item) => item !== ev.id)
                                  : [...prev, ev.id],
                              );
                            }}
                            className="h-3.5 w-3.5 accent-action-green"
                          />
                          <span className="font-mono text-[11px]">
                            {ev.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingHook || loading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {creatingHook ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add Webhook
                  </button>
                </div>
              </form>

              {endpoints.length > 0 ? (
                <div className="space-y-2.5">
                  {endpoints.map((ep) => {
                    const circuitOpen =
                      ep.circuit_open_until !== null &&
                      Date.parse(ep.circuit_open_until) > nowMs;
                    return (
                      <div
                        key={ep.id}
                        className="rounded-lg border border-border bg-surface p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-ink">
                                {ep.name}
                              </span>
                              {circuitOpen ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-alert-red">
                                  <ShieldAlert className="h-3 w-3" />
                                  Circuit Open ({ep.consecutive_failures}{" "}
                                  failures)
                                </span>
                              ) : ep.consecutive_failures > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                                  Degraded ({ep.consecutive_failures}/5)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-action-green">
                                  <ShieldCheck className="h-3 w-3" />
                                  Healthy
                                </span>
                              )}
                              <span className="font-mono text-[11px] text-ink-muted">
                                whsec_••••{ep.secret_last4}
                              </span>
                            </div>
                            <p className="mt-1 truncate font-mono text-xs text-ink-muted">
                              {ep.url}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {ep.subscribed_events.map((ev) => (
                                <span
                                  key={ev}
                                  className="rounded border border-border bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink"
                                >
                                  {ev}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSendTestEvent(ep)}
                              disabled={testingEndpointId === ep.id}
                              className="inline-flex items-center gap-1 rounded-md border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1.5 text-[11px] font-semibold text-utility-blue hover:bg-utility-blue/15 disabled:opacity-50"
                            >
                              {testingEndpointId === ep.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Send className="h-3 w-3" />
                              )}
                              Send Test Event
                            </button>
                            {circuitOpen ? (
                              <button
                                type="button"
                                onClick={() => void handleResetCircuit(ep)}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Reset Circuit
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void handleToggleWebhookEnabled(ep)}
                              className={`rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
                                ep.enabled
                                  ? "border-action-green/30 bg-action-green/10 text-action-green"
                                  : "border-border bg-canvas-muted text-ink-muted"
                              }`}
                            >
                              {ep.enabled ? "Enabled" : "Paused"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRotateSecret(ep)}
                              className="rounded-md border border-border bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                            >
                              Rotate Secret
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteWebhook(ep)}
                              aria-label={`Delete ${ep.name}`}
                              className="rounded-md p-1.5 text-ink-muted hover:bg-alert-red/10 hover:text-alert-red"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : !loading ? (
                <p className="rounded-lg border border-dashed border-border bg-canvas px-4 py-4 text-center text-xs text-ink-muted">
                  No webhook endpoints configured yet. Add an HTTPS endpoint
                  above to push real-time inspection alerts.
                </p>
              ) : null}

              {/* Live Test Delivery Trace Inspector */}
              {testTrace ? (
                <div
                  className={`rounded-lg border p-3.5 ${
                    testTrace.trace?.status === "delivered"
                      ? "fastcc-hit-stop border-action-green/40 bg-action-green/[0.04]"
                      : "border-border bg-canvas"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink">
                        Live Delivery Trace — {testTrace.endpointName}
                      </span>
                      {testTrace.pending ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-utility-blue">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Signing &amp; dispatching...
                        </span>
                      ) : testTrace.trace ? (
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              testTrace.trace.status === "delivered"
                                ? "bg-action-green/15 text-action-green"
                                : "bg-alert-red/15 text-alert-red"
                            }`}
                          >
                            HTTP {testTrace.trace.responseStatus ?? "ERR"}
                          </span>
                          <span className="text-ink-muted">
                            {testTrace.trace.latencyMs} ms
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => setTestTrace(null)}
                      className="text-[11px] font-semibold text-ink-muted hover:text-ink"
                    >
                      Close
                    </button>
                  </div>

                  {testTrace.error ? (
                    <p className="mt-2 text-xs text-alert-red">
                      {testTrace.error}
                    </p>
                  ) : null}

                  {testTrace.trace ? (
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase text-ink-muted">
                          Signed Headers &amp; Payload
                        </p>
                        <pre className="mt-1 max-h-44 overflow-auto rounded border border-border bg-surface p-2 font-mono text-[10px] text-ink">
                          {JSON.stringify(
                            {
                              headers: testTrace.trace.requestHeaders,
                              payload: testTrace.trace.payload,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </div>
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase text-ink-muted">
                          Target Response
                        </p>
                        <pre className="mt-1 max-h-44 overflow-auto rounded border border-border bg-surface p-2 font-mono text-[10px] text-ink">
                          {testTrace.trace.error
                            ? `Error: ${testTrace.trace.error}\n${testTrace.trace.responseSnippet ?? ""}`
                            : testTrace.trace.responseSnippet || "(Empty 2xx response)"}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* TAB 3: DELIVERY LOG & DLQ */}
          {activeTab === "deliveries" ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "delivered", label: "Delivered" },
                      { id: "retrying", label: "Retrying" },
                      { id: "dead_letter", label: "Dead Letter" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDeliveryFilter(f.id)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        deliveryFilter === f.id
                          ? "border-ink bg-ink text-white"
                          : "border-border bg-canvas text-ink-muted hover:text-ink"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-ink-muted">
                  Backoff: 10s → 60s → 5m → 30m → 2h → DLQ
                </span>
              </div>

              {filteredDeliveries.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-canvas-muted/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="px-3 py-2">Event</th>
                        <th className="px-3 py-2">Endpoint</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Attempts / Latency</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredDeliveries.map((d) => {
                        const isExpanded = expandedDeliveryId === d.id;
                        const canReplay =
                          d.status === "dead_letter" || d.status === "retrying";
                        return (
                          <tr
                            key={d.id}
                            className={
                              replayHitStopId === d.id ? "fastcc-hit-stop" : ""
                            }
                          >
                            <td className="px-3 py-2">
                              <span className="font-mono font-semibold text-ink">
                                {d.event_type}
                              </span>
                              <div className="font-mono text-[10px] text-ink-muted">
                                {formatShortTime(d.created_at)}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-ink">
                              {endpointNameById.get(d.endpoint_id) ??
                                "Webhook Endpoint"}
                              {d.last_error ? (
                                <p className="max-w-xs truncate font-mono text-[10px] text-alert-red">
                                  {d.last_error}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <DeliveryStatusBadge
                                status={d.status}
                                hitStop={replayHitStopId === d.id}
                              />
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                              {d.attempt_count}/{d.max_attempts}
                              {d.response_status ? ` · HTTP ${d.response_status}` : ""}
                              {d.latency_ms !== null ? ` · ${d.latency_ms}ms` : ""}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDeliveryId(
                                      isExpanded ? null : d.id,
                                    )
                                  }
                                  className="rounded border border-border bg-canvas px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                                >
                                  {isExpanded ? "Hide JSON" : "Inspect"}
                                </button>
                                {canReplay ? (
                                  <button
                                    type="button"
                                    disabled={replayingId === d.id}
                                    onClick={() => void handleReplayDelivery(d)}
                                    className="inline-flex items-center gap-1 rounded border border-utility-blue/30 bg-utility-blue/10 px-2 py-1 text-[11px] font-semibold text-utility-blue hover:bg-utility-blue/15 disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Replay
                                  </button>
                                ) : null}
                              </div>
                              {isExpanded ? (
                                <pre className="mt-2 max-h-40 overflow-auto rounded border border-border bg-canvas p-2 text-left font-mono text-[10px] text-ink">
                                  {JSON.stringify(d.payload, null, 2)}
                                </pre>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border bg-canvas px-4 py-4 text-center text-xs text-ink-muted">
                  No webhook deliveries matching this filter yet.
                </p>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
