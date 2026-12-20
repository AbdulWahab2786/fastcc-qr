"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Code2,
  Download,
  Loader2,
  Package,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { AgentOpsPanel } from "@/components/AgentOpsPanel";
import { ProductCatalogPanel } from "@/components/dashboard/ProductCatalogPanel";
import { isPaidPlan, PLAN_SPECS } from "@/lib/billing/constants";
import type { PlanTier } from "@/types/database";
import type { QrCodeRow } from "@/types/qr";
import {
  formatShortDate,
  type SettingsTab,
} from "@/components/dashboard/types";

interface SettingsSectionProps {
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  userEmail: string;
  plan: PlanTier;
  planExpiresAt: string | null;
  qrCodes: QrCodeRow[];
  isExportingAccount: boolean;
  accountActionError: string | null;
  onExportAccountData: () => void;
  onOpenDeleteAccount: () => void;
}

export function SettingsSection({
  activeTab,
  onSelectTab,
  userEmail,
  plan,
  planExpiresAt,
  qrCodes,
  isExportingAccount,
  accountActionError,
  onExportAccountData,
  onOpenDeleteAccount,
}: SettingsSectionProps) {
  const isPaid = isPaidPlan(plan);
  const planSpec = PLAN_SPECS[plan];

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof User }> = [
    { id: "account", label: "Account & Plan", icon: User },
    { id: "catalog", label: "Product Catalog", icon: Package },
    { id: "integrations", label: "Developer & API", icon: Code2 },
  ];

  return (
    <div className="space-y-5">
      {/* Settings Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-ink text-white"
                  : "border border-border bg-surface text-ink-muted hover:bg-canvas-muted hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Account & Plan (Single consolidated location) */}
      {activeTab === "account" ? (
        <div className="space-y-4">
          <section className="rounded-xl border border-border bg-surface p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Your Plan &amp; Account
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Signed in as{" "}
                  <strong className="font-mono text-ink">{userEmail}</strong>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold uppercase ${
                      isPaid
                        ? "border-action-green/30 bg-action-green/10 text-action-green"
                        : "border-border bg-canvas text-ink"
                    }`}
                  >
                    {planSpec.name} Plan
                  </span>
                  {planExpiresAt && isPaid ? (
                    <span
                      suppressHydrationWarning
                      className="text-xs text-ink-muted"
                    >
                      Renews {formatShortDate(planExpiresAt)}
                    </span>
                  ) : null}
                </div>
              </div>

              <Link
                href="/pricing"
                className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-4 py-2 text-xs font-semibold text-utility-blue transition-colors hover:bg-utility-blue/15"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isPaid ? "Manage Plan" : "Upgrade Plan"}</span>
              </Link>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-surface p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Data &amp; Privacy
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Download a complete backup of your QR codes, checklists, and
                  inspection logs, or permanently delete your account.{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-ink underline hover:text-utility-blue"
                  >
                    Privacy Policy
                  </Link>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isExportingAccount}
                  onClick={onExportAccountData}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted disabled:opacity-60"
                >
                  {isExportingAccount ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Download Data Backup</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenDeleteAccount}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-alert-red/40 bg-alert-red/10 px-3.5 py-2 text-xs font-semibold text-alert-red transition-colors hover:bg-alert-red/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Account</span>
                </button>
              </div>
            </div>

            {accountActionError ? (
              <div
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs text-alert-red"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{accountActionError}</span>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {/* Tab 2: Product Catalog */}
      {activeTab === "catalog" ? (
        <ProductCatalogPanel qrCodes={qrCodes} />
      ) : null}

      {/* Tab 3: Developer & API (MCP + Webhooks + Keys) */}
      {activeTab === "integrations" ? <AgentOpsPanel plan={plan} /> : null}
    </div>
  );
}
