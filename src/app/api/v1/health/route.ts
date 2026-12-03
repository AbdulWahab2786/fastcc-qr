import { NextResponse } from "next/server";
import {
  authenticateAgentRequest,
  buildRateLimitHeaders,
  hasScope,
  insufficientScopeResponse,
} from "@/lib/agent-ops/auth";
import {
  getWorkspaceHealthSummary,
  WorkspaceServiceError,
} from "@/lib/agent-ops/workspace-service";

export async function GET(request: Request) {
  const auth = await authenticateAgentRequest(request);
  if (!auth.ok) return auth.response;

  const rateHeaders = buildRateLimitHeaders(auth.context.rateLimit);
  if (!hasScope(auth.context, "read")) {
    return insufficientScopeResponse("read");
  }

  const { searchParams } = new URL(request.url);
  const rawWindow = searchParams.get("window_days");
  const windowDays = rawWindow ? Number.parseInt(rawWindow, 10) : undefined;

  try {
    const summary = await getWorkspaceHealthSummary(
      auth.context.ownerId,
      Number.isFinite(windowDays) ? windowDays : undefined,
    );

    return NextResponse.json(
      {
        workspace_id: auth.context.ownerId,
        plan: auth.context.plan,
        summary,
      },
      { status: 200, headers: rateHeaders },
    );
  } catch (err) {
    if (err instanceof WorkspaceServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode, headers: rateHeaders },
      );
    }
    return NextResponse.json(
      {
        error: "Failed to compute workspace compliance summary.",
        code: "internal_error",
      },
      { status: 500, headers: rateHeaders },
    );
  }
}
