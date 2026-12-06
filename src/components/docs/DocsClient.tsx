"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  FileJson,
  FileText,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Webhook,
} from "lucide-react";
import {
  ClaudeIcon,
  CurlRestIcon,
  CursorIcon,
  MakeIcon,
  N8nIcon,
  OpenApiChatGptIcon,
  SlackIcon,
  WhatsAppIcon,
  WindsurfIcon,
  ZapierIcon,
} from "@/components/docs/DocsBrandIcons";
import {
  AGENT_DISCOVERY_PROMPT,
  AUTH_ERROR_CODES,
  BASE_URL_ROWS,
  DOCS_NAV_ITEMS,
  MCP_TOOL_DOCS,
  PLAN_RATE_LIMIT_ROWS,
  QUICKSTART_TABS,
  REST_ENDPOINT_DOCS,
  WEBHOOK_BACKOFF_STEPS,
  WEBHOOK_EVENTS,
  WEBHOOK_VERIFY_NODE_SNIPPET,
  WEBHOOK_VERIFY_PYTHON_SNIPPET,
  type DocsSectionId,
  type QuickstartTabId,
} from "@/components/docs/docs-data";

interface DocsClientProps {
  llmsFullMarkdown: string;
}

function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "subtle",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  variant?: "subtle" | "primary";
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  if (variant === "primary") {
    return (
      <button
        type="button"
        onClick={() => void handleCopy()}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
          copied
            ? "border-action-green bg-action-green text-white"
            : "border-ink bg-ink text-white hover:opacity-90"
        }`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{copied ? copiedLabel : label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
        copied
          ? "border-action-green/40 bg-action-green/10 text-action-green"
          : "border-border bg-surface text-ink-muted hover:bg-canvas-muted hover:text-ink"
      }`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="border-b border-border pb-4">
      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-utility-blue">
        {eyebrow}
      </span>
      <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
        {title}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
        {description}
      </p>
    </div>
  );
}

function ScopeBadge({ scope }: { scope: "read" | "write" }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
        scope === "write"
          ? "border-action-green/30 bg-action-green/10 text-action-green"
          : "border-utility-blue/30 bg-utility-blue/10 text-utility-blue"
      }`}
    >
      scope:{scope}
    </span>
  );
}

function CodePanel({
  title,
  code,
  action,
}: {
  title: string;
  code: string;
  action?: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-canvas-muted px-3.5 py-2">
        <span className="truncate font-mono text-[11px] font-medium text-ink-muted">
          {title}
        </span>
        {action ?? <CopyButton value={code} />}
      </div>
      <pre className="overflow-x-auto bg-canvas p-4 font-mono text-xs leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const AI_COMPAT_ITEMS = [
  { name: "Claude", icon: ClaudeIcon },
  { name: "Cursor", icon: CursorIcon },
  { name: "Windsurf", icon: WindsurfIcon },
  { name: "ChatGPT / OpenAPI", icon: OpenApiChatGptIcon },
] as const;

const AUTOMATION_COMPAT_ITEMS = [
  { name: "n8n", icon: N8nIcon },
  { name: "Zapier", icon: ZapierIcon },
  { name: "Make", icon: MakeIcon },
  { name: "Slack", icon: SlackIcon },
  { name: "WhatsApp", icon: WhatsAppIcon },
  { name: "cURL / REST", icon: CurlRestIcon },
] as const;

export function DocsClient({ llmsFullMarkdown }: DocsClientProps) {
  const [activeSection, setActiveSection] = useState<DocsSectionId>("overview");
  const [quickstartTab, setQuickstartTab] = useState<QuickstartTabId>("claude");
  const [webhookLang, setWebhookLang] = useState<"node" | "python">("node");

  useEffect(() => {
    const elements = DOCS_NAV_ITEMS.map((item) =>
      document.getElementById(item.id),
    ).filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top,
          );

        if (visible.length > 0) {
          const id = visible[0].target.id as DocsSectionId;
          setActiveSection(id);
        }
      },
      {
        rootMargin: "-88px 0px -65% 0px",
        threshold: 0,
      },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  const currentQuickstart =
    QUICKSTART_TABS.find((t) => t.id === quickstartTab) ?? QUICKSTART_TABS[0];

  const webhookVerifyCode =
    webhookLang === "node"
      ? WEBHOOK_VERIFY_NODE_SNIPPET
      : WEBHOOK_VERIFY_PYTHON_SNIPPET;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {/* Header & Agent Action Bar */}
      <header className="rounded-xl border border-border bg-surface p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <span
                className="h-2 w-2 rounded-full bg-action-green"
                aria-hidden="true"
              />
              Developer &amp; AI Agent Documentation
            </span>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              FastCC QR API &amp; MCP Documentation
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
              Programmatic access to operational QR assets, frontline worker
              inspections, Streamable HTTP MCP tools, and HMAC-signed webhooks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <CopyButton
              value={llmsFullMarkdown}
              label="Copy Markdown for LLM"
              copiedLabel="Copied"
              variant="primary"
            />
            <a
              href="/llms.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
            >
              <FileText className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>llms.txt</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </a>
            <a
              href="/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
            >
              <FileJson className="h-3.5 w-3.5 text-utility-blue" aria-hidden="true" />
              <span>OpenAPI JSON</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Compatible With Flat Icon Strip */}
        <div className="mt-6 border-t border-border pt-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                AI &amp; MCP Clients:
              </span>
              {AI_COMPAT_ITEMS.map(({ name, icon: Icon }) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-ink"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{name}</span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Automation &amp; Alerts:
              </span>
              {AUTOMATION_COMPAT_ITEMS.map(({ name, icon: Icon }) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-ink"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{name}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Section Jump Strip */}
      <nav
        aria-label="Documentation sections"
        className="mt-4 flex gap-1.5 overflow-x-auto rounded-lg border border-border bg-surface p-2 lg:hidden"
      >
        {DOCS_NAV_ITEMS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setActiveSection(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-ink text-white"
                  : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>

      {/* 2-Column Sticky Docs Layout */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Left Sticky Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 space-y-5">
            <nav
              aria-label="Documentation table of contents"
              className="rounded-xl border border-border bg-surface p-2.5"
            >
              <p className="px-2.5 pb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Contents
              </p>
              <ul className="space-y-0.5">
                {DOCS_NAV_ITEMS.map((item) => {
                  const isActive = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        onClick={() => setActiveSection(item.id)}
                        className={`block rounded-r-md border-l-2 px-3 py-1.5 text-sm transition-colors ${
                          isActive
                            ? "border-action-green bg-canvas font-semibold text-ink"
                            : "border-transparent text-ink-muted hover:bg-canvas/60 hover:text-ink"
                        }`}
                      >
                        {item.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <KeyRound className="h-4 w-4 text-action-green" aria-hidden="true" />
                <span>Need an API key?</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Mint scoped <code className="font-mono text-ink">qrfast_live_</code>{" "}
                keys and configure webhooks in your workspace console.
              </p>
              <Link
                href="/dashboard"
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <div className="min-w-0 space-y-12">
          {/* 1. Overview & Base URLs */}
          <section id="overview" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="01 · Overview"
              title="Base URLs & Transport"
              description="FastCC QR exposes a REST API v1 for ERP/automation pipelines and a Streamable HTTP MCP server for AI assistants over HTTPS."
            />

            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-3">Surface</th>
                    <th className="px-4 py-3">Endpoint / Header</th>
                    <th className="px-4 py-3">Notes</th>
                    <th className="px-4 py-3 text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs sm:text-sm">
                  {BASE_URL_ROWS.map((row) => (
                    <tr key={row.label} className="hover:bg-canvas/50">
                      <td className="px-4 py-3 font-medium text-ink whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-utility-blue">
                        {row.value}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        {row.note}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <CopyButton value={row.value} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Quickstart */}
          <section id="quickstart" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="02 · Quickstart"
              title="Connect in 60 Seconds"
              description="Pick your client below, paste a qrfast_live_ API key from Dashboard -> Agent Ops Console, and start querying shop-floor inspections."
            />

            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas-muted px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {QUICKSTART_TABS.map((tab) => {
                    const active = tab.id === quickstartTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setQuickstartTab(tab.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border border-border bg-surface text-ink"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <CopyButton value={currentQuickstart.code} />
              </div>

              <div className="border-b border-border bg-canvas px-4 py-2 font-mono text-[11px] text-ink-muted">
                {currentQuickstart.hint}
              </div>

              <pre className="overflow-x-auto bg-surface p-4 font-mono text-xs leading-relaxed text-ink">
                <code>{currentQuickstart.code}</code>
              </pre>
            </div>
          </section>

          {/* 3. Authentication */}
          <section id="authentication" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="03 · Authentication"
              title="Bearer API Keys, Scopes & Error Codes"
              description="All /api/v1/* and /api/mcp requests authenticate with a workspace API key stored as a SHA-256 hash and verified in constant time."
            />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Lock className="h-4 w-4 text-utility-blue" aria-hidden="true" />
                  <span>Key Format &amp; Plan Gate</span>
                </div>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
                  <li>
                    Keys use the prefix{" "}
                    <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-ink">
                      qrfast_live_
                    </code>{" "}
                    (24–80 URL-safe chars) and are shown once on creation.
                  </li>
                  <li>
                    Pass in HTTP header:{" "}
                    <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-ink">
                      Authorization: Bearer qrfast_live_...
                    </code>
                  </li>
                  <li>
                    Requires an active <strong>Pro</strong> or{" "}
                    <strong>Business</strong> plan; Free workspaces receive HTTP{" "}
                    <code className="font-mono text-ink">403</code>.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ShieldCheck className="h-4 w-4 text-action-green" aria-hidden="true" />
                  <span>Granular Scopes</span>
                </div>
                <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-muted">
                  <li className="flex items-start gap-2">
                    <ScopeBadge scope="read" />
                    <span>
                      Grants access to <code className="font-mono text-ink">GET</code>{" "}
                      REST endpoints and read-only MCP tools (audit bots, reporting).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ScopeBadge scope="write" />
                    <span>
                      Required to provision assets via{" "}
                      <code className="font-mono text-ink">POST /api/v1/assets</code>{" "}
                      or MCP <code className="font-mono text-ink">create_qr_asset</code>.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-3">HTTP Status</th>
                    <th className="px-4 py-3">Error Code</th>
                    <th className="px-4 py-3">Cause</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {AUTH_ERROR_CODES.map((err) => (
                    <tr key={err.code}>
                      <td className="px-4 py-2.5 font-mono font-semibold tabular-nums text-alert-red">
                        {err.status}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-ink">
                        {err.code}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-muted">
                        {err.when}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. MCP Server */}
          <section id="mcp-server" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="04 · MCP Server (/api/mcp)"
              title="Model Context Protocol Tools"
              description="Streamable HTTP JSON-RPC 2.0 server (MCP protocol 2025-03-26). Supports initialize, ping, tools/list, tools/call, and JSON-RPC batch arrays of 1–25 requests."
            />

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-xs">
              <span className="rounded bg-action-green px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                POST
              </span>
              <code className="font-mono font-semibold text-ink">
                https://qrfast.cc/api/mcp
              </code>
              <span className="text-ink-muted">
                · CORS enabled (<code className="font-mono">POST, DELETE, OPTIONS</code>;{" "}
                <code className="font-mono">GET</code> returns <code className="font-mono">405</code>)
              </span>
            </div>

            <div className="space-y-4">
              {MCP_TOOL_DOCS.map((tool) => (
                <article
                  key={tool.name}
                  className="overflow-hidden rounded-xl border border-border bg-surface"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas-muted px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Terminal className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                      <h3 className="font-mono text-sm font-semibold text-ink">
                        {tool.name}
                      </h3>
                      <ScopeBadge scope={tool.scope} />
                    </div>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {tool.hints}
                    </span>
                  </div>

                  <div className="space-y-4 p-4 sm:p-5">
                    <p className="text-sm leading-relaxed text-ink-muted">
                      {tool.description}
                    </p>

                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                            <th className="px-3 py-2">Input Parameter</th>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Constraints</th>
                            <th className="px-3 py-2">Description</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {tool.params.map((p) => (
                            <tr key={p.name}>
                              <td className="px-3 py-2 font-mono font-medium text-ink whitespace-nowrap">
                                {p.name}
                                {p.required ? (
                                  <span className="ml-1 text-alert-red">*</span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 font-mono text-utility-blue whitespace-nowrap">
                                {p.type}
                              </td>
                              <td className="px-3 py-2 font-mono text-ink-muted whitespace-nowrap">
                                {p.defaultOrConstraint}
                              </td>
                              <td className="px-3 py-2 text-ink-muted">
                                {p.description}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <CodePanel title="Example Tool Output" code={tool.exampleOutput} />
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* 5. REST API v1 */}
          <section id="rest-api" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="05 · REST API v1"
              title="Endpoints, Parameters & JSON Responses"
              description="Direct HTTP endpoints for ERPs, BI warehouses, and custom operational tooling. Responses include X-RateLimit-* headers."
            />

            <div className="space-y-5">
              {REST_ENDPOINT_DOCS.map((ep) => (
                <article
                  key={ep.id}
                  className="overflow-hidden rounded-xl border border-border bg-surface"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas-muted px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-xs font-bold text-white ${
                          ep.method === "POST" ? "bg-action-green" : "bg-utility-blue"
                        }`}
                      >
                        {ep.method}
                      </span>
                      <code className="font-mono text-sm font-semibold text-ink">
                        {ep.path}
                      </code>
                    </div>
                    <ScopeBadge scope={ep.scope} />
                  </div>

                  <div className="space-y-4 p-4 sm:p-5">
                    <p className="text-sm leading-relaxed text-ink-muted">
                      {ep.summary}
                    </p>

                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                            <th className="px-3 py-2">{ep.paramsLabel}</th>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Constraint</th>
                            <th className="px-3 py-2">Description</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {ep.params.map((p) => (
                            <tr key={p.name}>
                              <td className="px-3 py-2 font-mono font-medium text-ink whitespace-nowrap">
                                {p.name}
                                {p.required ? (
                                  <span className="ml-1 text-alert-red">*</span>
                                ) : null}
                              </td>
                              <td className="px-3 py-2 font-mono text-utility-blue whitespace-nowrap">
                                {p.type}
                              </td>
                              <td className="px-3 py-2 font-mono text-ink-muted whitespace-nowrap">
                                {p.defaultOrConstraint}
                              </td>
                              <td className="px-3 py-2 text-ink-muted">
                                {p.description}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                      <CodePanel title="cURL Request" code={ep.curlExample} />
                      <CodePanel
                        title={`JSON Response (${ep.responseStatus})`}
                        code={ep.responseExample}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {/* 6. Signed Webhooks */}
          <section id="webhooks" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="06 · Signed Webhooks"
              title="Real-Time Event Delivery & HMAC Verification"
              description="Transactional outbox triggers deliver signed JSON events whenever a frontline worker logs an inspection, reports a fault, or triggers duplicate-photo detection."
            />

            {/* Events */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {WEBHOOK_EVENTS.map((ev) => {
                const badgeClass =
                  ev.id === "inspection.failed"
                    ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                    : ev.id === "duplicate_photo.flagged"
                      ? "border-utility-blue/30 bg-utility-blue/10 text-utility-blue"
                      : "border-action-green/30 bg-action-green/10 text-action-green";
                return (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-border bg-surface p-4"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs font-semibold ${badgeClass}`}
                    >
                      <Webhook className="h-3 w-3" aria-hidden="true" />
                      {ev.label}
                    </span>
                    <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
                      {ev.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Headers & Signature Verification */}
            <div className="rounded-xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Verify{" "}
                    <code className="font-mono text-utility-blue">
                      X-FastCC-Signature: t=...,v1=...
                    </code>
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    Sign <code className="font-mono text-ink">{"${t}.${rawBody}"}</code>{" "}
                    with HMAC-SHA256 using your <code className="font-mono text-ink">whsec_...</code>{" "}
                    secret and reject timestamps older than <code className="font-mono text-ink">300s</code>.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-md border border-border bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setWebhookLang("node")}
                    className={`rounded px-2.5 py-1 text-xs font-semibold ${
                      webhookLang === "node"
                        ? "bg-surface text-ink shadow-none border border-border"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Node.js
                  </button>
                  <button
                    type="button"
                    onClick={() => setWebhookLang("python")}
                    className={`rounded px-2.5 py-1 text-xs font-semibold ${
                      webhookLang === "python"
                        ? "bg-surface text-ink shadow-none border border-border"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Python
                  </button>
                </div>
              </div>

              <div className="mt-3">
                <CodePanel
                  title={
                    webhookLang === "node"
                      ? "Node.js HMAC-SHA256 Verification"
                      : "Python HMAC-SHA256 Verification"
                  }
                  code={webhookVerifyCode}
                />
              </div>

              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-mono text-ink-muted">
                <span className="rounded border border-border bg-canvas px-2 py-1">
                  X-FastCC-Event
                </span>
                <span className="rounded border border-border bg-canvas px-2 py-1">
                  X-FastCC-Delivery-Id
                </span>
                <span className="rounded border border-border bg-canvas px-2 py-1">
                  X-FastCC-Idempotency-Key
                </span>
                <span className="rounded border border-border bg-canvas px-2 py-1">
                  X-FastCC-Timestamp
                </span>
                <span className="rounded border border-border bg-canvas px-2 py-1">
                  X-FastCC-Signature
                </span>
              </div>
            </div>

            {/* Retry Schedule & SSRF Policy */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface p-5">
                <h3 className="text-sm font-semibold text-ink">
                  Exponential Backoff &amp; Circuit Breaker
                </h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Up to 6 attempts per delivery with ±10% jitter before moving to
                  the dead-letter queue:
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums">
                  {WEBHOOK_BACKOFF_STEPS.map((step, index) => (
                    <span key={step} className="inline-flex items-center gap-1.5">
                      <span
                        className={`rounded border px-2 py-1 font-semibold ${
                          step === "dead_letter"
                            ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                            : "border-border bg-canvas text-ink"
                        }`}
                      >
                        {step}
                      </span>
                      {index < WEBHOOK_BACKOFF_STEPS.length - 1 ? (
                        <span className="text-ink-muted" aria-hidden="true">
                          →
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                  After <strong>5 consecutive failures</strong>, the endpoint
                  circuit breaker opens for <strong>15 minutes</strong>, routing
                  events to <code className="font-mono text-ink">dead_letter</code>{" "}
                  for 1-click replay in the Dashboard.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ShieldAlert className="h-4 w-4 text-alert-red" aria-hidden="true" />
                  <span>SSRF &amp; HTTPS Security Policy</span>
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-ink-muted">
                  <li>
                    • Production webhook URLs must use{" "}
                    <code className="font-mono text-ink">https://</code> (max 2048 chars, no embedded credentials).
                  </li>
                  <li>
                    • Blocks localhost, internal suffixes (<code className="font-mono">.local</code>,{" "}
                    <code className="font-mono">.internal</code>), private/loopback/CGNAT/link-local/metadata IPs, and DNS-rebinding at socket dial time.
                  </li>
                  <li>
                    • HTTP <code className="font-mono text-ink">3xx</code> redirects are never followed and fail immediately.
                  </li>
                  <li>
                    • Strict <code className="font-mono text-ink">5,000ms</code> request timeout and{" "}
                    <code className="font-mono text-ink">16 KB</code> response body cap.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* 7. Rate Limits & Plans */}
          <section id="rate-limits" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="07 · Rate Limits & Plans"
              title="Workspace Quotas & Rate-Limit Headers"
              description="Rate limits apply per workspace over a 60-second fixed window and return X-RateLimit-Limit, X-RateLimit-Remaining, and X-RateLimit-Reset on every response."
            />

            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">API &amp; MCP</th>
                    <th className="px-4 py-3">Rate Limit</th>
                    <th className="px-4 py-3">API Keys</th>
                    <th className="px-4 py-3">Webhooks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {PLAN_RATE_LIMIT_ROWS.map((spec) => (
                    <tr
                      key={spec.id}
                      className={
                        spec.id === "pro" ? "bg-action-green/[0.03]" : undefined
                      }
                    >
                      <td className="px-4 py-3 font-semibold text-ink">
                        {spec.name}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink">
                        ₹{spec.priceInr.toLocaleString("en-IN")}/mo
                      </td>
                      <td className="px-4 py-3">
                        {spec.apiAccess ? (
                          <span className="font-semibold text-action-green">
                            Included
                          </span>
                        ) : (
                          <span className="text-ink-muted">Not included</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink">
                        {spec.apiRateLimitPerMin > 0
                          ? `${spec.apiRateLimitPerMin} req/min`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink">
                        {spec.maxApiKeys > 0 ? spec.maxApiKeys : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-ink">
                        {spec.maxWebhookEndpoints > 0
                          ? spec.maxWebhookEndpoints
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
              <p className="text-xs text-ink-muted sm:text-sm">
                Ready to connect Claude, Cursor, or n8n? Generate your{" "}
                <code className="font-mono text-ink">qrfast_live_</code> API key
                in the Dashboard.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                >
                  <span>Generate API Key</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/pricing"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
                >
                  <span>View Pricing</span>
                </Link>
              </div>
            </div>
          </section>

          {/* 8. For LLMs & AI Agents */}
          <section id="for-llms" className="scroll-mt-20 space-y-4">
            <SectionHeading
              eyebrow="08 · For LLMs & AI Agents"
              title="Machine-Readable Discovery Endpoints"
              description="Point coding assistants, ChatGPT Actions, or custom AI agents directly at our canonical plain-text and OpenAPI 3.1.0 endpoints."
            />

            <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas">
                  <Bot className="h-5 w-5 text-action-green" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-ink">
                    Canonical Agent Discovery Files
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Public, unauthenticated, and crawler-friendly endpoints
                    describing every FastCC QR schema, tool, and error code.
                  </p>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {[
                      {
                        title: "llms.txt",
                        url: "https://qrfast.cc/llms.txt",
                        href: "/llms.txt",
                        desc: "Concise llmstxt.org index",
                      },
                      {
                        title: "llms-full.txt",
                        url: "https://qrfast.cc/llms-full.txt",
                        href: "/llms-full.txt",
                        desc: "Full self-contained spec",
                      },
                      {
                        title: "openapi.json",
                        url: "https://qrfast.cc/openapi.json",
                        href: "/openapi.json",
                        desc: "OpenAPI 3.1.0 REST schema",
                      },
                    ].map((file) => (
                      <div
                        key={file.title}
                        className="flex flex-col justify-between rounded-lg border border-border bg-canvas p-3"
                      >
                        <div>
                          <a
                            href={file.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-utility-blue hover:underline"
                          >
                            <span>/{file.title}</span>
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </a>
                          <p className="mt-1 text-[11px] text-ink-muted">
                            {file.desc}
                          </p>
                        </div>
                        <div className="mt-2.5">
                          <CopyButton value={file.url} label="Copy URL" />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4">
                    <CodePanel
                      title="Prompt Snippet for Coding Agents"
                      code={AGENT_DISCOVERY_PROMPT}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
