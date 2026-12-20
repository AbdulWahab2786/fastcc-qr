import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Dashboard — FastCC QR",
  robots: { index: false, follow: false },
};
import { connection } from "next/server";
import {
  parseDashboardSection,
  parseSettingsTab,
} from "@/components/dashboard/types";
import { DashboardClient } from "@/components/DashboardClient";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { InspectionLogRow, QrCodeRow } from "@/types/qr";

interface DashboardPageProps {
  searchParams: Promise<{ upgraded?: string; section?: string; tab?: string }>;
}

async function DashboardContent({ searchParams }: DashboardPageProps) {
  await connection();
  if (!hasSupabaseEnv()) {
    redirect("/login");
  }

  const { upgraded, section, tab } = await searchParams;
  const initialSection = parseDashboardSection(section);
  const initialSettingsTab = parseSettingsTab(tab);

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const [planStatus, { data: qrRows }] = await Promise.all([
    getUserPlanStatus(supabase, user.id),
    supabase
      .from("qr_codes")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  const qrCodes: QrCodeRow[] = qrRows ?? [];
  const qrIds = qrCodes.map((qr) => qr.id);

  let logs: InspectionLogRow[] = [];
  if (qrIds.length > 0) {
    const { data: logRows } = await supabase
      .from("inspection_logs")
      .select("*")
      .in("qr_code_id", qrIds)
      .order("created_at", { ascending: false })
      .limit(200);

    logs = logRows ?? [];
  }

  return (
    <DashboardClient
      userEmail={user.email ?? ""}
      initialQrCodes={qrCodes}
      initialLogs={logs}
      plan={planStatus.effectivePlan}
      aiSopsUsed={planStatus.aiSopsUsed}
      planExpiresAt={planStatus.planExpiresAt}
      justUpgraded={upgraded === "true"}
      initialSection={initialSection}
      initialSettingsTab={initialSettingsTab}
    />
  );
}

export default function DashboardPage({ searchParams }: DashboardPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          <div className="flex flex-col gap-6 lg:flex-row">
            <div className="h-12 w-full animate-pulse rounded-xl bg-canvas-muted lg:h-[520px] lg:w-60 lg:shrink-0" />
            <div className="min-w-0 flex-1 space-y-6">
              <div className="h-12 w-64 animate-pulse rounded-lg bg-canvas-muted" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
                <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
                <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
                <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
              </div>
              <div className="h-72 animate-pulse rounded-xl border border-border bg-surface" />
            </div>
          </div>
        </main>
      }
    >
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
