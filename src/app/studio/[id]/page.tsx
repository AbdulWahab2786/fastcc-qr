import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "QR Studio — FastCC QR",
  robots: { index: false, follow: false },
};
import { StudioClient } from "@/components/StudioClient";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { extractUniqueFolders } from "@/lib/qr-utils";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/types/database";
import { isUuid, type QrCodeRow, type SopStepRow } from "@/types/qr";

interface StudioPageProps {
  params: Promise<{ id: string }>;
}

function normalizeRouteId(rawId: string): string {
  try {
    return decodeURIComponent(rawId).trim();
  } catch {
    return rawId.trim();
  }
}

async function loadQrRecord(rawId: string): Promise<QrCodeRow | null> {
  const cleanId = normalizeRouteId(rawId);
  if (!cleanId || !hasSupabaseEnv()) return null;

  try {
    const supabase = await createClient();
    const query = supabase.from("qr_codes").select("*");
    const { data, error } = isUuid(cleanId)
      ? await query.eq("id", cleanId).maybeSingle()
      : await query.eq("short_code", cleanId).maybeSingle();

    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

async function StudioContent({ params }: StudioPageProps) {
  await connection();
  const { id } = await params;
  const cleanId = normalizeRouteId(id);
  const supabaseConfigured = hasSupabaseEnv();
  const initialRecord = await loadQrRecord(cleanId);

  let initialSteps: SopStepRow[] = [];
  if (initialRecord && supabaseConfigured) {
    try {
      const supabase = await createClient();
      const { data: stepRows, error: stepsError } = await supabase
        .from("sop_steps")
        .select("*")
        .eq("qr_code_id", initialRecord.id)
        .order("step_order", { ascending: true });
      if (!stepsError && stepRows) {
        initialSteps = stepRows;
      }
    } catch {
      initialSteps = [];
    }
  }

  let isAuthenticated = false;
  let userPlan: PlanTier | null = null;
  let currentUserId: string | null = null;
  let existingFolders: string[] = [];
  if (supabaseConfigured) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        isAuthenticated = true;
        currentUserId = user.id;
        const [planStatus, { data: folderRows }] = await Promise.all([
          getUserPlanStatus(supabase, user.id),
          supabase
            .from("qr_codes")
            .select("config_json")
            .eq("user_id", user.id),
        ]);
        userPlan = planStatus.effectivePlan;
        existingFolders = extractUniqueFolders(folderRows ?? []);
      }
    } catch {
      isAuthenticated = false;
      userPlan = null;
      currentUserId = null;
      existingFolders = [];
    }
  }

  return (
    <StudioClient
      routeId={cleanId}
      initialRecord={initialRecord}
      initialSteps={initialSteps}
      supabaseConfigured={supabaseConfigured}
      isAuthenticated={isAuthenticated}
      userPlan={userPlan}
      currentUserId={currentUserId}
      existingFolders={existingFolders}
    />
  );
}

export default function StudioPage({ params }: StudioPageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        </div>
      }
    >
      <StudioContent params={params} />
    </Suspense>
  );
}
