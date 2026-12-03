import type { ApiKeyScope, WebhookEventType } from "@/types/database";

export const WEBHOOK_EVENT_TYPES: readonly {
  id: Exclude<WebhookEventType, "webhook.test">;
  label: string;
  description: string;
}[] = [
  {
    id: "inspection.logged",
    label: "inspection.logged",
    description: "Every completed frontline worker inspection (OK, Maintenance, or Faulty).",
  },
  {
    id: "inspection.failed",
    label: "inspection.failed",
    description: "Triggered when an asset is flagged Faulty or Needs Maintenance.",
  },
  {
    id: "duplicate_photo.flagged",
    label: "duplicate_photo.flagged",
    description: "Triggered when a worker re-submits a photo matching a prior SHA-256 hash.",
  },
];

export const API_KEY_SCOPE_PRESETS: readonly {
  id: "read_only" | "read_write";
  label: string;
  scopes: ApiKeyScope[];
  description: string;
}[] = [
  {
    id: "read_write",
    label: "Read & Write (read, write)",
    scopes: ["read", "write"],
    description: "Full MCP & REST access including creating QR assets.",
  },
  {
    id: "read_only",
    label: "Read Only (read)",
    scopes: ["read"],
    description: "Safe audit-only access for reporting bots and dashboards.",
  },
];

export const WEBHOOK_BACKOFF_SCHEDULE_LABELS = ["10s", "60s", "5m", "30m", "2h"] as const;

export function buildClaudeMcpSnippet(apiKeyPlaceholder: string, baseUrl = "https://qrfast.cc"): string {
  const token = apiKeyPlaceholder.trim() || "qrfast_live_YOUR_API_KEY";
  return JSON.stringify(
    {
      mcpServers: {
        "fastcc-qr": {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            `${baseUrl}/api/mcp`,
            "--header",
            `Authorization: Bearer ${token}`,
          ],
        },
      },
    },
    null,
    2,
  );
}

export function buildCursorMcpSnippet(apiKeyPlaceholder: string, baseUrl = "https://qrfast.cc"): string {
  const token = apiKeyPlaceholder.trim() || "qrfast_live_YOUR_API_KEY";
  return JSON.stringify(
    {
      mcpServers: {
        "fastcc-qr": {
          url: `${baseUrl}/api/mcp`,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2,
  );
}

export function buildN8nWebhookVerifySnippet(): string {
  return `// Node.js / n8n Code Node: Verify FastCC QR HMAC Webhook Signature
const crypto = require("node:crypto");

const secret = process.env.FASTCC_WEBHOOK_SECRET; // whsec_...
const sigHeader = headers["x-fastcc-signature"] || "";
const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.split("=")));
const timestamp = Number(parts.t);
const receivedSig = parts.v1 || "";

if (!Number.isFinite(timestamp) || Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) {
  throw new Error("Webhook timestamp outside 5-minute replay window");
}

const expectedSig = crypto
  .createHmac("sha256", secret)
  .update(\`\${timestamp}.\${rawBody}\`)
  .digest("hex");

if (
  expectedSig.length !== receivedSig.length ||
  !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(receivedSig))
) {
  throw new Error("Invalid FastCC QR webhook signature");
}`;
}

export function buildCurlHealthSnippet(apiKeyPlaceholder: string, baseUrl = "https://qrfast.cc"): string {
  const token = apiKeyPlaceholder.trim() || "qrfast_live_YOUR_API_KEY";
  return `curl -sS "${baseUrl}/api/v1/health" \\
  -H "Authorization: Bearer ${token}"`;
}
