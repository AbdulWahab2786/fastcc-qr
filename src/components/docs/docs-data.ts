import {
  buildClaudeMcpSnippet,
  buildCurlHealthSnippet,
  buildCursorMcpSnippet,
  buildN8nWebhookVerifySnippet,
  WEBHOOK_BACKOFF_SCHEDULE_LABELS,
  WEBHOOK_EVENT_TYPES,
} from "@/lib/agent-ops/constants";
import { PLAN_SPECS } from "@/lib/billing/constants";

export type DocsSectionId =
  | "overview"
  | "quickstart"
  | "authentication"
  | "mcp-server"
  | "rest-api"
  | "webhooks"
  | "rate-limits"
  | "for-llms";

export interface DocsNavItem {
  id: DocsSectionId;
  label: string;
}

export const DOCS_NAV_ITEMS: readonly DocsNavItem[] = [
  { id: "overview", label: "Overview" },
  { id: "quickstart", label: "Quickstart" },
  { id: "authentication", label: "Authentication" },
  { id: "mcp-server", label: "MCP Server" },
  { id: "rest-api", label: "REST API v1" },
  { id: "webhooks", label: "Signed Webhooks" },
  { id: "rate-limits", label: "Rate Limits & Plans" },
  { id: "for-llms", label: "For LLMs & Agents" },
];

export interface BaseUrlRow {
  label: string;
  value: string;
  note: string;
}

export const BASE_URL_ROWS: readonly BaseUrlRow[] = [
  {
    label: "Base REST API v1 URL",
    value: "https://qrfast.cc/api/v1",
    note: "JSON over HTTPS with Bearer API key",
  },
  {
    label: "MCP Streamable HTTP URL",
    value: "https://qrfast.cc/api/mcp",
    note: "JSON-RPC 2.0 (Protocol 2025-03-26)",
  },
  {
    label: "Authorization Header",
    value: "Authorization: Bearer qrfast_live_YOUR_API_KEY",
    note: "Minted in Dashboard -> Agent Ops Console",
  },
];

export type QuickstartTabId = "claude" | "cursor" | "curl" | "n8n";

export interface QuickstartTabSpec {
  id: QuickstartTabId;
  label: string;
  hint: string;
  code: string;
}

export const QUICKSTART_TABS: readonly QuickstartTabSpec[] = [
  {
    id: "claude",
    label: "Claude Desktop",
    hint: "claude_desktop_config.json",
    code: buildClaudeMcpSnippet("qrfast_live_YOUR_API_KEY"),
  },
  {
    id: "cursor",
    label: "Cursor",
    hint: ".cursor/mcp.json (also works in Windsurf)",
    code: buildCursorMcpSnippet("qrfast_live_YOUR_API_KEY"),
  },
  {
    id: "curl",
    label: "cURL",
    hint: "Verify workspace health & inspect rate-limit headers",
    code: `${buildCurlHealthSnippet("qrfast_live_YOUR_API_KEY")} -i`,
  },
  {
    id: "n8n",
    label: "n8n",
    hint: "n8n Code Node — verify X-FastCC-Signature (HMAC-SHA256)",
    code: buildN8nWebhookVerifySnippet(),
  },
];

export interface AuthErrorCodeRow {
  status: number;
  code: string;
  when: string;
}

export const AUTH_ERROR_CODES: readonly AuthErrorCodeRow[] = [
  {
    status: 401,
    code: "unauthorized",
    when: "Missing, malformed, or unrecognized Bearer qrfast_live_... key.",
  },
  {
    status: 401,
    code: "key_revoked",
    when: "API key was revoked from Dashboard -> Agent Ops Console.",
  },
  {
    status: 403,
    code: "plan_upgrade_required",
    when: "Workspace is on Free plan; active Pro or Business plan required.",
  },
  {
    status: 403,
    code: "insufficient_scope",
    when: "Key lacks required 'read' or 'write' scope (returns required_scope).",
  },
  {
    status: 429,
    code: "rate_limit_exceeded",
    when: "Workspace per-minute quota exceeded (includes Retry-After header).",
  },
];

export interface ToolParamSpec {
  name: string;
  type: string;
  required?: boolean;
  defaultOrConstraint: string;
  description: string;
}

export interface McpToolDoc {
  name: string;
  scope: "read" | "write";
  hints: string;
  description: string;
  params: readonly ToolParamSpec[];
  exampleOutput: string;
}

export const MCP_TOOL_DOCS: readonly McpToolDoc[] = [
  {
    name: "list_assets",
    scope: "read",
    hints: "readOnly • idempotent",
    description:
      "List operational QR assets in the FastCC QR workspace, optionally filtered by folder, equipment status, or search text.",
    params: [
      {
        name: "folder",
        type: "string",
        defaultOrConstraint: "optional",
        description: "Location or site folder name.",
      },
      {
        name: "status",
        type: "string",
        defaultOrConstraint: "ok | maintenance | faulty",
        description: "Filter by current equipment status.",
      },
      {
        name: "search",
        type: "string",
        defaultOrConstraint: "optional",
        description: "Search by asset title or short_code.",
      },
      {
        name: "limit",
        type: "integer",
        defaultOrConstraint: "1..100 (default 25)",
        description: "Maximum asset rows returned.",
      },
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
    hints: "readOnly • idempotent",
    description:
      "Retrieve recent faulty or maintenance inspection logs submitted by frontline workers.",
    params: [
      {
        name: "qr_id",
        type: "string",
        defaultOrConstraint: "optional",
        description: "QR asset UUID or short_code to scope results.",
      },
      {
        name: "include_maintenance",
        type: "boolean",
        defaultOrConstraint: "default true",
        description: "Include 'maintenance' status in addition to 'faulty'.",
      },
      {
        name: "since",
        type: "string",
        defaultOrConstraint: "ISO-8601",
        description: "Optional ISO-8601 timestamp lower bound.",
      },
      {
        name: "limit",
        type: "integer",
        defaultOrConstraint: "1..100 (default 25)",
        description: "Maximum inspection records returned.",
      },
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
    hints: "readOnly • idempotent",
    description:
      "List inspection submissions flagged for duplicate photo proof (matching a prior SHA-256 photo hash in the workspace).",
    params: [
      {
        name: "qr_id",
        type: "string",
        defaultOrConstraint: "optional",
        description: "QR asset UUID or short_code.",
      },
      {
        name: "since",
        type: "string",
        defaultOrConstraint: "ISO-8601",
        description: "Optional ISO-8601 timestamp lower bound.",
      },
      {
        name: "limit",
        type: "integer",
        defaultOrConstraint: "1..100 (default 25)",
        description: "Maximum flagged submissions returned.",
      },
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
    hints: "write • non-destructive",
    description:
      "Create a new operational QR code asset with optional SOP steps and inspection schedule.",
    params: [
      {
        name: "title",
        type: "string",
        required: true,
        defaultOrConstraint: "1..200 chars",
        description: "Equipment or SOP label title.",
      },
      {
        name: "description",
        type: "string",
        defaultOrConstraint: "max 1000 chars",
        description: "Optional summary shown on worker scan page.",
      },
      {
        name: "category",
        type: "string",
        defaultOrConstraint: "max 60 (default 'sop')",
        description: "Asset category tag.",
      },
      {
        name: "folder",
        type: "string",
        defaultOrConstraint: "max 80 chars",
        description: "Site, branch, or floor folder.",
      },
      {
        name: "inspection_schedule",
        type: "string",
        defaultOrConstraint: "none | daily | weekly | monthly",
        description: "Overdue tracking cadence.",
      },
      {
        name: "manager_whatsapp",
        type: "string",
        defaultOrConstraint: "max 32 chars",
        description: "Supervisor WhatsApp alert number.",
      },
      {
        name: "steps",
        type: "array",
        defaultOrConstraint: "max 30 items",
        description: "Array of { title, instruction?, is_critical? }.",
      },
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
    hints: "readOnly • idempotent",
    description:
      "Get workspace-wide compliance health: pass rate, open faults, overdue schedules, duplicate photo alerts, and webhook DLQ count.",
    params: [
      {
        name: "window_days",
        type: "integer",
        defaultOrConstraint: "1..365 (default 30)",
        description: "Rolling lookback window in days.",
      },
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
  paramsLabel: string;
  params: readonly ToolParamSpec[];
  curlExample: string;
  responseStatus: string;
  responseExample: string;
}

export const REST_ENDPOINT_DOCS: readonly RestEndpointDoc[] = [
  {
    id: "get-assets",
    method: "GET",
    path: "/api/v1/assets",
    scope: "read",
    summary:
      "List operational QR assets in your workspace with folder, status, type, search, and offset pagination.",
    paramsLabel: "Query Parameters",
    params: [
      {
        name: "folder",
        type: "string",
        defaultOrConstraint: "optional",
        description: "Case-insensitive site or location folder name.",
      },
      {
        name: "status",
        type: "string",
        defaultOrConstraint: "ok | maintenance | faulty",
        description: "Current equipment health status.",
      },
      {
        name: "type",
        type: "string",
        defaultOrConstraint: "optional",
        description: "Asset type (standard, sop, video_sop).",
      },
      {
        name: "q",
        type: "string",
        defaultOrConstraint: "optional",
        description: "Case-insensitive search across title and short_code.",
      },
      {
        name: "limit",
        type: "integer",
        defaultOrConstraint: "1..100 (default 50)",
        description: "Page size.",
      },
      {
        name: "offset",
        type: "integer",
        defaultOrConstraint: "0..10000 (default 0)",
        description: "Pagination offset.",
      },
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
      "description": "Backup diesel generator — Plant A",
      "category": "sop",
      "type": "sop",
      "folder": "Plant A",
      "current_status": "faulty",
      "scan_count": 42,
      "last_scanned_at": "2026-12-06T04:10:00.000Z",
      "last_scanned_by": "Ramesh Kumar",
      "last_inspected_at": "2026-12-06T04:10:00.000Z",
      "schedule": {
        "schedule": "daily",
        "isOverdue": false,
        "label": "Due in 18h",
        "scheduleLabel": "Daily"
      },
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
    summary:
      "Provision 1 to 50 QR assets with SOP steps, checklists, and inspection schedules. Accepts a single object, an array, or { assets: [...] }.",
    paramsLabel: "JSON Body Fields (per asset)",
    params: [
      {
        name: "title",
        type: "string",
        required: true,
        defaultOrConstraint: "1..200 chars",
        description: "Equipment or checklist title.",
      },
      {
        name: "description",
        type: "string",
        defaultOrConstraint: "max 1000 chars",
        description: "Optional asset notes.",
      },
      {
        name: "category",
        type: "string",
        defaultOrConstraint: "max 60 (default 'sop')",
        description: "Category identifier.",
      },
      {
        name: "folder",
        type: "string",
        defaultOrConstraint: "max 80 chars",
        description: "Site or branch folder name.",
      },
      {
        name: "inspection_schedule",
        type: "string",
        defaultOrConstraint: "none | daily | weekly | monthly",
        description: "Inspection cadence.",
      },
      {
        name: "manager_whatsapp",
        type: "string",
        defaultOrConstraint: "max 32 chars",
        description: "Alert phone number for faulty scans.",
      },
      {
        name: "steps",
        type: "array",
        defaultOrConstraint: "max 30 items",
        description: "{ title (1..200), instruction? (max 1000), is_critical? }",
      },
      {
        name: "checklist",
        type: "array",
        defaultOrConstraint: "max 30 items",
        description: "{ label (max 200), required? }",
      },
    ],
    curlExample: `curl -sS -X POST "https://qrfast.cc/api/v1/assets" \\
  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Cold Room Freezer #02",
    "folder": "Kitchen",
    "inspection_schedule": "daily",
    "steps": [
      {
        "title": "Verify compressor temperature <= -18C",
        "instruction": "Read digital thermostat and log value.",
        "is_critical": true
      }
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
    summary:
      "Query worker inspection logs with filters for asset, equipment/inspection status, duplicate SHA-256 photos, and date range.",
    paramsLabel: "Query Parameters",
    params: [
      {
        name: "qr_id",
        type: "string",
        defaultOrConstraint: "UUID or short_code",
        description: "Scope logs to a specific QR asset (404 if not owned).",
      },
      {
        name: "status",
        type: "string",
        defaultOrConstraint: "ok | maintenance | faulty | pass | fail | issue",
        description: "Filter by equipment status or inspection status.",
      },
      {
        name: "is_duplicate_photo",
        type: "boolean",
        defaultOrConstraint: "true | false",
        description: "Filter submissions flagged for duplicate photo hashes.",
      },
      {
        name: "since",
        type: "string",
        defaultOrConstraint: "ISO-8601",
        description: "Timestamp lower bound.",
      },
      {
        name: "include_signature",
        type: "boolean",
        defaultOrConstraint: "default false",
        description: "Set true to include _signature_data_url in step_results.",
      },
      {
        name: "limit / offset",
        type: "integer",
        defaultOrConstraint: "1..100 (50) / 0..10000 (0)",
        description: "Pagination controls.",
      },
    ],
    curlExample: `curl -sS "https://qrfast.cc/api/v1/inspections?is_duplicate_photo=true&limit=20" \\
  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY"`,
    responseStatus: "200 OK",
    responseExample: `{
  "inspections": [
    {
      "id": "c39b2e11-445f-4c3a-b522-8d9e0f1a2b3c",
      "qr_code_id": "8e1c4a2b-7d91-4c88-9b34-1e5f6a7b8c9d",
      "short_code": "K7mP9xQ2",
      "asset_title": "DG Set 125 kVA",
      "folder": "Plant A",
      "inspector_name": "Suresh Verma",
      "status": "pass",
      "equipment_status": "ok",
      "photo_url": "https://qrfast.cc/storage/v1/object/public/inspection-photos/dup.jpg",
      "photo_hash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "is_duplicate_photo": true,
      "has_signature": true,
      "created_at": "2026-12-06T04:18:00.000Z"
    }
  ],
  "pagination": { "limit": 20, "offset": 0, "total": 1, "has_more": false }
}`,
  },
  {
    id: "get-health",
    method: "GET",
    path: "/api/v1/health",
    scope: "read",
    summary:
      "Compute workspace compliance health: pass rate, open faults, overdue schedules, duplicate photo alerts, and dead-letter queue count.",
    paramsLabel: "Query Parameters",
    params: [
      {
        name: "window_days",
        type: "integer",
        defaultOrConstraint: "1..365 (default 30)",
        description: "Rolling compliance lookback window in days.",
      },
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
];

export const WEBHOOK_EVENTS = WEBHOOK_EVENT_TYPES;
export const WEBHOOK_BACKOFF_STEPS = [...WEBHOOK_BACKOFF_SCHEDULE_LABELS, "dead_letter"] as const;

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
    throw new Error("Webhook timestamp outside 300s replay window");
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
        raise ValueError("Webhook timestamp outside 300s replay window")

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

export const AGENT_DISCOVERY_PROMPT = `Read https://qrfast.cc/llms-full.txt (and https://qrfast.cc/openapi.json if using REST/OpenAPI).
Use Bearer auth with my qrfast_live_... key against https://qrfast.cc/api/mcp or https://qrfast.cc/api/v1.`;
