"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  HelpCircle,
  Loader2,
  Minus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  FREE_AI_SOP_LIMIT,
  FREE_QR_LIMIT,
  PLAN_SPECS,
  PRO_AI_SOP_LIMIT,
  type PaidPlanTier,
} from "@/lib/billing/constants";
import type { PlanTier } from "@/types/database";
import { trackEvent } from "@/components/AnalyticsProvider";

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    email?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, callback: (resp: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

interface PricingClientProps {
  isAuthenticated: boolean;
  currentPlan: PlanTier;
  userEmail: string;
}

let razorpayScriptPromise: Promise<boolean> | null = null;

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise<boolean>((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => {
        razorpayScriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }

  return razorpayScriptPromise;
}

function formatInrPrice(priceInr: number): string {
  return `₹${priceInr.toLocaleString("en-IN")}`;
}

const FREE_QR_CAP = PLAN_SPECS.free.qrLimit ?? FREE_QR_LIMIT;
const FREE_AI_CAP = PLAN_SPECS.free.aiSopLimit ?? FREE_AI_SOP_LIMIT;
const PRO_AI_CAP = PLAN_SPECS.pro.aiSopLimit ?? PRO_AI_SOP_LIMIT;

const TIERS: {
  id: PlanTier;
  name: string;
  price: string;
  period: string;
  tagline: string;
  badge?: string;
  features: string[];
}[] = [
  {
    id: PLAN_SPECS.free.id,
    name: PLAN_SPECS.free.name,
    price: formatInrPrice(PLAN_SPECS.free.priceInr),
    period: "forever",
    tagline: "Zero-friction start for small workshops, kitchens, and pilot trials.",
    features: [
      `Up to ${FREE_QR_CAP} permanent QR codes (${FREE_AI_CAP} AI Agent batch / SOP trial)`,
      "Photo watermark where location is available & duplicate checks",
      "4-digit Staff PIN lock, digital signatures & 5-language view (EN, HI, TE, MR, TA)",
      "1-click industry templates & WhatsApp Faulty alerts",
      "Single-QR Studio print & Audit PDF preview (latest 5 logs, with watermark)",
    ],
  },
  {
    id: PLAN_SPECS.pro.id,
    name: PLAN_SPECS.pro.name,
    price: formatInrPrice(PLAN_SPECS.pro.priceInr),
    period: "/ 30-day pass",
    tagline: "For active SMB shop floors, cloud kitchens, and QA audit teams.",
    badge: "Most Popular",
    features: [
      `Unlimited QR codes & scans (${PRO_AI_CAP} AI Agent / SOP runs including prior usage)`,
      `AI QR Batch Agent (up to ${PLAN_SPECS.pro.aiAgentMaxBatchQrs} QRs/batch with per-QR SOP approval)`,
      "Unbranded A4 bulk sticker sheets, Full Audit PDFs & CSV export",
      "Native MCP Server, 5 scoped API keys & 5 real-time webhooks (60 req/min)",
      "4-digit Staff PIN lock, duplicate-photo alerts & site folders",
      "Custom company logo, qrfast.cc footer removal & overdue schedules",
    ],
  },
  {
    id: PLAN_SPECS.business.id,
    name: PLAN_SPECS.business.name,
    price: formatInrPrice(PLAN_SPECS.business.priceInr),
    period: "/ 30-day pass",
    tagline: "Built for multi-site plants, warehouses, and high-volume rollouts.",
    features: [
      `Unlimited QR codes, scans & AI Agent runs (up to ${PLAN_SPECS.business.aiAgentMaxBatchQrs} QRs/batch)`,
      "CSV Bulk QR Generator (import 50–100+ machines at once)",
      "Native MCP Server, 20 scoped API keys & 20 real-time webhooks (240 req/min)",
      "Multi-site / Branch folders, Staff PIN lock & duplicate-photo alerts",
      "Unbranded Audit PDFs, CSV logs, custom logo & priority onboarding",
    ],
  },
];

type MatrixCell = string | boolean;

const COMPARISON_MATRIX: {
  feature: string;
  free: MatrixCell;
  pro: MatrixCell;
  business: MatrixCell;
}[] = [
  {
    feature: "Permanent Operational QR Codes",
    free: `Up to ${FREE_QR_CAP}`,
    pro: "Unlimited",
    business: "Unlimited",
  },
  {
    feature: "AI QR Batch Agent (Clarify + Per-QR SOP Approval)",
    free: `Up to ${PLAN_SPECS.free.aiAgentMaxBatchQrs} QRs (${FREE_AI_CAP} trial)`,
    pro: `Up to ${PLAN_SPECS.pro.aiAgentMaxBatchQrs} QRs / batch (${PRO_AI_CAP} including prior usage)`,
    business: `Up to ${PLAN_SPECS.business.aiAgentMaxBatchQrs} QRs / batch (Unlimited)`,
  },
  {
    feature: "AI Video-to-SOP & Paper-to-Form",
    free: `${FREE_AI_CAP} trial`,
    pro: `${PRO_AI_CAP} including prior usage`,
    business: "Unlimited",
  },
  {
    feature: "Camera request + optional GPS watermark",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "Worker Digital Signatures",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "5-Language Worker View (EN, हिन्दी, తెలుగు, मराठी, தமிழ்)",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "1-Click Industry Templates & WhatsApp Faulty Alerts",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "A4 Bulk Sticker Print (8 / 12 / 16 per page)",
    free: false,
    pro: "Unbranded (No watermark)",
    business: "Unbranded (No watermark)",
  },
  {
    feature: "Inspection PDF & CSV export",
    free: "PDF only (Latest 5 logs, watermark)",
    pro: "Unbranded Full PDF + CSV",
    business: "Unbranded Full PDF + CSV",
  },
  {
    feature: "Label Themes & QR Colors",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "Custom Company Logo & Watermark Removal",
    free: false,
    pro: true,
    business: true,
  },
  {
    feature: "Location / Site Folders & Overdue Schedule Tracking",
    free: "Basic",
    pro: "Full Tracking",
    business: "Multi-Site / Branch Scale",
  },
  {
    feature: "CSV Bulk QR Generator (50–100+ Assets)",
    free: `Up to ${FREE_QR_CAP} quota`,
    pro: "Unlimited",
    business: "Unlimited + Multi-Branch",
  },
  {
    feature: "4-Digit Staff PIN Lock (No Worker Login)",
    free: true,
    pro: true,
    business: true,
  },
  {
    feature: "Automatic Duplicate-Photo Detection",
    free: "Flagged in logs",
    pro: "Flagged + Webhook/MCP alerts",
    business: "Flagged + Webhook/MCP alerts",
  },
  {
    feature: "Native MCP Server (Claude & Cursor)",
    free: false,
    pro: `Included (${PLAN_SPECS.pro.apiRateLimitPerMin} req/min)`,
    business: `Included (${PLAN_SPECS.business.apiRateLimitPerMin} req/min)`,
  },
  {
    feature: "Scoped API Keys & Real-Time Webhooks",
    free: false,
    pro: `${PLAN_SPECS.pro.maxApiKeys} keys • ${PLAN_SPECS.pro.maxWebhookEndpoints} webhooks`,
    business: `${PLAN_SPECS.business.maxApiKeys} keys • ${PLAN_SPECS.business.maxWebhookEndpoints} webhooks`,
  },
  {
    feature: "Support",
    free: "Standard",
    pro: "Email Support",
    business: "Priority Support",
  },
];

const COMPETITOR_LINKS = [
  {
    slug: "sopx",
    title: "FastCC QR vs. SOPX",
    summary:
      "SOPX Standard costs US$199/month billed annually. Enterprise uses custom pricing.",
  },
  {
    slug: "clappia",
    title: "FastCC QR vs. Clappia",
    summary:
      "Clappia supports guest submissions in a browser via Link Sharing, including QR links.",
  },
  {
    slug: "uniqode",
    title: "FastCC QR vs. Uniqode",
    summary:
      "Compare equipment checklists, photo attachments and inspection exports.",
  },
] as const;

const BUYER_FAQS = [
  {
    question: "Do workers need to download an app or log in?",
    answer:
      "Workers can open the QR in a mobile browser. Protected workspaces may require a staff PIN.",
  },
  {
    question: "Can workers upload old photos from gallery?",
    answer:
      "The browser may offer existing files even when the camera is requested. Duplicate checks can flag identical photos but cannot establish when a photo was taken.",
  },
  {
    question: "Is this valid for FSSAI / ISO audits?",
    answer:
      "Exports can help document inspections. Ask your auditor which records are required. Using the app does not guarantee compliance or certification.",
  },
  {
    question: "How fast can we roll out 50–100 machines across branches?",
    answer:
      "Start with our AI QR Batch Agent (/agent)—just describe your machines, answer a few clarifying questions, approve QR 1, QR 2… SOPs, and download cut-ready A4 sticker sheets (8, 12, or 16 labels per page). You can also upload a spreadsheet via CSV Bulk Import.",
  },
] as const;

export function PricingClient({
  isAuthenticated,
  currentPlan,
  userEmail,
}: PricingClientProps) {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = useState<PaidPlanTier | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [receipt, setReceipt] = useState("");
  const [checking, setChecking] = useState(false);

  async function verifyPayment(id: string, checkout?: RazorpaySuccessResponse & { plan: PaidPlanTier }) {
    setReceipt(id);
    setChecking(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/billing/verify", {
        method: checkout ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkout ?? { razorpay_payment_id: id }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        setErrorMessage(body.error || "Could not confirm your pass. Contact support with your payment ID.");
        return;
      }
      if (body.status === "applied") trackEvent("payment_completed", { plan: body.plan });
      router.push("/dashboard?upgraded=true");
      router.refresh();
    } catch {
      setErrorMessage("Verification interrupted. Check this payment again with the same ID.");
    } finally {
      setLoadingPlan(null);
      setChecking(false);
    }
  }

  async function handleUpgrade(plan: PaidPlanTier) {
    setErrorMessage(null);
    trackEvent("upgrade_clicked", { plan, isAuthenticated });

    if (!isAuthenticated) {
      router.push("/login?next=/pricing");
      return;
    }

    setLoadingPlan(plan);

    try {
      const [scriptLoaded, orderRes] = await Promise.all([
        loadRazorpayCheckoutScript(),
        fetch("/api/billing/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan }),
        }),
      ]);

      const orderBody = (await orderRes.json()) as {
        orderId?: string;
        amount?: number;
        currency?: string;
        key?: string;
        error?: string;
      };

      if (!orderRes.ok || !orderBody.orderId || !orderBody.key) {
        setErrorMessage(
          orderBody.error || "Could not initialize Razorpay checkout order.",
        );
        setLoadingPlan(null);
        return;
      }

      if (!scriptLoaded || !window.Razorpay) {
        setErrorMessage(
          "Failed to load Razorpay Checkout script. Check your internet connection and retry.",
        );
        setLoadingPlan(null);
        return;
      }

      const rzp = new window.Razorpay({
        key: orderBody.key,
        amount: orderBody.amount ?? PLAN_SPECS[plan].amountPaise,
        currency: orderBody.currency ?? "INR",
        name: "FastCC QR",
        description:
          plan === "pro"
            ? "Pro Plan — 30 Days"
            : "Business Plan — 30 Days",
        order_id: orderBody.orderId,
        prefill: userEmail ? { email: userEmail } : undefined,
        theme: { color: "#16A34A" },
        modal: {
          ondismiss: () => {
            setLoadingPlan(null);
          },
        },
        handler: (payment) => verifyPayment(payment.razorpay_payment_id, { ...payment, plan }),
      });

      rzp.on("payment.failed", (evt) => {
        setErrorMessage(
          evt.error?.description || "Check your payment status before trying again.",
        );
        setLoadingPlan(null);
      });

      rzp.open();
    } catch {
      setErrorMessage(
        "Unexpected error starting Razorpay checkout. Please try again.",
      );
      setLoadingPlan(null);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-xs font-medium text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 text-action-green" />
          INR PRICING • NO PER-WORKER FEE
        </span>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Industrial QR SOP &amp; Audit Inspection Plans
        </h1>
        <p className="mt-2 text-sm text-ink-muted sm:text-base">
          Workers scan in their browser. Staff PINs may be required. Upgrade when your operations need unbranded A4 stickers, Audit
          PDFs, and multi-site scale.
        </p>
      </div>

      {isAuthenticated && (
        <form className="mx-auto mt-6 max-w-3xl rounded-lg border border-border p-4 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            if (!checking && receipt.trim()) void verifyPayment(receipt.trim());
          }}>
          <p>Already paid? Do not pay again. Check your Razorpay receipt here to recover access without another charge. Keep the payment ID if you leave this page.</p>
          <label className="mt-2 block">Razorpay payment ID
            <input className="mx-2 rounded border border-border p-2" placeholder="pay_..."
              value={receipt} disabled={checking || loadingPlan !== null} autoComplete="off"
              onChange={(event) => { setReceipt(event.target.value); setErrorMessage(null); }} />
          </label>
          <button type="submit" className="mt-2 font-semibold text-action-green disabled:opacity-50"
            disabled={checking || loadingPlan !== null || !receipt.trim()}>
            {checking ? "Checking payment..." : "Check and restore access"}
          </button>
        </form>
      )}
      {errorMessage ? (
        <div
          role="alert"
          className="mx-auto mt-6 flex max-w-3xl items-start gap-2.5 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-alert-red"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {TIERS.map((tier) => {
          const isPopular = tier.id === "pro";
          const isCurrent = isAuthenticated && currentPlan === tier.id;
          const isLoading = loadingPlan === tier.id;

          return (
            <section
              key={tier.id}
              className={`flex flex-col justify-between rounded-xl bg-surface p-6 ${
                isPopular
                  ? "border-2 border-action-green"
                  : "border border-border"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink">
                    {tier.name}
                  </h2>
                  {tier.badge ? (
                    <span className="rounded-md border border-action-green/30 bg-action-green/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-action-green">
                      {tier.badge}
                    </span>
                  ) : isCurrent ? (
                    <span className="rounded-md border border-border bg-canvas-muted px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-ink-muted">
                      Current Plan
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-mono text-4xl font-bold tracking-tight text-ink">
                    {tier.price}
                  </span>
                  <span className="text-sm font-medium text-ink-muted">
                    {tier.period}
                  </span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                  {tier.tagline}
                </p>

                <ul className="mt-6 space-y-3 border-t border-border pt-5">
                  {tier.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2.5 text-sm text-ink"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-action-green" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                {tier.id === "free" ? (
                  isAuthenticated ? (
                    <Link
                      href="/dashboard"
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-border bg-canvas-muted px-4 text-sm font-semibold text-ink transition-colors hover:bg-border/50"
                    >
                      {isCurrent ? "Current Plan • Dashboard" : "Go to Dashboard"}
                    </Link>
                  ) : (
                    <Link
                      href="/login?next=/pricing"
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-canvas-muted"
                    >
                      Get Started Free
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={checking || Boolean(receipt.trim()) || loadingPlan !== null || isCurrent || (currentPlan === "business" && tier.id === "pro")}
                    onClick={() => handleUpgrade(tier.id as PaidPlanTier)}
                    className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-60 ${
                      isPopular
                        ? "bg-action-green text-white hover:opacity-95"
                        : "bg-ink text-white hover:opacity-90"
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Opening Checkout...</span>
                      </>
                    ) : isCurrent ? (
                      <span>Active {tier.name} Plan</span>
                    ) : (
                      <>
                        <span>
                          {tier.id === "pro"
                            ? "Upgrade to Pro"
                            : "Upgrade to Business"}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <div className="mt-8 space-y-2 text-center text-xs text-ink-muted">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <ShieldCheck className="h-4 w-4 text-action-green" />
          <span>
            Secured by Razorpay INR Checkout &middot; One-time 30-day prepaid
            pass &middot; No auto-renewal &middot; Reverts to Free after 30
            days.
          </span>
        </div>
        <p>
          Upgrading from Pro to Business starts a new 30-day pass and replaces remaining Pro time. By upgrading, you agree to our{" "}
          <Link
            href="/terms"
            className="font-medium text-utility-blue hover:underline"
          >
            Terms &amp; Conditions
          </Link>{" "}
          and{" "}
          <Link
            href="/refund-policy"
            className="font-medium text-utility-blue hover:underline"
          >
            Refund Policy
          </Link>
          .
        </p>
      </div>

      {/* Feature Comparison Matrix */}
      <section
        aria-labelledby="plan-comparison-heading"
        className="mt-14 border-t border-border pt-10"
      >
        <div className="mb-6">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-utility-blue">
            Feature Comparison Matrix
          </span>
          <h2
            id="plan-comparison-heading"
            className="mt-1 text-xl font-semibold tracking-tight text-ink sm:text-2xl"
          >
            Compare Free, Pro &amp; Business Side by Side
          </h2>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-canvas-muted/70 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <th className="px-4 py-3.5">Capability</th>
                <th className="px-4 py-3.5">
                  Free ({formatInrPrice(PLAN_SPECS.free.priceInr)})
                </th>
                <th className="px-4 py-3.5 text-action-green">
                  Pro ({formatInrPrice(PLAN_SPECS.pro.priceInr)} / 30d)
                </th>
                <th className="px-4 py-3.5">
                  Business ({formatInrPrice(PLAN_SPECS.business.priceInr)} / 30d)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs sm:text-sm">
              {COMPARISON_MATRIX.map((row) => (
                <tr key={row.feature} className="hover:bg-canvas/60">
                  <td className="px-4 py-3 font-medium text-ink">
                    {row.feature}
                  </td>
                  {(["free", "pro", "business"] as const).map((tierKey) => {
                    const value = row[tierKey];
                    return (
                      <td
                        key={tierKey}
                        className={`px-4 py-3 ${
                          tierKey === "pro"
                            ? "bg-action-green/[0.03] font-medium text-ink"
                            : "text-ink-muted"
                        }`}
                      >
                        {typeof value === "boolean" ? (
                          value ? (
                            <span className="inline-flex items-center gap-1 font-medium text-action-green">
                              <Check className="h-4 w-4 shrink-0" />
                              Included
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-ink-muted/70">
                              <Minus className="h-4 w-4 shrink-0" />
                              <span className="sr-only">Not included</span>
                            </span>
                          )
                        ) : (
                          <span>{value}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Competitor Comparison Strip */}
      <section
        aria-labelledby="competitor-compare-heading"
        className="mt-14 border-t border-border pt-10"
      >
        <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-action-green">
              How FastCC QR Compares
            </span>
            <h2
              id="competitor-compare-heading"
              className="mt-1 text-xl font-semibold tracking-tight text-ink"
            >
              Compare shop-floor features and pricing
            </h2>
          </div>
          <span className="font-mono text-xs text-ink-muted">
            Detailed breakdowns
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {COMPETITOR_LINKS.map((item) => (
            <Link
              key={item.slug}
              href={`/compare/${item.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-5 transition-colors hover:border-utility-blue"
            >
              <div>
                <h3 className="text-sm font-semibold text-ink group-hover:text-utility-blue">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {item.summary}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-utility-blue">
                Read comparison
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Indian B2B Buyer FAQ */}
      <section
        aria-labelledby="pricing-faq-heading"
        className="mt-12 rounded-xl border border-border bg-surface p-6 sm:p-8"
      >
        <div className="mb-6 flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-action-green" />
          <h2
            id="pricing-faq-heading"
            className="text-lg font-semibold tracking-tight text-ink sm:text-xl"
          >
            Frequently Asked Questions for Plant &amp; Operations Teams
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {BUYER_FAQS.map((faq) => (
            <div
              key={faq.question}
              className="rounded-lg border border-border bg-canvas p-4 sm:p-5"
            >
              <h3 className="text-sm font-semibold text-ink">{faq.question}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted sm:text-sm">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
