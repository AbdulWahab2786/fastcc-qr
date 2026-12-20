import type { AuthenticatedAgentContext } from "@/lib/agent-ops/auth";
import {
  createWorkspaceAssets,
  getWorkspaceHealthSummary,
  listWorkspaceAssets,
  queryWorkspaceInspections,
  validateCreateAssetInputs,
  WorkspaceServiceError,
} from "@/lib/agent-ops/workspace-service";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
  };
  inputSchema: Record<string, unknown>;
}

export const MCP_PROTOCOL_VERSION = "2025-03-26";

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "list_assets",
    description:
      "List operational QR assets in the FastCC QR workspace, optionally filtered by folder, equipment status, or search text.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "Location or site folder name." },
        status: {
          type: "string",
          enum: ["ok", "maintenance", "faulty"],
          description: "Filter by current equipment status.",
        },
        search: { type: "string", description: "Search by asset title or short_code." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_failed_inspections",
    description:
      "Retrieve recent faulty or maintenance inspection logs submitted by frontline workers.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        qr_id: {
          type: "string",
          description: "Optional QR asset UUID or short_code to scope results.",
        },
        include_maintenance: {
          type: "boolean",
          default: true,
          description: "Include 'maintenance' status in addition to 'faulty'.",
        },
        since: {
          type: "string",
          description: "Optional ISO-8601 timestamp lower bound.",
        },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_duplicate_photo_alerts",
    description:
      "List inspection submissions flagged for duplicate photo proof (matching a prior SHA-256 photo hash).",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        qr_id: {
          type: "string",
          description: "Optional QR asset UUID or short_code.",
        },
        since: {
          type: "string",
          description: "Optional ISO-8601 timestamp lower bound.",
        },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "create_qr_asset",
    description:
      "Create a new operational QR code asset with optional SOP steps and inspection schedule. Requires 'write' scope.",
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["title"],
      properties: {
        title: { type: "string", minLength: 1, maxLength: 200 },
        description: { type: "string", maxLength: 1000 },
        category: { type: "string", maxLength: 60 },
        folder: { type: "string", maxLength: 80 },
        inspection_schedule: {
          type: "string",
          enum: ["none", "daily", "weekly", "monthly", "custom"],
        },
        custom_interval_hours: {
          type: "integer",
          minimum: 1,
          maximum: 720,
          description: "Custom inspection interval in hours (1..720) when inspection_schedule is 'custom'.",
        },
        manager_whatsapp: { type: "string", maxLength: 32 },
        steps: {
          type: "array",
          maxItems: 30,
          items: {
            type: "object",
            required: ["title"],
            properties: {
              title: { type: "string", minLength: 1, maxLength: 200 },
              instruction: { type: "string", maxLength: 1000 },
              is_critical: { type: "boolean" },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_audit_summary",
    description:
      "Get workspace-wide compliance health: pass rate, open faults, overdue schedules, duplicate photo alerts, and webhook DLQ count.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
    inputSchema: {
      type: "object",
      properties: {
        window_days: { type: "integer", minimum: 1, maximum: 365, default: 30 },
      },
      additionalProperties: false,
    },
  },
];

export interface McpServiceHandlers {
  listAssets: typeof listWorkspaceAssets;
  createAssets: typeof createWorkspaceAssets;
  queryInspections: typeof queryWorkspaceInspections;
  getHealthSummary: typeof getWorkspaceHealthSummary;
}

const DEFAULT_HANDLERS: McpServiceHandlers = {
  listAssets: listWorkspaceAssets,
  createAssets: createWorkspaceAssets,
  queryInspections: queryWorkspaceInspections,
  getHealthSummary: getWorkspaceHealthSummary,
};

function isJsonRpcRequest(raw: unknown): raw is JsonRpcRequest {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return false;
  }
  const obj = raw as Record<string, unknown>;
  return obj.jsonrpc === "2.0" && typeof obj.method === "string";
}

function toolResultText(data: unknown) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function toolErrorText(message: string) {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

async function executeMcpToolCall(
  toolName: string,
  args: Record<string, unknown>,
  context: AuthenticatedAgentContext,
  handlers: McpServiceHandlers,
) {
  const requiresWrite = toolName === "create_qr_asset";
  if (requiresWrite && !context.scopes.includes("write")) {
    throw new WorkspaceServiceError(
      "API key lacks required 'write' scope to execute create_qr_asset.",
      403,
      "insufficient_scope",
    );
  }
  if (!requiresWrite && !context.scopes.includes("read")) {
    throw new WorkspaceServiceError(
      "API key lacks required 'read' scope.",
      403,
      "insufficient_scope",
    );
  }

  switch (toolName) {
    case "list_assets": {
      const data = await handlers.listAssets(context.ownerId, {
        folder: typeof args.folder === "string" ? args.folder : null,
        status: typeof args.status === "string" ? args.status : null,
        search: typeof args.search === "string" ? args.search : null,
        limit: typeof args.limit === "number" ? args.limit : 25,
      });
      return toolResultText(data);
    }

    case "get_failed_inspections": {
      const includeMaint = args.include_maintenance !== false;
      const qrId = typeof args.qr_id === "string" ? args.qr_id : null;
      const since = typeof args.since === "string" ? args.since : null;
      const limit = typeof args.limit === "number" ? args.limit : 25;

      if (!includeMaint) {
        const data = await handlers.queryInspections(context.ownerId, {
          qrId,
          status: "faulty",
          since,
          limit,
        });
        return toolResultText(data);
      }

      const [faultyRes, maintRes] = await Promise.all([
        handlers.queryInspections(context.ownerId, {
          qrId,
          status: "faulty",
          since,
          limit,
        }),
        handlers.queryInspections(context.ownerId, {
          qrId,
          status: "maintenance",
          since,
          limit,
        }),
      ]);

      const merged = [...faultyRes.inspections, ...maintRes.inspections]
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, limit);

      return toolResultText({
        inspections: merged,
        count: merged.length,
      });
    }

    case "get_duplicate_photo_alerts": {
      const data = await handlers.queryInspections(context.ownerId, {
        qrId: typeof args.qr_id === "string" ? args.qr_id : null,
        isDuplicatePhoto: true,
        since: typeof args.since === "string" ? args.since : null,
        limit: typeof args.limit === "number" ? args.limit : 25,
      });
      return toolResultText(data);
    }

    case "create_qr_asset": {
      const validated = validateCreateAssetInputs(args);
      const created = await handlers.createAssets(
        context.ownerId,
        context.plan,
        validated,
      );
      return toolResultText({ created: created[0], count: created.length });
    }

    case "get_audit_summary": {
      const windowDays =
        typeof args.window_days === "number" ? args.window_days : 30;
      const summary = await handlers.getHealthSummary(
        context.ownerId,
        windowDays,
      );
      return toolResultText(summary);
    }

    default:
      return null;
  }
}

export async function handleMcpJsonRpcMessage(
  rawMessage: unknown,
  context: AuthenticatedAgentContext,
  handlers: McpServiceHandlers = DEFAULT_HANDLERS,
): Promise<JsonRpcResponse | null> {
  if (!isJsonRpcRequest(rawMessage)) {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 Request." },
    };
  }

  const id = rawMessage.id ?? null;
  const isNotification =
    rawMessage.id === undefined || rawMessage.method.startsWith("notifications/");

  if (isNotification) {
    return null;
  }

  const params =
    typeof rawMessage.params === "object" && rawMessage.params !== null
      ? rawMessage.params
      : {};

  switch (rawMessage.method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "fastcc-qr",
            version: "1.0.0",
          },
        },
      };

    case "ping":
      return { jsonrpc: "2.0", id, result: {} };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: MCP_TOOLS },
      };

    case "tools/call": {
      const toolName =
        typeof params.name === "string" ? params.name.trim() : "";
      const toolArgs =
        typeof params.arguments === "object" &&
        params.arguments !== null &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Missing tool name in tools/call." },
        };
      }

      try {
        const result = await executeMcpToolCall(
          toolName,
          toolArgs,
          context,
          handlers,
        );
        if (!result) {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
          };
        }
        return { jsonrpc: "2.0", id, result };
      } catch (err) {
        if (err instanceof WorkspaceServiceError) {
          if (err.statusCode === 403) {
            return {
              jsonrpc: "2.0",
              id,
              error: {
                code: -32003,
                message: err.message,
                data: { code: err.code },
              },
            };
          }
          return {
            jsonrpc: "2.0",
            id,
            result: toolErrorText(err.message),
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32603,
            message:
              err instanceof Error ? err.message : "Internal MCP tool error.",
          },
        };
      }
    }

    default:
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: `Method not found: ${rawMessage.method}`,
        },
      };
  }
}
