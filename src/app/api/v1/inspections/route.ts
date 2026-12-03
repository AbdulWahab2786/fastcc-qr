import { NextResponse } from "next/server";
import {
  authenticateAgentRequest,
  buildRateLimitHeaders,
  hasScope,
  insufficientScopeResponse,
} from "@/lib/agent-ops/auth";
import {
  queryWorkspaceInspections,
  WorkspaceServiceError,
} from "@/lib/agent-ops/workspace-service";

function parseOptionalInt(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : undefined;
}

function parseOptionalBool(raw: string | null): boolean | null {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return null;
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
    const result = await queryWorkspaceInspections(auth.context.ownerId, {
      qrId: searchParams.get("qr_id"),
      status: searchParams.get("status"),
      isDuplicatePhoto: parseOptionalBool(
        searchParams.get("is_duplicate_photo"),
      ),
      since: searchParams.get("since"),
      includeSignature: searchParams.get("include_signature") === "true",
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
      { error: "Failed to query inspection logs.", code: "internal_error" },
      { status: 500, headers: rateHeaders },
    );
  }
}
