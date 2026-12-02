import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Sign In — FastCC QR",
  robots: { index: false, follow: false },
};
import { connection } from "next/server";
import { LoginForm } from "@/components/LoginForm";
import { getSafeNextPath } from "@/lib/auth/redirect";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

async function LoginGate({ searchParams }: LoginPageProps) {
  await connection();
  const { next, error } = await searchParams;
  const nextPath = getSafeNextPath(next);

  if (hasSupabaseEnv()) {
    let isAuthenticated = false;
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    } catch {
      isAuthenticated = false;
    }

    if (isAuthenticated) {
      redirect(nextPath);
    }
  }

  return <LoginForm nextPath={nextPath} initialError={error} />;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-6xl items-center justify-center px-4 py-12 sm:px-6">
      <Suspense
        fallback={
          <div className="h-96 w-full max-w-md animate-pulse rounded-xl border border-border bg-surface" />
        }
      >
        <LoginGate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
