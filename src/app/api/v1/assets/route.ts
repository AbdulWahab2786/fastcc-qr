import { NextResponse } from "next/server";
import {
  authenticateAgentRequest,
  buildRateLimitHeaders,
  hasScope,
  insufficientScopeResponse,
} from "@/lib/agent-ops/auth";
import {
  createWorkspaceAssets,
  listWorkspaceAssets,
  validateCreateAssetInputs,
  WorkspaceServiceError,
} from "@/lib/agent-ops/workspace-service";

function parseOptionalInt(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : undefined;
}

export async function GET(request: Request) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const rateHeaders = buildRateLimitHeaders(auth.context.rateLimit);
  if (!hasScope(auth.context, "read")) {
    return insufficientScopeResponse("read");
  }

  const { searchParams } = new URL(request.url);
  try {
    const result = await listWorkspaceAssets(auth.context.ownerId, {
      folder: searchParams.get("folder"),
      status: searchParams.get("status"),
      type: searchParams.get("type"),
      search: searchParams.get("q"),
      limit: parseOptionalInt(searchParams.get("limit")),
      offset: parseOptionalInt(searchParams.get("offset")),
    });

    return NextResponse.json(result, { status: 200, headers: rateHeaders });
  } catch (err) {
    if (err instanceof WorkspaceServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode, headers: rateHeaders },
      );
    }
    return NextResponse.json(
      { error: "Failed to list workspace assets.", code: "internal_error" },
      { status: 500, headers: rateHeaders },
    );
  }
}

export async function POST(request: Request) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const rateHeaders = buildRateLimitHeaders(auth.context.rateLimit);
  if (!hasScope(auth.context, "write")) {
    return insufficientScopeResponse("write");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body.", code: "invalid_json" },
      { status: 400, headers: rateHeaders },
    );
  }

  try {
    const inputs = validateCreateAssetInputs(body);
    const created = await createWorkspaceAssets(
      auth.context.ownerId,
      auth.context.plan,
      inputs,
    );

    return NextResponse.json(
      {
        created,
        count: created.length,
      },
      { status: 201, headers: rateHeaders },
    );
  } catch (err) {
    if (err instanceof WorkspaceServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode, headers: rateHeaders },
      );
    }
    return NextResponse.json(
      { error: "Failed to create QR assets.", code: "internal_error" },
      { status: 500, headers: rateHeaders },
    );
  }
}
