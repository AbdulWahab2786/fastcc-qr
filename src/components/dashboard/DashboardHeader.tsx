"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  FileSpreadsheet,
  LayoutTemplate,
  Plus,
  QrCode,
  Sparkles,
} from "lucide-react";
import { FastccAgentMark } from "@/components/agent/FastccAgentMark";
import { isPaidPlan, PLAN_SPECS } from "@/lib/billing/constants";
import type { PlanTier } from "@/types/database";
import {
  SECTION_HEADER_META,
  type DashboardSection,
} from "@/components/dashboard/types";

interface DashboardHeaderProps {
  activeSection: DashboardSection;
  userEmail: string;
  plan: PlanTier;
  onOpenTemplates: () => void;
  onOpenBulkImport: () => void;
}

export function DashboardHeader({
  activeSection,
  userEmail,
  plan,
  onOpenTemplates,
  onOpenBulkImport,
}: DashboardHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const meta = SECTION_HEADER_META[activeSection];
  const isPaid = isPaidPlan(plan);
  const planSpec = PLAN_SPECS[plan];

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {meta.title}
          </h1>
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
              isPaid
                ? "border-action-green/30 bg-action-green/10 text-action-green"
                : "border-border bg-surface text-ink-muted"
            }`}
          >
            {planSpec.name}
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {meta.subtitle}
          {userEmail ? (
            <span className="ml-2 hidden font-mono text-xs text-ink-muted/80 sm:inline">
              · {userEmail}
            </span>
          ) : null}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {!isPaid ? (
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-3 py-2 text-xs font-semibold text-utility-blue transition-colors hover:bg-utility-blue/15 sm:text-sm lg:hidden"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Upgrade</span>
          </Link>
        ) : null}

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="inline-flex items-center gap-2 rounded-lg bg-action-green px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Create QR</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                menuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {menuOpen ? (
            <div
              role="menu"
              aria-label="Create QR options"
              className="absolute right-0 z-40 mt-2 w-72 overflow-hidden rounded-xl border border-border bg-surface p-1.5 shadow-lg"
            >
              <Link
                href="/"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas-muted"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-action-green">
                  <QrCode className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">
                    Single QR or Checklist
                  </span>
                  <span className="block text-xs text-ink-muted">
                    Create one custom QR from scratch.
                  </span>
                </span>
              </Link>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenTemplates();
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas-muted"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-utility-blue">
                  <LayoutTemplate className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">
                    From Industry Template
                  </span>
                  <span className="block text-xs text-ink-muted">
                    Start with a ready-made checklist in 1 click.
                  </span>
                </span>
              </button>

              <Link
                href="/agent"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas-muted"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-action-green/30 bg-action-green/10 text-action-green">
                  <FastccAgentMark className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">
                    AI Batch Assistant
                  </span>
                  <span className="block text-xs text-ink-muted">
                    Describe your site and generate multiple QRs.
                  </span>
                </span>
              </Link>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBulkImport();
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas-muted"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas text-ink">
                  <FileSpreadsheet className="h-4 w-4 text-utility-blue" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">
                    Upload CSV File
                  </span>
                  <span className="block text-xs text-ink-muted">
                    Import an existing list of equipment or rooms.
                  </span>
                </span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
