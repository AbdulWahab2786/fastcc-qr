import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { PricingClient } from "@/components/PricingClient";
import { getUserPlanStatus } from "@/lib/billing/plans";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/types/database";

export const metadata: Metadata = {
  title: "Pricing — FastCC QR",
  description:
    "Compare Free, Pro and Business for QR checklists, inspection PDFs, photo review and bulk label printing. Paid access uses one-time 30-day INR passes.",
  alternates: {
    canonical: "https://qrfast.cc/pricing",
  },
};

async function PricingContent() {
  await connection();
  let isAuthenticated = false;
  let currentPlan: PlanTier = "free";
  let userEmail = "";

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        isAuthenticated = true;
        userEmail = user.email ?? "";
        const status = await getUserPlanStatus(supabase, user.id);
        currentPlan = status.effectivePlan;
      }
    } catch {
      isAuthenticated = false;
    }
  }

  return (
    <PricingClient
      isAuthenticated={isAuthenticated}
      currentPlan={currentPlan}
      userEmail={userEmail}
    />
  );
}

export default function PricingPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="mx-auto h-16 max-w-md animate-pulse rounded-lg bg-canvas-muted" />
          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
            <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        </main>
      }
    >
      <PricingContent />
    </Suspense>
  );
}
