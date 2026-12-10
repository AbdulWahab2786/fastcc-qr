"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileJson,
  FileText,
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
  AGENT_DISCOVERY_FILES,
  ALL_SECTION_IDS,
  AUTH_ERROR_CODES,
  CAPABILITY_CARDS,
  MCP_TOOL_DOCS,
  PLAN_RATE_LIMIT_ROWS,
  QUICKSTART_TABS,
  REST_ENDPOINT_DOCS,
  SIDEBAR_GUIDES,
  SIDEBAR_REFERENCE,
  WEBHOOK_BACKOFF_STEPS,
  WEBHOOK_EVENT_DESCRIPTIONS,
  WEBHOOK_VERIFY_NODE_SNIPPET,
  WEBHOOK_VERIFY_PYTHON_SNIPPET,
  type DocsSectionId,
  type QuickstartTabId,
} from "@/components/docs/docs-data";

interface DocsClientProps {
  llmsFullMarkdown: string;
}

function CopyIconButton({
  value,
  label = "Copy",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label}
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
        copied
          ? "text-action-green"
          : "text-ink-muted hover:bg-canvas-muted hover:text-ink"
      }`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}

function CopyLlmMarkdownButton({ markdown }: { markdown: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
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
      <span>{copied ? "Copied" : "Copy Markdown for LLM"}</span>
    </button>
  );
}

function CodeFigure({
  label,
  code,
}: {
  label: string;
  code: string;
}) {
  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex h-9 items-center justify-between border-b border-border bg-canvas px-3.5">
        <span className="font-mono text-[11px] font-medium text-ink-muted">
          {label}
        </span>
        <CopyIconButton value={code} />
      </div>
      <pre className="overflow-x-auto bg-surface p-4 font-mono text-[12.5px] leading-[1.7] text-ink">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

function ScopePill({ scope }: { scope: "read" | "write" }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${
        scope === "write"
          ? "border-action-green/30 bg-action-green/10 text-action-green"
          : "border-utility-blue/30 bg-utility-blue/10 text-utility-blue"
      }`}
    >
      {scope}
    </span>
  );
}

const COMPAT_LOGOS = [
  { name: "Claude", icon: ClaudeIcon },
  { name: "Cursor", icon: CursorIcon },
  { name: "Windsurf", icon: WindsurfIcon },
  { name: "ChatGPT / OpenAPI", icon: OpenApiChatGptIcon },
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
  const [openToolExamples, setOpenToolExamples] = useState<Record<string, boolean>>({});
  const [openEndpointResponses, setOpenEndpointResponses] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const elements = ALL_SECTION_IDS.map((id) =>
      document.getElementById(id),
    ).filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveSection(visible[0].target.id as DocsSectionId);
        }
      },
      { rootMargin: "-88px 0px -65% 0px", threshold: 0 },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const currentQuickstart =
    QUICKSTART_TABS.find((t) => t.id === quickstartTab) ?? QUICKSTART_TABS[0];

  const webhookVerifyCode =
    webhookLang === "node"
      ? WEBHOOK_VERIFY_NODE_SNIPPET
      : WEBHOOK_VERIFY_PYTHON_SNIPPET;

  function toggleToolExample(name: string) {
    setOpenToolExamples((prev) => ({ ...prev, [name]: !prev[name] }));
  }

  function toggleEndpointResponse(id: string) {
    setOpenEndpointResponses((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Mobile Section Strip */}
      <nav
        aria-label="Documentation sections"
        className="mb-6 flex gap-1.5 overflow-x-auto border-b border-border pb-3 md:hidden"
      >
        {[...SIDEBAR_GUIDES, ...SIDEBAR_REFERENCE].map((item) => {
          const active = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setActiveSection(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-canvas-muted text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>

      <div className="grid grid-cols-1 gap-10 md:grid-cols-[200px_minmax(0,1fr)] md:gap-12">
        {/* Clean Unboxed Left Sidebar */}
        <aside className="hidden md:block">
          <nav
            aria-label="API and MCP navigation"
            className="sticky top-20 space-y-6"
          >
            <ul className="space-y-0.5">
              {SIDEBAR_GUIDES.map((item) => {
                const active = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      onClick={() => setActiveSection(item.id)}
                      className={`block rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                        active
                          ? "bg-canvas-muted font-medium text-ink"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>

            <div>
              <p className="px-2.5 pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Reference
              </p>
              <ul className="space-y-0.5">
                {SIDEBAR_REFERENCE.map((item) => {
                  const active = activeSection === item.id;
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        onClick={() => setActiveSection(item.id)}
                        className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                          active
                            ? "bg-canvas-muted font-medium text-ink"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <span>{item.label}</span>
                        {typeof item.count === "number" ? (
                          <span className="font-mono text-xs tabular-nums text-ink-muted">
                            {item.count}
                          </span>
                        ) : null}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="px-2.5 pb-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                For agents
              </p>
              <ul className="space-y-0.5">
                {AGENT_DISCOVERY_FILES.map((file) => (
                  <li key={file.path}>
                    <a
                      href={file.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-md px-2.5 py-1.5 font-mono text-xs text-ink-muted transition-colors hover:text-ink"
                    >
                      <span>{file.path.replace("/", "")}</span>
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </aside>

        {/* Main Content Column */}
        <main className="min-w-0">
          {/* 1. Open, Calm Hero */}
          <section id="overview" className="scroll-mt-20">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                REST API and MCP
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <CopyLlmMarkdownButton markdown={llmsFullMarkdown} />
                <a
                  href="/llms.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
                >
                  <FileText className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  <span>llms.txt</span>
                  <ArrowUpRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                </a>
                <a
                  href="/openapi.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
                >
                  <FileJson className="h-3.5 w-3.5 text-utility-blue" aria-hidden="true" />
                  <span>OpenAPI JSON</span>
                  <ArrowUpRight className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="mt-4 max-w-2xl">
              <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                FastCC QR API &amp; MCP Documentation
              </h1>
              <p className="mt-3 text-[16px] leading-7 text-ink-muted">
                Everything your dashboard does, from code or an AI assistant.
                List machine QR codes, read frontline inspection logs, spot
                reused photos, and get instant alerts—with the exact same plan
                limits and checks as the dashboard.
              </p>
            </div>

            {/* 2 Clean Base URL Cards */}
            <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">REST API</span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    JSON in and out
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-sm font-medium text-ink">
                    https://qrfast.cc/api/v1
                  </code>
                  <CopyIconButton value="https://qrfast.cc/api/v1" label="Copy" />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">MCP server</span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Streamable HTTP
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-sm font-medium text-ink">
                    https://qrfast.cc/api/mcp
                  </code>
                  <CopyIconButton value="https://qrfast.cc/api/mcp" label="Copy" />
                </div>
              </div>
            </div>

            {/* Subtle Compatible With Strip */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Works with
              </span>
              {COMPAT_LOGOS.map(({ name, icon: Icon }) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1 text-xs font-medium text-ink"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{name}</span>
                </span>
              ))}
            </div>
          </section>

          {/* 1b. In-App AI QR Batch Agent */}
          <section
            id="ai-agent"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-action-green">
              Built-in Agent
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              AI QR Batch Agent (/agent)
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Managers don&apos;t need to build tens or hundreds of QRs one by
              one. The AI QR Agent interviews you to resolve missing details,
              expands SOP archetypes into draft QRs, and gates publishing behind
              a per-QR approval queue (QR 1, QR 2…).
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-[11px] font-semibold uppercase text-utility-blue">
                  01 · Clarify
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  Requirement Q&amp;A
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Clarifies asset counts, naming ranges, folders, schedules,
                  WhatsApp escalation, and worker languages without burning AI
                  batch quota.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-[11px] font-semibold uppercase text-action-green">
                  02 · Review SOPs
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  Per-QR Approval Gate
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Inspect QR 1, QR 2… SOP steps, checklist items, and label
                  preview. Approve, edit inline, or ask the Agent to revise one
                  QR or a whole group.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface p-4">
                <p className="font-mono text-[11px] font-semibold uppercase text-ink">
                  03 · Publish
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  Chunked Commit &amp; Print
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Only approved QRs are saved to Supabase in 20-row chunks and
                  ready for A4 sticker PDF printing.
                </p>
              </div>
            </div>
          </section>

          {/* 2. 3-Step Quickstart Timeline */}
          <section id="quickstart" className="mt-14 scroll-mt-20">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              Start in 3 steps
            </h2>

            <ol className="relative mt-6 space-y-8">
              <div
                aria-hidden="true"
                className="absolute top-3 bottom-3 left-4 w-px bg-border"
              />

              {/* Step 1 */}
              <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-4">
                <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-white">
                  1
                </span>
                <div className="pt-1">
                  <h3 className="text-sm font-semibold text-ink">
                    Create an API key
                  </h3>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
                    Open your{" "}
                    <Link
                      href="/dashboard"
                      className="font-medium text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
                    >
                      Dashboard
                    </Link>{" "}
                    and click <strong>New Key</strong> under Agent Ops. Keys
                    start with{" "}
                    <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                      qrfast_live_
                    </code>{" "}
                    and are shown once. Pick <strong>Read Only</strong> for
                    reporting, or <strong>Read &amp; Write</strong> if you also
                    want to create QR codes.
                  </p>
                </div>
              </li>

              {/* Step 2 */}
              <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-4">
                <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-white">
                  2
                </span>
                <div className="min-w-0 space-y-3 pt-1">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Make a request
                    </h3>
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
                      Send your key in the{" "}
                      <code className="rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                        Authorization: Bearer
                      </code>{" "}
                      header. Here is how to check your workspace health:
                    </p>
                  </div>
                  <CodeFigure
                    label="Terminal"
                    code={`curl -sS "https://qrfast.cc/api/v1/health" \\\n  -H "Authorization: Bearer qrfast_live_YOUR_API_KEY"`}
                  />
                </div>
              </li>

              {/* Step 3 */}
              <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-4">
                <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-ink font-mono text-xs font-semibold text-white">
                  3
                </span>
                <div className="min-w-0 space-y-3 pt-1">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Or connect an AI assistant or n8n
                    </h3>
                    <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-muted">
                      Paste one config into Claude, Cursor, or Windsurf to ask
                      plain questions like{" "}
                      <em>&ldquo;Which machines failed inspection today?&rdquo;</em>
                    </p>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-border bg-surface">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-canvas px-3 py-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {QUICKSTART_TABS.map((tab) => {
                          const active = tab.id === quickstartTab;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setQuickstartTab(tab.id)}
                              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
                      <CopyIconButton value={currentQuickstart.code} />
                    </div>
                    <div className="border-b border-border bg-canvas-muted/50 px-3.5 py-1.5 font-mono text-[11px] text-ink-muted">
                      {currentQuickstart.titleBar}
                    </div>
                    <pre className="overflow-x-auto bg-surface p-4 font-mono text-[12.5px] leading-[1.7] text-ink">
                      <code>{currentQuickstart.code}</code>
                    </pre>
                  </div>
                </div>
              </li>
            </ol>
          </section>

          {/* 3. What You Can Do Directory Grid */}
          <section className="mt-14">
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              What you can do
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CAPABILITY_CARDS.map((card) => (
                <a
                  key={card.targetId}
                  href={`#${card.targetId}`}
                  className="group rounded-xl border border-border bg-surface p-4 transition-colors hover:border-ink/30"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {card.title}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-ink-muted group-hover:text-ink">
                      <span>{card.count}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                    {card.summary}
                  </p>
                </a>
              ))}
            </div>
          </section>

          {/* 4. Authentication */}
          <section
            id="authentication"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Authentication
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              Keys, scopes, and errors
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Every request needs an active <strong>Pro</strong> or{" "}
              <strong>Business</strong> workspace and a Bearer token in the{" "}
              <code className="font-mono text-ink">Authorization</code> header.
              Choose <ScopePill scope="read" /> for view-only access, or{" "}
              <ScopePill scope="write" /> to also create new QR codes.
            </p>

            <div className="mt-5 overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas text-xs font-medium text-ink-muted">
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">What it means</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {AUTH_ERROR_CODES.map((row) => (
                    <tr key={row.code}>
                      <td className="px-4 py-2.5 font-mono font-semibold tabular-nums text-alert-red">
                        {row.status}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-ink">
                        {row.code}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-ink-muted sm:text-sm">
                        {row.meaning}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. MCP Tools */}
          <section
            id="mcp-server"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  MCP server · /api/mcp
                </span>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
                  5 tools for AI assistants
                </h2>
              </div>
              <span className="font-mono text-xs text-ink-muted">
                POST JSON-RPC 2.0 · MCP 2025-03-26
              </span>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Connect any MCP-compatible assistant to{" "}
              <code className="font-mono text-ink">https://qrfast.cc/api/mcp</code>
              . Below are the 5 tools your assistant can run.
            </p>

            <div className="mt-5 space-y-3">
              {MCP_TOOL_DOCS.map((tool) => {
                const isOpen = Boolean(openToolExamples[tool.name]);
                return (
                  <article
                    key={tool.name}
                    className="rounded-xl border border-border bg-surface p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <code className="font-mono text-sm font-semibold text-ink">
                          {tool.name}
                        </code>
                        <ScopePill scope={tool.scope} />
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleToolExample(tool.name)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{isOpen ? "Hide example" : "Example output"}</span>
                      </button>
                    </div>

                    <p className="mt-1.5 text-sm text-ink-muted">
                      {tool.summary}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {tool.params.map((p) => (
                        <span
                          key={p.name}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas px-2 py-1 text-xs"
                        >
                          <code className="font-mono font-medium text-ink">
                            {p.name}
                            {p.required ? (
                              <span className="text-alert-red">*</span>
                            ) : null}
                          </code>
                          <span className="text-ink-muted">· {p.note}</span>
                        </span>
                      ))}
                    </div>

                    {isOpen ? (
                      <div className="mt-3">
                        <CodeFigure
                          label={`${tool.name} output`}
                          code={tool.exampleOutput}
                        />
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>

          {/* 6. REST API v1 */}
          <section
            id="rest-api"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              REST API v1
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              Endpoints
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Standard JSON endpoints for scripts, ERPs, and BI tools. See{" "}
              <a
                href="/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-ink underline decoration-border underline-offset-4 hover:decoration-ink"
              >
                openapi.json
              </a>{" "}
              for the full machine schema.
            </p>

            <div className="mt-5 space-y-4">
              {REST_ENDPOINT_DOCS.map((ep) => {
                const isRespOpen = Boolean(openEndpointResponses[ep.id]);
                return (
                  <article
                    key={ep.id}
                    className="rounded-xl border border-border bg-surface p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold text-white ${
                            ep.method === "POST"
                              ? "bg-action-green"
                              : "bg-utility-blue"
                          }`}
                        >
                          {ep.method}
                        </span>
                        <code className="font-mono text-sm font-semibold text-ink">
                          {ep.path}
                        </code>
                        <ScopePill scope={ep.scope} />
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleEndpointResponse(ep.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
                      >
                        {isRespOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isRespOpen
                            ? "Hide response"
                            : `Sample ${ep.responseStatus}`}
                        </span>
                      </button>
                    </div>

                    <p className="mt-2 text-sm text-ink-muted">{ep.summary}</p>

                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div className="space-y-2">
                        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          {ep.method === "POST" ? "Body fields" : "Query params"}
                        </p>
                        <ul className="divide-y divide-border rounded-lg border border-border bg-canvas">
                          {ep.params.map((p) => (
                            <li
                              key={p.name}
                              className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-1.5">
                                <code className="font-mono font-medium text-ink">
                                  {p.name}
                                  {p.required ? (
                                    <span className="text-alert-red">*</span>
                                  ) : null}
                                </code>
                                <span className="font-mono text-[11px] text-utility-blue">
                                  {p.type}
                                </span>
                              </div>
                              <span className="text-ink-muted">{p.note}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-3">
                        <CodeFigure label="Request" code={ep.curlExample} />
                        {isRespOpen ? (
                          <CodeFigure
                            label={`Response (${ep.responseStatus})`}
                            code={ep.responseExample}
                          />
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 7. Signed Webhooks */}
          <section
            id="webhooks"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Webhooks
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              Real-time alerts
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Add an HTTPS URL in your Dashboard to receive a signed JSON POST
              whenever a worker submits an inspection.
            </p>

            {/* 3 Event Cards */}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {WEBHOOK_EVENT_DESCRIPTIONS.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-border bg-surface p-4"
                >
                  <code
                    className={`font-mono text-xs font-semibold ${
                      ev.id === "inspection.failed"
                        ? "text-alert-red"
                        : ev.id === "duplicate_photo.flagged"
                          ? "text-utility-blue"
                          : "text-action-green"
                    }`}
                  >
                    {ev.id}
                  </code>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    {ev.summary}
                  </p>
                </div>
              ))}
            </div>

            {/* Verify Signature */}
            <div className="mt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    Verify the{" "}
                    <code className="font-mono text-utility-blue">
                      X-FastCC-Signature
                    </code>{" "}
                    header
                  </h3>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Every delivery is signed with your{" "}
                    <code className="font-mono text-ink">whsec_...</code> secret
                    (<code className="font-mono text-ink">t=...,v1=...</code>)
                    and expires after 5 minutes (300s).
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => setWebhookLang("node")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      webhookLang === "node"
                        ? "bg-canvas-muted text-ink"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Node.js
                  </button>
                  <button
                    type="button"
                    onClick={() => setWebhookLang("python")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      webhookLang === "python"
                        ? "bg-canvas-muted text-ink"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Python
                  </button>
                </div>
              </div>

              <CodeFigure
                label={
                  webhookLang === "node"
                    ? "Node.js verification"
                    : "Python verification"
                }
                code={webhookVerifyCode}
              />
            </div>

            {/* Retries & Security (Plain English) */}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold text-ink">
                  Automatic retries
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  If your endpoint fails or times out (5s limit), we retry up to
                  6 times, then move the event to your Dashboard&apos;s
                  dead-letter queue for 1-click replay. After 5 failures in a
                  row, delivery pauses for 15 minutes.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-1 font-mono text-[11px] tabular-nums">
                  {WEBHOOK_BACKOFF_STEPS.map((step, i) => (
                    <span key={step} className="inline-flex items-center gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          step === "dead_letter"
                            ? "border-alert-red/30 bg-alert-red/10 text-alert-red"
                            : "border-border bg-canvas text-ink"
                        }`}
                      >
                        {step}
                      </span>
                      {i < WEBHOOK_BACKOFF_STEPS.length - 1 ? (
                        <span className="text-ink-muted">→</span>
                      ) : null}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold text-ink">
                  Endpoint rules
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-ink-muted">
                  <li>• Must use <code className="font-mono text-ink">https://</code> in production.</li>
                  <li>• Localhost, private IPs, and self-links are blocked.</li>
                  <li>• Redirects (<code className="font-mono text-ink">3xx</code>) are rejected—point to the final URL.</li>
                  <li>• Return any <code className="font-mono text-ink">2xx</code> status within 5 seconds.</li>
                </ul>
              </div>
            </div>
          </section>

          {/* 8. Rate Limits & Plans */}
          <section
            id="rate-limits"
            className="mt-14 scroll-mt-20 border-t border-border pt-10"
          >
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Plans &amp; limits
            </span>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              Rate limits by plan
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
              Every response includes{" "}
              <code className="font-mono text-ink">X-RateLimit-Limit</code>,{" "}
              <code className="font-mono text-ink">X-RateLimit-Remaining</code>,
              and <code className="font-mono text-ink">X-RateLimit-Reset</code>.
            </p>

            <div className="mt-5 overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas text-xs font-medium text-ink-muted">
                    <th className="px-4 py-2.5">Plan</th>
                    <th className="px-4 py-2.5">Price</th>
                    <th className="px-4 py-2.5">AI Agent Batch</th>
                    <th className="px-4 py-2.5">Speed limit</th>
                    <th className="px-4 py-2.5">API keys</th>
                    <th className="px-4 py-2.5">Webhooks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {PLAN_RATE_LIMIT_ROWS.map((spec) => (
                    <tr key={spec.id}>
                      <td className="px-4 py-2.5 font-semibold text-ink">
                        {spec.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink">
                        ₹{spec.priceInr.toLocaleString("en-IN")}/mo
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink">
                        {spec.aiAgentMaxBatchQrs} QRs/batch
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink">
                        {spec.apiRateLimitPerMin > 0
                          ? `${spec.apiRateLimitPerMin} req/min`
                          : "Not included"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink">
                        {spec.maxApiKeys > 0 ? spec.maxApiKeys : "—"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-ink">
                        {spec.maxWebhookEndpoints > 0
                          ? spec.maxWebhookEndpoints
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 9. For Agents Reading This (MailCheap style) */}
          <section id="for-llms" className="mt-14 scroll-mt-20">
            <div className="rounded-xl border border-border bg-surface p-5">
              <h2 className="text-sm font-semibold text-ink">
                For agents reading this
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Point your coding assistant or agent directly at these files:
              </p>

              <ul className="mt-4 space-y-2.5">
                {AGENT_DISCOVERY_FILES.map((file) => (
                  <li
                    key={file.path}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <a
                        href={file.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-xs font-semibold text-utility-blue hover:underline"
                      >
                        {file.path}
                      </a>
                      <span className="ml-2 text-xs text-ink-muted">
                        — {file.description}
                      </span>
                    </div>
                    <CopyIconButton value={file.url} label="Copy URL" />
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Compact Bottom CTA */}
          <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-5">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Ready to connect your shop floor?
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Generate your first API key in the Dashboard, or compare plans.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              >
                <span>Generate API Key</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing"
                className="inline-flex items-center rounded-lg border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
              >
                See pricing
              </Link>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
