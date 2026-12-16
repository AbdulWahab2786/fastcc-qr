import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AgentErrorBoundary } from "@/components/agent/AgentErrorBoundary";
import { QrAgentWorkspace } from "@/components/agent/QrAgentWorkspace";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "AI QR Batch Agent — FastCC QR",
  description:
    "Conversational AI agent that clarifies requirements, drafts 10–200+ QR SOPs, and lets managers approve every QR before printing.",
  robots: { index: false, follow: false },
};

interface AgentPageProps {
  searchParams: Promise<{ prompt?: string }>;
}

async function AgentContent({ searchParams }: AgentPageProps) {
  await connection();
  const { prompt } = await searchParams;
  const cleanPrompt = typeof prompt === "string" ? prompt.trim() : "";

  if (!hasSupabaseEnv()) {
    redirect("/login");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    const nextPath = cleanPrompt
      ? `/agent?prompt=${encodeURIComponent(cleanPrompt)}`
      : "/agent";
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  const [planStatus, { count: existingQrCount }] = await Promise.all([
    getUserPlanStatus(supabase, user.id),
    supabase
      .from("qr_codes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);

  return (
    <AgentErrorBoundary>
      <QrAgentWorkspace
        userId={user.id}
        userEmail={user.email ?? ""}
        plan={planStatus.effectivePlan}
        existingQrCount={existingQrCount ?? 0}
        aiSopsUsed={planStatus.aiSopsUsed}
        initialPrompt={cleanPrompt}
      />
    </AgentErrorBoundary>
  );
}

export default function AgentPage({ searchParams }: AgentPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="mb-6 h-12 w-72 animate-pulse rounded-lg bg-canvas-muted" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr]">
            <div className="h-[640px] animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-[640px] animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        </main>
      }
    >
      <AgentContent searchParams={searchParams} />
    </Suspense>
  );
}
