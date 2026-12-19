"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

type CompetitorKey = "sopx" | "uniqode" | "clappia";

interface SavingsStat {
  id: CompetitorKey;
  focus: string;
  competitor: string;
  sublabel: string;
}

const SAVINGS_STATS: SavingsStat[] = [
  {
    id: "sopx",
    focus: "SOP pricing",
    competitor: "SOPX",
    sublabel: "Standard US$199/month billed annually",
  },
  {
    id: "uniqode",
    focus: "QR labels",
    competitor: "Uniqode",
    sublabel: "Compare QR uses",
  },
  {
    id: "clappia",
    focus: "Guest access",
    competitor: "Clappia",
    sublabel: "Guest browser or QR submission with Link Sharing",
  },
];

interface ComparisonRow {
  feature: string;
  fastcc: string;
  clappia: string;
  sopx: string;
  uniqode: string;
  fastccIncluded?: boolean;
}

const COMPARISON_ROWS: ComparisonRow[] = [
  {
    feature: "Pricing",
    fastcc: "Free or one-time 30-day passes",
    clappia: "Guest submissions do not require a paid seat per guest",
    sopx: "Standard US$199/month billed annually",
    uniqode: "Plans vary by QR product",
  },
  {
    feature: "Worker access",
    fastcc: "Browser, optional staff PIN",
    clappia: "Guest browser submissions via link or QR with Link Sharing enabled",
    sopx: "Browser access and public SOP links",
    uniqode: "QR links to online destinations",
  },
  {
    feature: "Typical use",
    fastcc: "Equipment inspections and supervisor review",
    clappia: "Public forms and app workflows",
    sopx: "Procedure creation and training",
    uniqode: "Campaign tracking and forms",
    fastccIncluded: true,
  },
];

export function SavingsComparison() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SAVINGS_STATS.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeCompetitor = SAVINGS_STATS[activeIndex]?.id;

  return (
    <section
      aria-labelledby="compare-heading"
      className="border-t border-border py-16 sm:py-20"
    >
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-action-green">
            Compare features
          </span>
          <h2
            id="compare-heading"
            className="mt-1.5 text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
          >
            Compare QR inspection workflows
          </h2>
          <p className="mt-2 text-sm text-ink-muted sm:text-base">
            FastCC QR offers a free plan and one-time 30-day passes. Compare access settings and limits before choosing a plan.
          </p>
        </div>

        <Link
          href="/pricing"
          className="inline-flex w-fit shrink-0 items-center gap-1.5 text-sm font-semibold text-utility-blue transition-opacity hover:opacity-80"
        >
          See full pricing
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Highlighted comparisons */}
      <div
        className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {SAVINGS_STATS.map((stat, idx) => {
          const isHighlighted = idx === activeIndex;
          return (
            <button
              key={stat.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`group rounded-xl border p-5 text-left transition-all duration-300 ${
                isHighlighted
                  ? "-translate-y-0.5 border-action-green bg-action-green/5 shadow-[0_2px_8px_rgba(22,163,74,0.08)]"
                  : "border-border bg-surface hover:border-action-green/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-2xl font-bold tracking-tight text-action-green sm:text-3xl">
                  {stat.focus}
                </span>
                <span
                  className={`h-2 w-2 rounded-full transition-colors duration-300 ${
                    isHighlighted ? "bg-action-green" : "bg-border"
                  }`}
                />
              </div>
              <p className="mt-2 text-sm font-semibold text-ink">
                {stat.competitor}
              </p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted">
                {stat.sublabel}
              </p>
            </button>
          );
        })}
      </div>

      {/* Side-by-Side Comparison Table */}
      <div className="mt-8 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-canvas-muted/60">
                <th
                  scope="col"
                  className="w-[26%] px-5 py-4 text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Capability
                </th>
                <th
                  scope="col"
                  className="w-[20%] border-x border-action-green/25 bg-action-green/10 px-5 py-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">
                      FastCC QR
                    </span>
                    <span className="rounded bg-action-green px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-white">
                      Free plan
                    </span>
                  </div>
                </th>
                <th
                  scope="col"
                  className={`w-[18%] px-5 py-4 text-sm font-semibold transition-colors duration-300 ${
                    activeCompetitor === "clappia"
                      ? "bg-canvas text-ink"
                      : "text-ink-muted"
                  }`}
                >
                  <Link className="underline" href="/compare/clappia">Clappia</Link>
                </th>
                <th
                  scope="col"
                  className={`w-[18%] px-5 py-4 text-sm font-semibold transition-colors duration-300 ${
                    activeCompetitor === "sopx"
                      ? "bg-canvas text-ink"
                      : "text-ink-muted"
                  }`}
                >
                  <Link className="underline" href="/compare/sopx">SOPX</Link>
                </th>
                <th
                  scope="col"
                  className={`w-[18%] px-5 py-4 text-sm font-semibold transition-colors duration-300 ${
                    activeCompetitor === "uniqode"
                      ? "bg-canvas text-ink"
                      : "text-ink-muted"
                  }`}
                >
                  <Link className="underline" href="/compare/uniqode">Uniqode</Link>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="transition-colors hover:bg-canvas/50">
                  <th
                    scope="row"
                    className="px-5 py-4 font-medium text-ink"
                  >
                    {row.feature}
                  </th>
                  <td className="border-x border-action-green/25 bg-action-green/5 px-5 py-4 font-semibold text-ink">
                    <span className="inline-flex items-center gap-1.5">
                      {row.fastccIncluded ? (
                        <Check className="h-4 w-4 shrink-0 text-action-green" />
                      ) : null}
                      <span>{row.fastcc}</span>
                    </span>
                  </td>
                  <td
                    className={`px-5 py-4 text-xs transition-colors duration-300 sm:text-sm ${
                      activeCompetitor === "clappia"
                        ? "bg-canvas/70 text-ink"
                        : "text-ink-muted"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {row.clappia}
                    </span>
                  </td>
                  <td
                    className={`px-5 py-4 text-xs transition-colors duration-300 sm:text-sm ${
                      activeCompetitor === "sopx"
                        ? "bg-canvas/70 text-ink"
                        : "text-ink-muted"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {row.sopx}
                    </span>
                  </td>
                  <td
                    className={`px-5 py-4 text-xs transition-colors duration-300 sm:text-sm ${
                      activeCompetitor === "uniqode"
                        ? "bg-canvas/70 text-ink"
                        : "text-ink-muted"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {row.uniqode}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
