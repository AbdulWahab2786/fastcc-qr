import {
  buildClaudeMcpSnippet,
  buildCurlHealthSnippet,
  buildCursorMcpSnippet,
  buildN8nWebhookVerifySnippet,
  WEBHOOK_BACKOFF_SCHEDULE_LABELS,
} from "@/lib/agent-ops/constants";
import { PLAN_SPECS } from "@/lib/billing/constants";

export type DocsSectionId =
  | "overview"
  | "ai-agent"
  | "quickstart"
  | "authentication"
  | "mcp-server"
  | "rest-api"
  | "webhooks"
  | "rate-limits"
  | "for-llms";

export interface SidebarNavItem {
  id: DocsSectionId;
  label: string;
  count?: number;
}

export const SIDEBAR_GUIDES: readonly SidebarNavItem[] = [
  { id: "overview", label: "Getting started" },
  { id: "ai-agent", label: "AI QR Agent" },
  { id: "quickstart", label: "Quickstart" },
  { id: "authentication", label: "Authentication" },
];

export const SIDEBAR_REFERENCE: readonly SidebarNavItem[] = [
  { id: "mcp-server", label: "MCP tools", count: 5 },
  { id: "rest-api", label: "REST API", count: 4 },
  { id: "webhooks", label: "Webhooks", count: 3 },
  { id: "rate-limits", label: "Plans & limits", count: 3 },
];

export const ALL_SECTION_IDS: readonly DocsSectionId[] = [
  "overview",
  "ai-agent",
  "quickstart",
  "authentication",
  "mcp-server",
  "rest-api",
  "webhooks",
  "rate-limits",
  "for-llms",
];

export type QuickstartTabId = "claude" | "cursor" | "n8n" | "curl";

export interface QuickstartTabSpec {
  id: QuickstartTabId;
  label: string;
  titleBar: string;
  code: string;
}

export const QUICKSTART_TABS: readonly QuickstartTabSpec[] = [
  {
    id: "claude",
    label: "Claude",
    titleBar: "claude_desktop_config.json",
    code: buildClaudeMcpSnippet("qrfast_live_YOUR_API_KEY"),
  },
  {
    id: "cursor",
    label: "Cursor / Windsurf",
    titleBar: ".cursor/mcp.json",
    code: buildCursorMcpSnippet("qrfast_live_YOUR_API_KEY"),
  },
  {
    id: "n8n",
    label: "n8n",
    titleBar: "n8n Code Node (verify alert signature)",
    code: buildN8nWebhookVerifySnippet(),
  },
  {
    id: "curl",
    label: "cURL",
    titleBar: "Terminal",
    code: buildCurlHealthSnippet("qrfast_live_YOUR_API_KEY"),
  },
];

export interface CapabilityCard {
  targetId: DocsSectionId;
  title: string;
  count: number;
  summary: string;
}

export const CAPABILITY_CARDS: readonly CapabilityCard[] = [
  {
    targetId: "ai-agent",
    title: "AI QR Agent",
    count: 3,
    summary:
      "Clarify requirements in chat, draft 10–200+ SOPs, and approve QR 1, QR 2… before publishing.",
  },
  {
    targetId: "mcp-server",
    title: "MCP tools",
    count: 5,
    summary:
      "Let Claude, Cursor, or ChatGPT check faulty machines, spot reused photos, and create QR labels.",
  },
  {
    targetId: "rest-api",
    title: "REST API",
    count: 4,
    summary:
      "List assets, pull worker inspection logs, check pass rates, and create new QR checklists from code.",
  },
  {
    targetId: "webhooks",
    title: "Webhooks",
    count: 3,
    summary:
      "Send an instant signed ping to Slack, n8n, or your backend whenever an inspection fails.",
  },
  {
    targetId: "rate-limits",
    title: "Plans & limits",
    count: 3,
    summary:
      "Compare Free, Pro (₹999/mo), and Business (₹2,999/mo) request speeds, keys, and webhook limits.",
  },
];

export interface AuthErrorCodeRow {
  status: number;
  code: string;
  meaning: string;
}

export const AUTH_ERROR_CODES: readonly AuthErrorCodeRow[] = [
  {
    status: 401,
    code: "unauthorized",
    meaning: "Your API key is missing, misspelled, or not recognized.",
  },
  {
    status: 401,
    code: "key_revoked",
    meaning: "This API key was turned off in your Dashboard.",
  },
  {
    status: 403,
    code: "plan_upgrade_required",
    meaning: "API and MCP access requires a Pro or Business plan.",
  },
  {
    status: 403,
    code: "insufficient_scope",
    meaning: "This key only has 'read' access. Create a 'read, write' key to add QR codes.",
  },
  {
    status: 429,
    code: "rate_limit_exceeded",
    meaning: "Too many requests in one minute. Wait for the Retry-After seconds.",
  },
];

export interface ParamSpec {
  name: string;
  type: string;
  required?: boolean;
  note: string;
}

export interface McpToolDoc {
  name: string;
  scope: "read" | "write";
  summary: string;
  params: readonly ParamSpec[];
  exampleOutput: string;
}

export const MCP_TOOL_DOCS: readonly McpToolDoc[] = [
  {
    name: "list_assets",
    scope: "read",
    summary: "Find QR assets by folder, equipment status, or name.",
    params: [
      { name: "folder", type: "string", note: "Site or folder name (optional)" },
      { name: "status", type: "ok | maintenance | faulty", note: "Filter by current status" },
      { name: "search", type: "string", note: "Match title or short code" },
      { name: "limit", type: "integer", note: "1–100 (default 25)" },
    ],
    exampleOutput: `{
  "assets": [
    {
      "id": "8e1c4a2b-7d91-4c88-9b34-1e5f6a7b8c9d",
      "short_code": "K7mP9xQ2",
      "title": "DG Set 125 kVA",
      "folder": "Plant A",
      "current_status": "ok",
      "schedule": { "schedule": "daily", "isOverdue": false, "label": "Due in 18h" },
      "scan_url": "https://qrfast.cc/q/K7mP9xQ2"
    }
  ],
  "pagination": { "limit": 25, "offset": 0, "total": 1, "has_more": false }
}`,
  },
  {
    name: "get_failed_inspections",
    scope: "read",
    summary: "Pull recent inspections marked Faulty or Needs Maintenance by workers.",
    params: [
      { name: "qr_id", type: "string", note: "Optional asset UUID or short code" },
      { name: "include_maintenance", type: "boolean", note: "Default true (includes maintenance)" },
      { name: "since", type: "ISO-8601", note: "Only logs after this date/time" },
      { name: "limit", type: "integer", note: "1–100 (default 25)" },
    ],
    exampleOutput: `{
  "inspections": [
    {
      "id": "b29a1f10-334e-4b2f-a411-9c8d7e6f5a4b",
      "short_code": "K7mP9xQ2",
      "asset_title": "DG Set 125 kVA",
      "inspector_name": "Ramesh Kumar",
      "status": "fail",
      "equipment_status": "faulty",
      "notes": "Coolant leak observed below radiator",
      "is_duplicate_photo": false,
      "created_at": "2026-12-06T04:15:00.000Z"
    }
  ],
  "count": 1
}`,
  },
  {
    name: "get_duplicate_photo_alerts",
    scope: "read",
    summary: "Spot worker submissions that reused a previously uploaded photo.",
    params: [
      { name: "qr_id", type: "string", note: "Optional asset UUID or short code" },
      { name: "since", type: "ISO-8601", note: "Only alerts after this date/time" },
      { name: "limit", type: "integer", note: "1–100 (default 25)" },
    ],
    exampleOutput: `{
  "inspections": [
    {
      "id": "c39b2e11-445f-4c3a-b522-8d9e0f1a2b3c",
      "short_code": "K7mP9xQ2",
      "inspector_name": "Suresh Verma",
      "photo_hash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "is_duplicate_photo": true,
      "created_at": "2026-12-06T04:18:00.000Z"
    }
  ],
  "pagination": { "limit": 25, "offset": 0, "total": 1, "has_more": false }
}`,
  },
  {
    name: "create_qr_asset",
    scope: "write",
    summary: "Create a new QR label with optional checklist steps and a daily/weekly/monthly schedule.",
    params: [
      { name: "title", type: "string", required: true, note: "Label name (1–200 chars)" },
      { name: "description", type: "string", note: "Optional helper summary" },
      { name: "category", type: "string", note: "Default 'sop' (max 60 chars)" },
      { name: "folder", type: "string", note: "Site or floor folder" },
      { name: "inspection_schedule", type: "none | daily | weekly | monthly", note: "Overdue tracking cadence" },
      { name: "manager_whatsapp", type: "string", note: "WhatsApp alert number" },
      { name: "steps", type: "array", note: "Up to 30 { title, instruction?, is_critical? }" },
    ],
    exampleOutput: `{
  "created": {
    "id": "a1b2c3d4-e5f6-4789-9012-3456789abcdef",
    "short_code": "R4tY8nM2",
    "title": "Cold Room Freezer #02",
    "folder": "Kitchen",
    "scan_url": "https://qrfast.cc/q/R4tY8nM2",
    "studio_url": "https://qrfast.cc/studio/R4tY8nM2"
  },
  "count": 1
}`,
  },
  {
    name: "get_audit_summary",
    scope: "read",
    summary: "Get your overall pass rate, open faults, overdue checks, duplicate photos, and webhook queue health.",
    params: [
      { name: "window_days", type: "integer", note: "1–365 days (default 30)" },
    ],
    exampleOutput: `{
  "window_days": 30,
  "total_assets": 42,
  "assets_by_status": { "ok": 38, "maintenance": 2, "faulty": 2 },
  "overdue_assets": 3,
  "open_faults": 2,
  "total_inspections": 310,
  "pass_rate_percent": 96.8,
  "faulty_inspections": 6,
  "maintenance_inspections": 4,
  "flagged_duplicates": 1,
  "active_webhooks": 2,
  "dlq_count": 0,
  "last_inspection_at": "2026-12-06T04:15:00.000Z"
}`,
  },
];

export interface RestEndpointDoc {
  id: string;
  method: "GET" | "POST";
  path: string;
  scope: "read" | "write";
  summary: string;
  params: readonly ParamSpec[];
  curlExample: string;
  responseStatus: string;
  responseExample: string;
}

export const REST_ENDPOINT_DOCS: readonly RestEndpointDoc[] = [
  {
    id: "get-health",
    method: "GET",
    path: "/api/v1/health",
    scope: "read",
    summary: "Check workspace pass rate, open faults, overdue schedules, and duplicate photo counts.",
    params: [
      { name: "window_days", type: "integer", note: "Lookback window in days (1–365, default 30)" },
    ],
    curlExample: buildCurlHealthSnippet("qrfast_live_YOUR_API_KEY"),
    responseStatus: "200 OK",
    responseExample: `{
  "workspace_id": "2c8d1f44-90ab-4e21-8112-4c9a12b34e56",
  "plan": "pro",
  "summary": {
    "window_days": 30,
    "total_assets": 42,
    "assets_by_status": { "ok": 38, "maintenance": 2, "faulty": 2 },
    "overdue_assets": 3,
    "open_faults": 2,
    "total_inspections": 310,
    "pass_rate_percent": 96.8,
    "faulty_inspections": 6,
    "maintenance_inspections": 4,
    "flagged_duplicates": 1,
    "active_webhooks": 2,
    "dlq_count": 0,
    "last_inspection_at": "2026-12-06T04:15:00.000Z"
  }
}`,
  },
  {
    id: "get-assets",
    method: "GET",
    path: "/api/v1/assets",
    scope: "read",
    summary: "List your QR codes with filters for site folder, equipment status, type, and search text.",
    params: [
      { name: "folder", type: "string", note: "Filter by folder name" },
      { name: "status", type: "ok | maintenance | faulty", note: "Filter by current status" },
      { name: "type", type: "string", note: "Filter by type (standard, sop, video_sop)" },
      { name: "q", type: "string", note: "Search by title or short_code" },
      { name: "limit", type: "integer", note: "1–100 (default 50)" },
      { name: "offset", type: "integer", note: "0–10000 (default 0)" },
    ],
    curlExample: `curl -sS "https://qrfast.cc/api/v1/assets?status=faulty&limit=25" \\
  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY"`,
    responseStatus: "200 OK",
    responseExample: `{
  "assets": [
    {
      "id": "8e1c4a2b-7d91-4c88-9b34-1e5f6a7b8c9d",
      "short_code": "K7mP9xQ2",
      "title": "DG Set 125 kVA",
      "folder": "Plant A",
      "current_status": "faulty",
      "scan_count": 42,
      "schedule": { "schedule": "daily", "isOverdue": false, "label": "Due in 18h" },
      "scan_url": "https://qrfast.cc/q/K7mP9xQ2",
      "studio_url": "https://qrfast.cc/studio/K7mP9xQ2"
    }
  ],
  "pagination": { "limit": 25, "offset": 0, "total": 1, "has_more": false }
}`,
  },
  {
    id: "post-assets",
    method: "POST",
    path: "/api/v1/assets",
    scope: "write",
    summary: "Create 1 to 50 QR codes in one call (pass a single object, an array, or { assets: [...] }).",
    params: [
      { name: "title", type: "string", required: true, note: "Label name (1–200 chars)" },
      { name: "description", type: "string", note: "Optional summary (max 1000)" },
      { name: "category", type: "string", note: "Default 'sop' (max 60)" },
      { name: "folder", type: "string", note: "Site or branch folder (max 80)" },
      { name: "inspection_schedule", type: "none | daily | weekly | monthly", note: "Schedule cadence" },
      { name: "manager_whatsapp", type: "string", note: "WhatsApp alert number (max 32)" },
      { name: "steps", type: "array", note: "Up to 30 { title, instruction?, is_critical? }" },
      { name: "checklist", type: "array", note: "Up to 30 { label, required? }" },
    ],
    curlExample: `curl -sS -X POST "https://qrfast.cc/api/v1/assets" \\
  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Cold Room Freezer #02",
    "folder": "Kitchen",
    "inspection_schedule": "daily",
    "steps": [
      { "title": "Verify temperature <= -18C", "is_critical": true }
    ]
  }'`,
    responseStatus: "201 Created",
    responseExample: `{
  "created": [
    {
      "id": "a1b2c3d4-e5f6-4789-9012-3456789abcdef",
      "short_code": "R4tY8nM2",
      "title": "Cold Room Freezer #02",
      "folder": "Kitchen",
      "type": "sop",
      "current_status": "ok",
      "scan_url": "https://qrfast.cc/q/R4tY8nM2",
      "studio_url": "https://qrfast.cc/studio/R4tY8nM2"
    }
  ],
  "count": 1
}`,
  },
  {
    id: "get-inspections",
    method: "GET",
    path: "/api/v1/inspections",
    scope: "read",
    summary: "Fetch worker inspection logs, photo proof URLs, signatures, and duplicate-photo flags.",
    params: [
      { name: "qr_id", type: "string", note: "Filter by asset UUID or short_code" },
      { name: "status", type: "string", note: "ok, maintenance, faulty, pass, fail, or issue" },
      { name: "is_duplicate_photo", type: "boolean", note: "true or false" },
      { name: "since", type: "ISO-8601", note: "Only logs after this date/time" },
      { name: "include_signature", type: "boolean", note: "Set true to include raw signature image data" },
      { name: "limit / offset", type: "integer", note: "1–100 (default 50) / 0–10000 (default 0)" },
    ],
    curlExample: `curl -sS "https://qrfast.cc/api/v1/inspections?is_duplicate_photo=true&limit=20" \\
  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY"`,
    responseStatus: "200 OK",
    responseExample: `{
  "inspections": [
    {
      "id": "c39b2e11-445f-4c3a-b522-8d9e0f1a2b3c",
      "short_code": "K7mP9xQ2",
      "asset_title": "DG Set 125 kVA",
      "inspector_name": "Suresh Verma",
      "status": "pass",
      "equipment_status": "ok",
      "photo_url": "https://qrfast.cc/storage/v1/object/public/inspection-photos/dup.jpg",
      "is_duplicate_photo": true,
      "has_signature": true,
      "created_at": "2026-12-06T04:18:00.000Z"
    }
  ],
  "pagination": { "limit": 20, "offset": 0, "total": 1, "has_more": false }
}`,
  },
];

export const WEBHOOK_EVENT_DESCRIPTIONS = [
  {
    id: "inspection.logged" as const,
    summary: "Sent every time a worker submits an inspection (OK, Maintenance, or Faulty).",
  },
  {
    id: "inspection.failed" as const,
    summary: "Sent when an inspection reports Faulty, Maintenance, Fail, or Issue.",
  },
  {
    id: "duplicate_photo.flagged" as const,
    summary: "Sent when a worker submits a photo that matches an earlier photo in your workspace.",
  },
];

export const WEBHOOK_BACKOFF_STEPS = [
  ...WEBHOOK_BACKOFF_SCHEDULE_LABELS,
  "dead_letter",
] as const;

export const WEBHOOK_VERIFY_NODE_SNIPPET = `import crypto from "node:crypto";

export function verifyFastccSignature(secret, sigHeader, rawBody) {
  const parts = Object.fromEntries(
    (sigHeader || "").split(",").map((part) => part.split("=")),
  );
  const timestamp = Number(parts.t);
  const receivedSig = (parts.v1 || "").toLowerCase();

  if (
    !Number.isFinite(timestamp) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300
  ) {
    throw new Error("Webhook timestamp outside 300s window");
  }

  const expectedSig = crypto
    .createHmac("sha256", secret) // whsec_...
    .update(\`\${timestamp}.\${rawBody}\`, "utf8")
    .digest("hex");

  if (
    expectedSig.length !== receivedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSig), Buffer.from(receivedSig))
  ) {
    throw new Error("Invalid X-FastCC-Signature");
  }
}`;

export const WEBHOOK_VERIFY_PYTHON_SNIPPET = `import hashlib
import hmac
import time


def verify_fastcc_signature(secret: str, sig_header: str, raw_body: bytes) -> None:
    parts = dict(item.split("=", 1) for item in sig_header.split(",") if "=" in item)
    timestamp = int(parts.get("t", "0"))
    received_sig = parts.get("v1", "").lower()

    if abs(int(time.time()) - timestamp) > 300:
        raise ValueError("Webhook timestamp outside 300s window")

    signed_payload = f"{timestamp}.".encode("utf-8") + raw_body
    expected_sig = hmac.new(
        secret.encode("utf-8"),  # whsec_...
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, received_sig):
        raise ValueError("Invalid X-FastCC-Signature")`;

export const PLAN_RATE_LIMIT_ROWS = [
  PLAN_SPECS.free,
  PLAN_SPECS.pro,
  PLAN_SPECS.business,
] as const;

export const AGENT_DISCOVERY_FILES = [
  {
    path: "/llms.txt",
    url: "https://qrfast.cc/llms.txt",
    description: "Short index of base URLs, MCP tools, REST routes, and webhook rules.",
  },
  {
    path: "/llms-full.txt",
    url: "https://qrfast.cc/llms-full.txt",
    description: "Complete Markdown manual with request and response examples.",
  },
  {
    path: "/openapi.json",
    url: "https://qrfast.cc/openapi.json",
    description: "OpenAPI 3.1.0 schema for ChatGPT Actions, LangChain, and code generators.",
  },
] as const;
