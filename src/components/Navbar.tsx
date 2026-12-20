import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { SignOutButton } from "@/components/NavbarAuthControls";
import { FastccAgentMark } from "@/components/agent/FastccAgentMark";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

async function NavbarAuth() {
  await connection();
  let isLoggedIn = false;

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isLoggedIn = Boolean(user);
    } catch {
      isLoggedIn = false;
    }
  }

  if (isLoggedIn) {
    return (
      <div className="flex items-center gap-1.5 sm:gap-2">
        <Link
          href="/dashboard"
          className="whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-surface transition-opacity hover:opacity-90 sm:px-3 sm:text-sm"
        >
          Dashboard
        </Link>
        <SignOutButton />
      </div>
    );
  }

  return (
    <Link
      href="/login"
      className="whitespace-nowrap rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted sm:px-3 sm:text-sm"
    >
      Sign In
    </Link>
  );
}

export function Navbar() {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur print:hidden">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-ink transition-opacity hover:opacity-90 sm:gap-2.5"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/fastcc-logo.png"
            alt="FastCC QR"
            width={32}
            height={32}
            className="h-7 w-7 rounded-lg border border-border bg-white object-contain p-0.5 sm:h-8 sm:w-8"
          />
          <span className="text-sm font-semibold tracking-tight sm:text-base">
            FastCC QR
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="flex shrink-0 items-center gap-1 sm:gap-2"
        >
          <Link
            href="/agent"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-action-green/30 bg-action-green/10 px-2 py-1.5 text-xs font-semibold text-action-green transition-colors hover:bg-action-green/15 sm:gap-1.5 sm:px-3 sm:text-sm"
          >
            <FastccAgentMark className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Agent</span>
            <span className="hidden sm:inline">AI Agent</span>
          </Link>
          <Link
            href="/how-it-works"
            className="hidden rounded-md px-2.5 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink md:inline-flex sm:px-3"
          >
            How It Works
          </Link>
          <Link
            href="/templates"
            className="hidden rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink sm:inline-flex"
          >
            Templates
          </Link>
          <Link
            href="/studio/demo"
            className="hidden rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink lg:inline-flex"
          >
            Studio
          </Link>
          <Link
            href="/pricing"
            className="hidden rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink sm:inline-flex"
          >
            Pricing
          </Link>
          <Link
            href="/docs"
            className="hidden rounded-md px-2.5 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink md:inline-flex sm:px-3"
          >
            Docs
          </Link>
          <Suspense
            fallback={
              <div className="h-8 w-20 animate-pulse rounded-md bg-canvas-muted" />
            }
          >
            <NavbarAuth />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
