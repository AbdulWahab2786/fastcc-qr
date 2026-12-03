import { NextResponse } from "next/server";
import {
  authenticateAgentRequest,
  buildRateLimitHeaders,
} from "@/lib/agent-ops/auth";
import {
  handleMcpJsonRpcMessage,
  type JsonRpcResponse,
} from "@/lib/mcp/server";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      error: "Use POST /api/mcp with JSON-RPC 2.0 for Streamable HTTP MCP.",
    },
    {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        Allow: "POST, DELETE, OPTIONS",
      },
    },
  );
}

export async function DELETE() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) {
    return auth.response;
  }

  const rateHeaders = {
    ...CORS_HEADERS,
    ...buildRateLimitHeaders(auth.context.rateLimit),
  };

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON payload." },
      },
      { status: 400, headers: rateHeaders },
    );
  }

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 25) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32600,
            message: "JSON-RPC batch must contain 1 to 25 requests.",
          },
        },
        { status: 400, headers: rateHeaders },
      );
    }

    const responses: JsonRpcResponse[] = [];
    for (const item of body) {
      const res = await handleMcpJsonRpcMessage(item, auth.context);
      if (res) responses.push(res);
    }

    if (responses.length === 0) {
      return new NextResponse(null, { status: 202, headers: rateHeaders });
    }
    return NextResponse.json(responses, { status: 200, headers: rateHeaders });
  }

  const response = await handleMcpJsonRpcMessage(body, auth.context);
  if (!response) {
    return new NextResponse(null, { status: 202, headers: rateHeaders });
  }

  return NextResponse.json(response, { status: 200, headers: rateHeaders });
}
