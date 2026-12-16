import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Refund Policy — FastCC QR",
  description:
    "One-time 30-day prepaid pass billing (no auto-renewal), non-refundable activation terms, and duplicate/failed charge resolution via Razorpay on FastCC QR.",
  alternates: {
    canonical: "https://qrfast.cc/refund-policy",
  },
};

export default function RefundPolicyPage() {
  return (
    <main className="bg-surface">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-6 flex items-center gap-2 text-xs text-ink-muted">
          <Link href="/" className="hover:text-ink hover:underline">
            FastCC QR
          </Link>
          <span>/</span>
          <span className="font-medium text-ink">Refund Policy</span>
        </div>

        <header className="border-b border-border pb-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Billing &amp; Compliance
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Refund Policy
          </h1>
          <p className="mt-3 text-sm text-ink-muted">
            Effective Date: January 1, 2026 &middot; Last Updated: December 2026 &middot;{" "}
            <strong className="font-medium text-ink">FastCC Corp.</strong>{" "}
            (FastCC QR)
          </p>
        </header>

        <article className="mt-8 space-y-8 text-sm leading-relaxed text-ink-muted sm:text-base">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              1. One-Time 30-Day Prepaid Pass Model (No Auto-Renewal)
            </h2>
            <p>
              Paid plans on FastCC QR (Pro at ₹999 and Business at ₹2,999) are{" "}
              <strong className="font-medium text-ink">
                one-time 30-day prepaid passes
              </strong>{" "}
              processed securely via{" "}
              <strong className="font-medium text-ink">Razorpay</strong>. Plan
              access is activated immediately upon successful payment
              verification.
            </p>
            <p>
              There is{" "}
              <strong className="font-medium text-ink">
                no auto-renewal and no recurring billing
              </strong>
              . You do not need to cancel anything to avoid future charges—after
              30 days, your account automatically reverts to the Free tier
              unless you manually purchase another 30-day pass.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              2. Non-Refundable Upon Activation
            </h2>
            <p>
              Because FastCC QR offers a permanent Free tier (up to 10 QR codes
              and 1 AI SOP trial) to evaluate the platform before upgrading,{" "}
              <strong className="font-medium text-ink">
                30-day prepaid passes are non-refundable once activated
              </strong>
              , except in the specific technical cases listed in Section 3.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              3. Eligible Refund Cases (7-Day Reporting Window)
            </h2>
            <p>
              We issue full refunds within a{" "}
              <strong className="font-medium text-ink">
                7-day reporting window
              </strong>{" "}
              from the transaction date strictly for:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Accidental duplicate charges for the same 30-day pass period.
              </li>
              <li>
                Failed or unresolved technical provisioning where Razorpay
                captured payment but your paid plan was not activated.
              </li>
            </ul>
            <p>
              To report a duplicate or failed charge, email{" "}
              <a
                href="mailto:mawahab2786@gmail.com"
                className="font-medium text-utility-blue hover:underline"
              >
                mawahab2786@gmail.com
              </a>{" "}
              within 7 days of the transaction with your registered account
              email and Razorpay payment or order ID.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              4. Resolution SLA &amp; Refund Processing Timeline
            </h2>
            <p>
              We verify eligible duplicate or failed-provisioning reports within{" "}
              <strong className="font-medium text-ink">48 hours</strong>. Once
              approved, the refund is initiated immediately via Razorpay and
              typically takes{" "}
              <strong className="font-medium text-ink">
                5–7 business days
              </strong>{" "}
              to reflect in your original payment method, depending on your bank
              or card issuer.
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
