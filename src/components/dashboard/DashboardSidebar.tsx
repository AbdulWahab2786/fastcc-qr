"use client";

import Link from "next/link";
import {
  ClipboardCheck,
  KeyRound,
  LayoutDashboard,
  QrCode,
  Settings,
  Sparkles,
} from "lucide-react";
import { isPaidPlan, PLAN_SPECS } from "@/lib/billing/constants";
import type { PlanTier } from "@/types/database";
import type { DashboardSection } from "@/components/dashboard/types";

interface DashboardSidebarProps {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  qrAlertCount: number;
  pendingApprovalCount: number;
  plan: PlanTier;
}

interface NavItem {
  id: DashboardSection;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
  badgeTone?: "alert" | "warn";
}

export function DashboardSidebar({
  activeSection,
  onSelectSection,
  qrAlertCount,
  pendingApprovalCount,
  plan,
}: DashboardSidebarProps) {
  const isPaid = isPaidPlan(plan);
  const planSpec = PLAN_SPECS[plan];

  const dailyItems: NavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "qrs",
      label: "QR Codes",
      icon: QrCode,
      badge: qrAlertCount > 0 ? qrAlertCount : undefined,
      badgeTone: "alert",
    },
    {
      id: "reports",
      label: "Inspections & Reports",
      icon: ClipboardCheck,
      badge: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
      badgeTone: "warn",
    },
  ];

  const workspaceItems: NavItem[] = [
    { id: "team", label: "Team PINs", icon: KeyRound },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const allItems = [...dailyItems, ...workspaceItems];

  return (
    <>
      {/* Mobile / Tablet horizontal tab bar */}
      <nav
        aria-label="Dashboard navigation"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden"
      >
        {allItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-ink bg-ink text-white"
                  : "border-border bg-surface text-ink-muted hover:bg-canvas-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
              {item.badge ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : item.badgeTone === "alert"
                        ? "bg-alert-red/15 text-alert-red"
                        : "bg-amber-500/15 text-amber-800"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Desktop Left Sidebar */}
      <aside className="hidden w-60 shrink-0 lg:block">
        <div className="sticky top-20 space-y-5 rounded-xl border border-border bg-surface p-3">
          <nav aria-label="Dashboard sidebar" className="space-y-5">
            <div>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Daily Workflow
              </p>
              <ul className="space-y-1">
                {dailyItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectSection(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                          active
                            ? "bg-ink text-white"
                            : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge ? (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold ${
                              active
                                ? "bg-white/20 text-white"
                                : item.badgeTone === "alert"
                                  ? "bg-alert-red/15 text-alert-red"
                                  : "bg-amber-500/15 text-amber-800"
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t border-border pt-4">
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Workspace
              </p>
              <ul className="space-y-1">
                {workspaceItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectSection(item.id)}
                        aria-current={active ? "page" : undefined}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors ${
                          active
                            ? "bg-ink text-white"
                            : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </nav>

          {/* Compact plan card */}
          <div className="rounded-lg border border-border bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-muted">
                Current Plan
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                  isPaid
                    ? "bg-action-green/10 text-action-green"
                    : "bg-surface text-ink border border-border"
                }`}
              >
                {planSpec.name}
              </span>
            </div>
            {!isPaid ? (
              <Link
                href="/pricing"
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1.5 text-xs font-semibold text-utility-blue transition-colors hover:bg-utility-blue/15"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Upgrade Plan</span>
              </Link>
            ) : (
              <p className="mt-1 text-[11px] text-ink-muted">
                All paid features active.
              </p>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
