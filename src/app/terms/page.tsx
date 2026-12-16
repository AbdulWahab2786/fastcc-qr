import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms & Conditions — FastCC QR",
  description:
    "Terms and Conditions governing Free, Pro, and Business 30-day prepaid passes, AI SOP disclaimers, and Customer Fiduciary obligations on FastCC QR.",
  alternates: {
    canonical: "https://qrfast.cc/terms",
  },
};

export default function TermsPage() {
  return (
    <main className="bg-surface">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-6 flex items-center gap-2 text-xs text-ink-muted">
          <Link href="/" className="hover:text-ink hover:underline">
            FastCC QR
          </Link>
          <span>/</span>
          <span className="font-medium text-ink">Terms &amp; Conditions</span>
        </div>

        <header className="border-b border-border pb-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Legal
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Terms &amp; Conditions
          </h1>
          <p className="mt-3 text-sm text-ink-muted">
            Effective Date: January 1, 2026 &middot; Last Updated: December 2026 &middot; Operated by{" "}
            <strong className="font-medium text-ink">FastCC Corp.</strong>{" "}
            (Hyderabad, Telangana, India)
          </p>
        </header>

        <article className="mt-8 space-y-8 text-sm leading-relaxed text-ink-muted sm:text-base">
          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing or using{" "}
              <strong className="font-medium text-ink">FastCC QR</strong>,
              operated by{" "}
              <strong className="font-medium text-ink">FastCC Corp.</strong>{" "}
              (founded by Abdul Wahab), you agree to be bound by these Terms
              &amp; Conditions and our{" "}
              <Link
                href="/privacy"
                className="font-medium text-utility-blue hover:underline"
              >
                Privacy Policy
              </Link>
              . If you are using the service on behalf of a business or
              organization, you represent that you have authority to bind that
              organization and are at least 18 years of age.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              2. Free Tier &amp; 30-Day Prepaid Passes (No Auto-Renewal)
            </h2>
            <p>
              FastCC QR offers a{" "}
              <strong className="font-medium text-ink">Free</strong> tier (₹0,
              up to 10 permanent QR codes and 1 AI SOP trial) that does not
              auto-convert to a paid plan. Paid{" "}
              <strong className="font-medium text-ink">Pro (₹999)</strong> and{" "}
              <strong className="font-medium text-ink">Business (₹2,999)</strong>{" "}
              tiers are sold strictly as{" "}
              <strong className="font-medium text-ink">
                one-time 30-day prepaid passes with NO auto-renewal
              </strong>{" "}
              and no recurring charges, processed via Razorpay.
            </p>
            <p>
              At the end of the 30-day pass period, your account automatically
              reverts to the Free tier unless you manually purchase another
              30-day pass. Listed INR prices are inclusive of applicable Indian
              taxes unless stated otherwise; B2B customers requiring a GST
              invoice may email{" "}
              <a
                href="mailto:mawahab2786@gmail.com"
                className="font-medium text-utility-blue hover:underline"
              >
                mawahab2786@gmail.com
              </a>{" "}
              with their Razorpay payment ID and GSTIN. Plan details are
              displayed on our{" "}
              <Link
                href="/pricing"
                className="font-medium text-utility-blue hover:underline"
              >
                Pricing
              </Link>{" "}
              page and governed by our{" "}
              <Link
                href="/refund-policy"
                className="font-medium text-utility-blue hover:underline"
              >
                Refund Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              3. AI-Generated SOP Disclaimer
            </h2>
            <p>
              FastCC QR uses third-party AI models (including Google Gemini and
              Groq) to generate draft Standard Operating Procedures (SOPs),
              translations, checklists, and QR batches from text, PDFs, images,
              audio, or video frames.{" "}
              <strong className="font-medium text-ink">
                All AI-generated outputs are preliminary drafts only
              </strong>{" "}
              and may contain inaccuracies or omissions.
            </p>
            <p>
              You must have a qualified supervisor, safety officer, or domain
              engineer review, verify, and approve every SOP before deploying it
              to frontline workers or shop-floor equipment. FastCC Corp. is not
              responsible or liable for workplace accidents, injuries, equipment
              damage, or regulatory non-compliance arising from unverified
              AI-generated SOPs.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              4. Customer Fiduciary Obligations (Worker Data)
            </h2>
            <p>
              When you enable worker inspection workflows—including Staff PINs,
              worker names, live GPS coordinates, camera photos, or handwritten
              digital signatures—your organization acts as the{" "}
              <strong className="font-medium text-ink">Data Fiduciary</strong>{" "}
              under India&apos;s Digital Personal Data Protection Act, 2023, and
              FastCC Corp. acts as your{" "}
              <strong className="font-medium text-ink">Data Processor</strong>.
              You represent and warrant that you have informed your workers and
              contract staff about such data collection and possess lawful
              authority to collect and process their inspection records.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              5. Acceptable Use
            </h2>
            <p>
              You agree to use FastCC QR solely for lawful operational, safety,
              maintenance, and inspection workflows. You must not misuse the
              service, attempt unauthorized access to other accounts or
              infrastructure, upload malicious or unlawful content, configure
              webhooks targeting internal or unauthorized networks, or interfere
              with platform availability.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              6. Account Responsibility &amp; Intellectual Property
            </h2>
            <p>
              You are responsible for maintaining the confidentiality of your
              login credentials, Staff PINs, and scoped API keys, and for all
              activities occurring under your account. All software, user
              interface designs, branding, and documentation associated with
              FastCC QR remain the intellectual property of FastCC Corp. You
              retain full ownership of the SOP content, equipment records,
              photos, and inspection logs you upload to the platform.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              7. Service Availability &amp; Limitation of Liability
            </h2>
            <p>
              FastCC QR is provided on an &ldquo;as is&rdquo; and &ldquo;as
              available&rdquo; basis. Scheduled maintenance, updates, or
              upstream infrastructure outages may occasionally affect access. To
              the maximum extent permitted by applicable law, FastCC Corp. and
              its founder shall not be liable for any indirect, incidental,
              special, consequential, or punitive damages, or any loss of
              profits, data, or operational uptime arising out of your use of
              FastCC QR.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">
              8. Governing Law &amp; Jurisdiction
            </h2>
            <p>
              These Terms &amp; Conditions are governed by and construed in
              accordance with the laws of India. Any disputes arising out of or
              relating to these terms or the use of FastCC QR shall be subject
              to the exclusive jurisdiction of the courts in{" "}
              <strong className="font-medium text-ink">
                Hyderabad, Telangana, India
              </strong>
              .
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-semibold text-ink">9. Contact</h2>
            <p>
              For legal notices or questions regarding these Terms, contact{" "}
              <a
                href="mailto:mawahab2786@gmail.com"
                className="font-medium text-utility-blue hover:underline"
              >
                mawahab2786@gmail.com
              </a>
              .
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
