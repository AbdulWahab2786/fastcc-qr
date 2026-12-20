import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Camera,
  FileCheck2,
  KeyRound,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { FounderStorySection } from "@/components/FounderStorySection";
import { SavingsComparison } from "@/components/SavingsComparison";
import { FREE_QR_LIMIT } from "@/lib/billing/constants";

interface FeatureItem {
  title: string;
  badge: string;
  description: string;
  icon: typeof Camera;
}

const KILLER_FEATURES: FeatureItem[] = [
  {
    title: "Conversational AI Batch QR Agent",
    badge: "AI AGENT · up to 200 QRs by plan",
    description:
      "Describe your fleet or facility in plain language. The agent clarifies missing details, drafts SOPs, and lets you approve QR 1, QR 2… before publishing.",
    icon: Bot,
  },
  {
    title: "AI Video & Paper-to-SOP",
    badge: "VIDEO & PAPER AI",
    description:
      "Convert factory videos or paper sheets into 5-language mobile checklists.",
    icon: Sparkles,
  },
  {
    title: "Inspection photos and duplicate flags",
    badge: "PHOTO REVIEW",
    description:
      "Photos can include location with permission. Matching files can be flagged for review. A different timestamp or edit can change the file.",
    icon: Camera,
  },
  {
    title: "Zero-App Scan & 4-Digit Staff PIN",
    badge: "BROWSER SCAN",
    description:
      "Open a checklist in the browser. Protected workspaces require a staff PIN.",
    icon: KeyRound,
  },
  {
    title: "Native MCP Server & Scoped API Keys",
    badge: "CLAUDE & CURSOR",
    description:
      "Connect external AI agents directly to live machine health, inspections, and QR creation.",
    icon: ShieldCheck,
  },
  {
    title: "1-Click Audit PDF & A4 Bulk Print",
    badge: "AUDIT & STICKERS",
    description:
      "Export inspection reports. Paid plans also include A4 sticker sheets.",
    icon: FileCheck2,
  },
];

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "fastcc-qr": {
      "url": "https://qrfast.cc/api/mcp",
      "headers": {
        "Authorization": "Bearer fcc_live_..."
      }
    }
  }
}`;

const WEBHOOK_PAYLOAD_SNIPPET = `{
  "event": "duplicate_photo.flagged",
  "qr_short_code": "dg-set-04",
  "status": "faulty",
  "tools": ["get_workspace_health", "get_duplicate_photo_alerts"]
}`;

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Chat with AI QR Agent",
    description:
      "Tell the agent your asset count, sites, and languages. It clarifies missing details and drafts up to 200 QRs by plan.",
  },
  {
    step: "02",
    title: "Approve Each SOP & Print A4",
    description:
      "Review QR 1, QR 2… SOP steps, request AI edits if needed, approve, and print cut-ready A4 stickers.",
  },
  {
    step: "03",
    title: "Scan (No App) & Export PDFs",
    description:
      "Workers scan and submit checks. Supervisors review results and export PDFs.",
  },
] as const;

export function LandingShowcase() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      {/* Mailcheap-Style Competitor Savings Comparison */}
      <SavingsComparison />

      {/* 6-Card Killer Feature Grid */}
      <section
        aria-labelledby="features-heading"
        className="border-t border-border py-16 sm:py-20"
      >
        <div className="mb-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-action-green">
              Built for Shop-Floor Accountability
            </span>
            <h2
              id="features-heading"
              className="mt-1.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
            >
              Everything Operations Teams Need to Replace Paper Logs
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            Workers scan in a browser. Supervisors review inspection records.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {KILLER_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-canvas-muted text-ink">
                      <Icon className="h-5 w-5 text-action-green" />
                    </div>
                    <span className="rounded border border-border bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                      {feature.badge}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-ink">
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                    {feature.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {/* AI & Agent-Ready MCP + Webhooks Spotlight */}
        <div className="mt-8 grid grid-cols-1 gap-6 overflow-hidden rounded-xl border border-border bg-surface p-6 sm:p-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-utility-blue">
              <Bot className="h-3.5 w-3.5" />
              AI &amp; Agent-Ready Operations
            </span>
            <h3 className="mt-3 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              Query Shop-Floor Health from Claude, Cursor, or Your ERP
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
              Pair scoped REST API keys and our native MCP server with signed
              HMAC webhooks. Route{" "}
              <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                inspection.failed
              </code>{" "}
              and{" "}
              <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                duplicate_photo.flagged
              </code>{" "}
              events straight to WhatsApp, Slack, n8n, or internal maintenance
              queues.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard?section=settings&tab=integrations"
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-xs font-semibold text-surface transition-opacity hover:opacity-90"
              >
                Create Scoped API Key
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
              >
                View MCP &amp; Webhook Tiers
              </Link>
            </div>
          </div>

          <div className="min-w-0 space-y-3 rounded-xl border border-border bg-canvas p-4">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="font-mono text-[11px] font-semibold text-ink">
                mcp.json • Claude / Cursor
              </span>
              <span className="rounded bg-action-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-action-green">
                MCP + WEBHOOKS
              </span>
            </div>
            <pre className="max-w-full overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink">
              <code>{MCP_CONFIG_SNIPPET}</code>
            </pre>
            <pre className="max-w-full overflow-x-auto rounded-lg border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink-muted">
              <code>{WEBHOOK_PAYLOAD_SNIPPET}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* 3-Step How It Works Strip */}
      <section
        aria-labelledby="how-it-works-heading"
        className="border-t border-border py-16 sm:py-20"
      >
        <div className="mb-10 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-utility-blue">
              How It Works
            </span>
            <h2
              id="how-it-works-heading"
              className="mt-1.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
            >
              From Spreadsheet to Live Audit Trail in 3 Steps
            </h2>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            Zero IT setup • Works on any smartphone
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-border bg-surface p-6"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ink font-mono text-xs font-semibold text-surface">
                  {item.step}
                </span>
                <h3 className="text-base font-semibold text-ink">
                  {item.title}
                </h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Editorial Founder Story USP */}
      <FounderStorySection />

      {/* Bottom B2B CTA Banner */}
      <section
        aria-labelledby="bottom-cta-heading"
        className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-surface p-6 sm:p-10 lg:flex-row lg:items-center"
      >
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded border border-action-green/30 bg-action-green/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-action-green">
            <ShieldCheck className="h-3.5 w-3.5" />
            Records for internal quality reviews
          </div>
          <h2
            id="bottom-cta-heading"
            className="mt-3 text-2xl font-semibold tracking-tight text-ink"
          >
            Put Every Machine, Kitchen &amp; Warehouse Under Live QR Control
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            Start free with up to {FREE_QR_LIMIT} permanent QR codes, inspection photos, signatures, and 5-language shop-floor views.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:shrink-0">
          <Link
            href="/login"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-action-green px-5 text-sm font-semibold text-white transition-opacity hover:opacity-95"
          >
            Start Free — No Card Required
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/pricing"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-border bg-canvas px-5 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted"
          >
            View Pricing
          </Link>
        </div>
      </section>
    </div>
  );
}
