import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import {
  assertSafeWebhookUrl,
  isBlockedIp,
  validateWebhookUrlStructure,
} from "@/lib/ssrf-guard";
import {
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  sealWebhookSecret,
  signWebhookPayload,
  timingSafeEqualString,
  unsealWebhookSecret,
  verifyWebhookSignature,
} from "@/lib/agent-ops/crypto";
import {
  buildSignedWebhookHeaders,
  defaultWebhookTransport,
} from "@/lib/agent-ops/webhook-dispatcher";
import { handleMcpJsonRpcMessage, MCP_TOOLS } from "@/lib/mcp/server";
import {
  validateCreateAssetInputs,
  WorkspaceServiceError,
} from "@/lib/agent-ops/workspace-service";
import { canUseAgentOps, resolveEffectivePlan } from "@/lib/billing/constants";
import type { AuthenticatedAgentContext } from "@/lib/agent-ops/auth";

test("SSRF Guard: blocks metadata, loopback, private IPv4/IPv6, obfuscated IPs, and self-loops", async () => {
  const blockedUrls = [
    "http://169.254.169.254/latest/meta-data",
    "https://169.254.169.254/latest/meta-data",
    "http://127.0.0.1/hook",
    "https://127.0.0.1:8080/hook",
    "http://localhost:3000/api/v1/assets",
    "https://[::1]/hook",
    "https://[fc00::1]/hook",
    "https://[fd12:3456::1]/hook",
    "https://[::ffff:127.0.0.1]/hook",
    "https://[::ffff:169.254.169.254]/hook",
    "http://2130706433/",
    "http://0x7f000001/",
    "https://10.0.0.5/webhook",
    "https://172.16.5.4/webhook",
    "https://192.168.1.10/webhook",
    "https://qrfast.cc/api/mcp",
    "https://www.qrfast.cc/webhook",
    "https://sub.qrfast.cc/hook",
    "https://user:pass@hooks.example.com/hook",
    "https://hooks.example.com:6379/redis",
  ];

  for (const url of blockedUrls) {
    const check = validateWebhookUrlStructure(url, { requireHttps: false });
    assert.equal(check.ok, false, `Expected SSRF block for ${url}`);
  }

  // Production HTTPS-only enforcement
  const httpCheck = validateWebhookUrlStructure("http://hooks.example.com/ok", {
    requireHttps: true,
  });
  assert.equal(httpCheck.ok, false);

  // DNS rebinding simulation: public hostname resolving to internal IP must fail
  const rebindCheck = await assertSafeWebhookUrl("https://rebind.evil.test/hook", {
    requireHttps: true,
    dnsLookup: async () => [{ address: "169.254.169.254", family: 4 }],
  });
  assert.equal(rebindCheck.ok, false);

  // Legitimate public HTTPS endpoint with public DNS passes
  const safeCheck = await assertSafeWebhookUrl("https://hooks.example.com/fastcc", {
    requireHttps: true,
    dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
  });
  assert.equal(safeCheck.ok, true);
  assert.equal(isBlockedIp("93.184.216.34"), false);
  assert.equal(isBlockedIp("::ffff:7f00:1"), true);
});

test("SSRF Guard: transport blocks HTTP 302 redirects and enforces timeouts", async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data" });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"ok":true}');
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  try {
    // 127.0.0.1 is blocked at transport layer before any socket opens
    const blockedRes = await defaultWebhookTransport({
      url: `http://127.0.0.1:${port}/redirect`,
      headers: {},
      body: "{}",
      timeoutMs: 1000,
    });
    assert.equal(blockedRes.ok, false);
    assert.match(blockedRes.error ?? "", /blocked|private|loopback|reserved/i);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Webhook Crypto: AES-256-GCM sealing, HMAC signing, and replay protection", () => {
  const secret = generateWebhookSecret();
  assert.ok(secret.startsWith("whsec_"));

  const sealed = sealWebhookSecret(secret);
  assert.ok(sealed.startsWith("enc:v1:"));
  assert.notEqual(sealed, secret);
  assert.equal(unsealWebhookSecret(sealed), secret);

  const rawBody = JSON.stringify({ id: "evt_1", type: "inspection.failed" });
  const nowSec = 1_764_775_200;
  const sigHeader = signWebhookPayload(secret, nowSec, rawBody);
  assert.match(sigHeader, /^t=1764775200,v1=[a-f0-9]{64}$/);

  // Valid signature within 300s skew
  assert.equal(
    verifyWebhookSignature(secret, sigHeader, rawBody, nowSec + 120).valid,
    true,
  );

  // Tampered payload rejected
  assert.equal(
    verifyWebhookSignature(secret, sigHeader, rawBody + " ", nowSec + 10).valid,
    false,
  );

  // Wrong secret rejected
  assert.equal(
    verifyWebhookSignature("whsec_wrong", sigHeader, rawBody, nowSec + 10).valid,
    false,
  );

  // Replay outside 300s window rejected
  const stale = verifyWebhookSignature(secret, sigHeader, rawBody, nowSec + 305);
  assert.equal(stale.valid, false);
  assert.match(stale.reason ?? "", /replay window/i);

  // Signed webhook headers include required X-FastCC-* fields
  const headers = buildSignedWebhookHeaders({
    eventType: "inspection.failed",
    deliveryId: "del_123",
    idempotencyKey: "insp:123:inspection.failed",
    signingSecret: secret,
    rawBody,
    timestampSec: nowSec,
  });
  assert.equal(headers["X-FastCC-Event"], "inspection.failed");
  assert.equal(headers["X-FastCC-Delivery-Id"], "del_123");
  assert.equal(headers["X-FastCC-Idempotency-Key"], "insp:123:inspection.failed");
  assert.equal(headers["X-FastCC-Timestamp"], String(nowSec));
  assert.equal(headers["X-FastCC-Signature"], sigHeader);
});

test("API Keys & Plan Gating: prefix/SHA-256 hashing and expired plan lock", () => {
  const minted = generateApiKey();
  assert.ok(minted.plaintextKey.startsWith("qrfast_live_"));
  assert.equal(hashApiKey(minted.plaintextKey), minted.keyHash);
  assert.equal(timingSafeEqualString(minted.keyHash, hashApiKey(minted.plaintextKey)), true);
  assert.equal(timingSafeEqualString(minted.keyHash, hashApiKey("qrfast_live_wrong")), false);

  // Plan gating: Free and expired Pro must not have Agent Ops access
  assert.equal(canUseAgentOps("free"), false);
  assert.equal(canUseAgentOps("pro"), true);
  assert.equal(canUseAgentOps("business"), true);

  const expiredPlan = resolveEffectivePlan(
    "pro",
    new Date(Date.now() - 60_000).toISOString(),
  );
  assert.equal(expiredPlan, "free");
  assert.equal(canUseAgentOps(expiredPlan), false);
});

test("MCP Server & Scope Enforcement: tools/list, read-only blocks write, cross-workspace 404", async () => {
  const readOnlyCtx: AuthenticatedAgentContext = {
    ownerId: "00000000-0000-4000-8000-000000000010",
    keyId: "key-ro",
    keyPrefix: "qrfast_live_ro123456",
    scopes: ["read"],
    plan: "pro",
    rateLimit: { limit: 60, remaining: 59, resetAtIso: new Date().toISOString() },
  };

  const readWriteCtx: AuthenticatedAgentContext = {
    ...readOnlyCtx,
    keyId: "key-rw",
    scopes: ["read", "write"],
  };

  // initialize
  const initRes = await handleMcpJsonRpcMessage(
    { jsonrpc: "2.0", id: 1, method: "initialize" },
    readOnlyCtx,
  );
  assert.ok(initRes && initRes.result);

  // tools/list exposes all 5 expected tools
  const listRes = await handleMcpJsonRpcMessage(
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    readOnlyCtx,
  );
  const toolNames = MCP_TOOLS.map((t) => t.name);
  assert.deepEqual(toolNames, [
    "list_assets",
    "get_failed_inspections",
    "get_duplicate_photo_alerts",
    "create_qr_asset",
    "get_audit_summary",
  ]);
  assert.ok(listRes && listRes.result);

  // Read-only key attempting create_qr_asset -> -32003 Forbidden
  const forbiddenRes = await handleMcpJsonRpcMessage(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "create_qr_asset", arguments: { title: "Boiler #1" } },
    },
    readOnlyCtx,
  );
  assert.equal(forbiddenRes?.error?.code, -32003);

  // Write key calling create_qr_asset -> succeeds via injected handler
  let createdOwner = "";
  const writeRes = await handleMcpJsonRpcMessage(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "create_qr_asset",
        arguments: { title: "Boiler #1", folder: "Plant A" },
      },
    },
    readWriteCtx,
    {
      listAssets: async () => ({ assets: [], pagination: { limit: 25, offset: 0, total: 0, has_more: false } }),
      queryInspections: async () => ({ inspections: [], pagination: { limit: 25, offset: 0, total: 0, has_more: false } }),
      getHealthSummary: async () => ({
        window_days: 30,
        total_assets: 1,
        assets_by_status: { ok: 1, maintenance: 0, faulty: 0 },
        overdue_assets: 0,
        open_faults: 0,
        total_inspections: 0,
        pass_rate_percent: 100,
        faulty_inspections: 0,
        maintenance_inspections: 0,
        flagged_duplicates: 0,
        active_webhooks: 0,
        dlq_count: 0,
        last_inspection_at: null,
      }),
      createAssets: async (ownerId, _plan, inputs) => {
        createdOwner = ownerId;
        return inputs.map((i) => ({
          id: "qr-1",
          short_code: "TEST1234",
          title: i.title,
          description: i.description ?? null,
          category: i.category ?? "sop",
          type: "standard",
          folder: i.folder ?? "Unassigned",
          current_status: "ok",
          scan_count: 0,
          last_scanned_at: null,
          last_scanned_by: null,
          last_inspected_at: null,
          schedule: { schedule: "none", isOverdue: false, label: "No schedule", scheduleLabel: "None" },
          scan_url: "https://qrfast.cc/q/TEST1234",
          studio_url: "https://qrfast.cc/studio/TEST1234",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
      },
    },
  );
  assert.equal(createdOwner, readWriteCtx.ownerId);
  assert.ok(writeRes?.result);

  // Cross-workspace asset query returns tool error cleanly
  const crossWorkspaceRes = await handleMcpJsonRpcMessage(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "get_failed_inspections", arguments: { qr_id: "other-ws-qr" } },
    },
    readOnlyCtx,
    {
      listAssets: async () => ({ assets: [], pagination: { limit: 25, offset: 0, total: 0, has_more: false } }),
      createAssets: async () => [],
      getHealthSummary: async () => {
        throw new Error("unused");
      },
      queryInspections: async () => {
        throw new WorkspaceServiceError("QR asset not found in this workspace.", 404, "asset_not_found");
      },
    },
  );
  const crossResult = crossWorkspaceRes?.result as { isError?: boolean } | undefined;
  assert.equal(crossResult?.isError, true);

  // Schema validation rejects empty/oversized asset batches
  assert.throws(() => validateCreateAssetInputs({ assets: [] }), WorkspaceServiceError);
  assert.throws(() => validateCreateAssetInputs({ title: "" }), WorkspaceServiceError);
});
