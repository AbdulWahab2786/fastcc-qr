import { NextResponse } from "next/server";
import { canUseAgentOps } from "@/lib/billing/constants";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/types/database";

export function isMissingAgentOpsMigrationError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  return (
    err.code === "PGRST205" ||
    err.code === "42P01" ||
    (typeof err.message === "string" &&
      (err.message.includes("schema cache") ||
        err.message.includes("does not exist")))
  );
}

export function agentOpsMigrationPendingResponse() {
  return NextResponse.json(
    {
      error:
        "Agent Ops tables are not created in Supabase yet. Run supabase/migrations/008_agent_ops_api_webhooks.sql in your Supabase SQL Editor.",
      migrationPending: true,
    },
    { status: 503 },
  );
}

export interface DashboardAgentOpsSession {
  userId: string;
  plan: PlanTier;
  supabase: Awaited<ReturnType<typeof createClient>>;
  admin: NonNullable<ReturnType<typeof createAdminClient>>;
}

export type DashboardAuthResult =
  | { ok: true; session: DashboardAgentOpsSession }
  | { ok: false; response: NextResponse };

export async function requirePaidDashboardAgentOpsSession(): Promise<DashboardAuthResult> {
  if (!hasSupabaseEnv()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase is not configured." },
        { status: 503 },
      ),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      ),
    };
  }

  const planStatus = await getUserPlanStatus(supabase, user.id);
  if (!canUseAgentOps(planStatus.effectivePlan)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "API Keys, Webhooks, and MCP Server access require a Pro or Business plan.",
          code: "plan_upgrade_required",
        },
        { status: 403 },
      ),
    };
  }

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Server configuration missing SUPABASE_SERVICE_ROLE_KEY." },
        { status: 503 },
      ),
    };
  }

  return {
    ok: true,
    session: {
      userId: user.id,
      plan: planStatus.effectivePlan,
      supabase,
      admin,
    },
  };
}
