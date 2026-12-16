import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — FastCC QR",
  description:
    "DPDP Act 2023 and IT Act compliant Privacy Policy for FastCC QR by FastCC Corp. Details data fiduciary roles, inspection logs, AI sub-processors, cookies, and self-serve data rights.",
  alternates: {
    canonical: "https://qrfast.cc/privacy",
  },
};

const PERSONAL_DATA_ITEMS = [
  {
    category: "Account & Authentication",
    data: "Work email address, Supabase Auth user ID, OAuth profile metadata (if Google Sign-In is used), and active plan tier.",
    purpose: "Account creation, authentication, session security, and plan enforcement.",
  },
  {
    category: "Billing & Payment Metadata",
    data: "Razorpay order ID, payment ID, verification signature, plan tier, and 30-day pass expiry timestamps. Card/UPI credentials are never stored by FastCC.",
    purpose: "One-time 30-day pass activation, fraud prevention, and statutory tax/audit records.",
  },
  {
    category: "QR Codes, SOPs & Workspace Config",
    data: "Equipment names, SOP checklists, 5-language translations, custom logos, site folders, scoped API key hashes, and webhook URLs.",
    purpose: "Generating permanent QR labels, displaying worker SOPs, and powering integrations.",
  },
  {
    category: "Worker Inspection Logs",
    data: "Worker name/identifier, 4-digit scrypt-hashed Staff PIN, handwritten digital signature, live GPS coordinates + reverse-geocoded area, live camera photo + SHA-256 photo hash, and timestamps.",
    purpose: "Tamper-evident operational audit trails, duplicate-photo detection, and FSSAI/ISO compliance.",
  },
  {
    category: "AI Processing Inputs",
    data: "Uploaded SOP PDFs/images, paper-form photos, audio recordings for transcription, video frames for Video-to-SOP, and text prompts.",
    purpose: "Generating draft SOP checklists, translations, and structured QR batches on user request.",
  },
  {
    category: "Guest Quota & Network Metadata",
    data: "Client IP address (via x-forwarded-for / x-real-ip) and guest demo QR count.",
    purpose: "Enforcing guest trial limits and protecting platform availability against abuse.",
  },
  {
    category: "Analytics & Session Telemetry (Consent-Gated)",
    data: "Page views, feature usage events, and anonymized session interaction insights (PostHog and Microsoft Clarity).",
    purpose: "Product reliability and UX improvement—activated only when you click 'Accept All'.",
  },
] as const;

const SUBPROCESSORS = [
  {
    name: "Supabase",
    role: "Database, Authentication & Object Storage (inspection-photos bucket)",
    location: "Cloud infrastructure (AWS regions)",
  },
  {
    name: "Google Gemini",
    role: "AI SOP generation, translation, paper-to-form, and Video-to-SOP processing",
    location: "Global / US cloud endpoints",
  },
  {
    name: "Groq",
    role: "Audio transcription and fast AI SOP inference",
    location: "US / Global cloud endpoints",
  },
  {
    name: "Razorpay",
    role: "INR checkout and one-time order verification",
    location: "India",
  },
  {
    name: "OpenStreetMap (Nominatim & Tile Servers)",
    role: "Reverse geocoding GPS coordinates and rendering inspection map tiles",
    location: "EU / Global CDN",
  },
  {
    name: "PostHog (Consent-Gated)",
    role: "Product analytics and feature telemetry (loaded only with 'Accept All' consent)",
    location: "US / EU cloud",
  },
  {
    name: "Microsoft Clarity (Consent-Gated)",
    role: "Behavioral heatmaps and session diagnostics (loaded only with 'Accept All' consent)",
    location: "Global cloud",
  },
  {
    name: "WhatsApp (wa.me)",
    role: "User-initiated deep links when a worker or manager taps to send a faulty-equipment alert",
    location: "User device / Meta",
  },
  {
    name: "Customer-Configured Webhooks, MCP & REST APIs",
    role: "Real-time inspection payloads dispatched to endpoints configured by the Workspace Customer",
    location: "Customer-designated destinations",
  },
] as const;

const COOKIES_AND_STORAGE = [
  {
    name: "Supabase Auth Cookies",
    type: "Essential Cookie",
    duration: "Session / Refresh",
    purpose: "Maintains authenticated manager/admin sessions securely.",
  },
  {
    name: "fastcc_worker_session",
    type: "Essential Cookie (HMAC-SHA256)",
    duration: "30 days",
    purpose: "Remembers verified 4-digit Staff PIN unlock state for a scanned QR.",
  },
  {
    name: "fastcc_guest_qr_count",
    type: "Essential Cookie (HMAC-SHA256)",
    duration: "30 days",
    purpose: "Tracks unauthenticated guest demo QR quota.",
  },
  {
    name: "fastcc_cookie_consent",
    type: "Essential Storage ('essential' | 'all')",
    duration: "Persistent",
    purpose: "Stores your cookie consent preference so non-essential trackers stay off unless accepted.",
  },
  {
    name: "Functional Browser Storage",
    type: "Essential localStorage / sessionStorage",
    duration: "Persistent / Tab",
    purpose: "Stores worker language (fastcc_worker_lang), AI Agent draft state, guest demo counts, and pending SOP imports.",
  },
  {
    name: "PostHog & Microsoft Clarity",
    type: "Non-Essential Analytics (Consent-Gated)",
    duration: "Per provider policy",
    purpose: "Product telemetry and session diagnostics. Strictly disabled unless you choose 'Accept All'.",
  },
] as const;

export default function PrivacyPage() {
  return (
    <main className="bg-surface">
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-6 flex items-center gap-2 text-xs text-ink-muted">
          <Link href="/" className="hover:text-ink hover:underline">
            FastCC QR
          </Link>
          <span>/</span>
          <span className="font-medium text-ink">Privacy Policy</span>
        </div>

        <header className="border-b border-border pb-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Legal &amp; DPDP Act 2023 Compliance
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm text-ink-muted">
            Effective Date: January 1, 2026 &middot; Last Updated: December 2026 &middot;{" "}
            <strong className="font-medium text-ink">FastCC Corp.</strong>{" "}
            (Hyderabad, Telangana, India)
          </p>
        </header>

        <article className="mt-8 space-y-10 text-sm leading-relaxed text-ink-muted sm:text-base">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              1. Scope &amp; Data Fiduciary Role Split (DPDP Act 2023)
            </h2>
            <p>
              This Privacy Policy describes how{" "}
              <strong className="font-medium text-ink">FastCC Corp.</strong>{" "}
              (founded by Abdul Wahab, operating from Hyderabad, Telangana, India)
              collects, processes, and safeguards personal data on{" "}
              <strong className="font-medium text-ink">FastCC QR</strong>{" "}
              (<span className="font-mono text-xs">https://qrfast.cc</span>) in
              accordance with India&apos;s{" "}
              <strong className="font-medium text-ink">
                Digital Personal Data Protection Act, 2023 (DPDP Act)
              </strong>{" "}
              and the{" "}
              <strong className="font-medium text-ink">
                Information Technology Act, 2000
              </strong>{" "}
              (including the SPDI Rules, 2011).
            </p>
            <div className="rounded-lg border border-border bg-canvas p-4 text-xs sm:text-sm">
              <p className="font-semibold text-ink">
                B2B Data Fiduciary vs. Data Processor Split:
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>
                  <strong className="font-medium text-ink">
                    Workspace / Business Customer as Data Fiduciary:
                  </strong>{" "}
                  For frontline worker inspection logs—including worker names,
                  4-digit Staff PINs, digital signatures, live GPS coordinates,
                  and inspection photos—the Workspace Customer creating the QR
                  code is the <strong className="font-medium text-ink">Data Fiduciary</strong>.
                  The Customer determines the purpose and lawful authority for
                  collecting worker records. FastCC Corp. acts strictly as a{" "}
                  <strong className="font-medium text-ink">Data Processor</strong>{" "}
                  processing those logs on the Customer&apos;s instructions.
                </li>
                <li>
                  <strong className="font-medium text-ink">
                    FastCC Corp. as Data Fiduciary:
                  </strong>{" "}
                  For Workspace account registration, authentication, Razorpay
                  billing metadata, guest quota enforcement, and consent-gated
                  website analytics, FastCC Corp. acts as an independent{" "}
                  <strong className="font-medium text-ink">Data Fiduciary</strong>.
                </li>
              </ul>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              2. Itemized Personal Data We Process
            </h2>
            <p>
              We follow strict purpose limitation and collect only the data
              necessary to deliver industrial QR SOPs and verifiable inspection
              audit trails:
            </p>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted/70 font-semibold text-ink">
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Data Elements</th>
                    <th className="px-4 py-3">Specific Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {PERSONAL_DATA_ITEMS.map((item) => (
                    <tr key={item.category} className="align-top">
                      <td className="px-4 py-3 font-medium text-ink">
                        {item.category}
                      </td>
                      <td className="px-4 py-3">{item.data}</td>
                      <td className="px-4 py-3">{item.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              3. Lawful Basis, Consent &amp; Withdrawal
            </h2>
            <p>
              We process personal data based on (a) your explicit consent when
              creating an account, enabling optional analytics cookies, or
              granting browser camera/GPS permissions during an inspection, and
              (b) legitimate operational uses permitted under the DPDP Act 2023,
              such as fulfilling requested QR/SOP services, preventing fraud,
              and complying with Indian tax and legal obligations.
            </p>
            <p>
              You may withdraw consent at any time: use the{" "}
              <strong className="font-medium text-ink">
                Cookie Preferences
              </strong>{" "}
              control in the website footer to opt out of PostHog and Microsoft
              Clarity, revoke camera/location permissions in your mobile browser,
              or permanently delete your account from{" "}
              <Link
                href="/dashboard"
                className="font-medium text-utility-blue hover:underline"
              >
                /dashboard
              </Link>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              4. Sub-Processors &amp; Cross-Border Data Transfers
            </h2>
            <p>
              We do not sell your personal data. To operate FastCC QR, we engage
              vetted sub-processors. Under Section 16 of the DPDP Act 2023,
              certain cloud and AI sub-processors may process data on servers
              located outside India (excluding any jurisdictions restricted by
              the Central Government of India):
            </p>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted/70 font-semibold text-ink">
                    <th className="px-4 py-3">Sub-Processor / Integration</th>
                    <th className="px-4 py-3">Processing Role</th>
                    <th className="px-4 py-3">Processing Location</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {SUBPROCESSORS.map((sp) => (
                    <tr key={sp.name} className="align-top">
                      <td className="px-4 py-3 font-medium text-ink">
                        {sp.name}
                      </td>
                      <td className="px-4 py-3">{sp.role}</td>
                      <td className="px-4 py-3">{sp.location}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              5. Cookies &amp; Local Browser Storage
            </h2>
            <p>
              Non-essential analytics trackers (PostHog and Microsoft Clarity)
              are strictly blocked by default and only initialize if you select{" "}
              <strong className="font-medium text-ink">Accept All</strong> on
              the cookie banner. You can change your choice anytime via{" "}
              <strong className="font-medium text-ink">
                Cookie Preferences
              </strong>{" "}
              in the footer.
            </p>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-canvas-muted/70 font-semibold text-ink">
                    <th className="px-4 py-3">Cookie / Storage Key</th>
                    <th className="px-4 py-3">Classification</th>
                    <th className="px-4 py-3">Retention</th>
                    <th className="px-4 py-3">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {COOKIES_AND_STORAGE.map((cookie) => (
                    <tr key={cookie.name} className="align-top">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-ink">
                        {cookie.name}
                      </td>
                      <td className="px-4 py-3">{cookie.type}</td>
                      <td className="px-4 py-3">{cookie.duration}</td>
                      <td className="px-4 py-3">{cookie.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              6. Data Retention Periods
            </h2>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="font-medium text-ink">
                  Account, QR Codes, SOPs &amp; Inspection Logs:
                </strong>{" "}
                Retained for as long as your workspace account remains active.
                When you trigger self-serve deletion in{" "}
                <Link
                  href="/dashboard"
                  className="font-medium text-utility-blue hover:underline"
                >
                  /dashboard
                </Link>
                , your account, QR records, SOPs, Staff PINs, inspection logs,
                and stored inspection photos are permanently purged.
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Guest IP Quota &amp; Worker Session Cookies:
                </strong>{" "}
                Guest quota IP records are held in memory for up to 30 days;
                HMAC-signed{" "}
                <span className="font-mono text-xs">fastcc_worker_session</span>{" "}
                cookies expire after 30 days.
              </li>
              <li>
                <strong className="font-medium text-ink">
                  AI Inputs:
                </strong>{" "}
                PDFs, images, audio, and video frames sent to Google Gemini or
                Groq are processed transiently to generate your draft SOPs and
                are not used by FastCC Corp. to train proprietary AI models.
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Statutory Billing Records:
                </strong>{" "}
                Razorpay order/payment references required for Indian tax and
                accounting compliance may be retained for up to 8 years in
                accordance with applicable financial laws, decoupled from deleted
                user profiles.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              7. Your Rights as a Data Principal (DPDP Act 2023)
            </h2>
            <p>
              Subject to applicable law, you have the following rights regarding
              your personal data:
            </p>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong className="font-medium text-ink">
                  Right to Access &amp; Portability:
                </strong>{" "}
                Download a complete JSON export of your account, plan, QR codes,
                SOP steps, and inspection logs directly from the{" "}
                <strong className="font-medium text-ink">
                  Account &amp; Privacy
                </strong>{" "}
                section in{" "}
                <Link
                  href="/dashboard"
                  className="font-medium text-utility-blue hover:underline"
                >
                  /dashboard
                </Link>
                .
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Right to Correction &amp; Updating:
                </strong>{" "}
                Edit your QR records, SOPs, and workspace settings directly in
                the Studio or Dashboard, or contact us for account corrections.
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Right to Erasure:
                </strong>{" "}
                Permanently delete your account and all associated inspection
                data and photos via the self-serve{" "}
                <strong className="font-medium text-ink">
                  Delete Account &amp; All Data
                </strong>{" "}
                control in{" "}
                <Link
                  href="/dashboard"
                  className="font-medium text-utility-blue hover:underline"
                >
                  /dashboard
                </Link>{" "}
                (or by emailing our Grievance Officer).
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Right to Grievance Redressal:
                </strong>{" "}
                Raise complaints directly with our designated Grievance Officer
                below, with escalation rights to the Data Protection Board of
                India.
              </li>
              <li>
                <strong className="font-medium text-ink">
                  Right to Nominate (Section 14, DPDP Act 2023):
                </strong>{" "}
                You may nominate another individual to exercise your Data
                Principal rights in the event of death or incapacity by emailing
                our Grievance Officer from your registered email address.
              </li>
            </ul>
            <p className="text-xs text-ink-muted">
              Note: If you are a frontline worker whose inspection log was
              recorded for an employer or facility, please direct access or
              deletion requests to your organization (the Data Fiduciary for
              those operational logs), and we will assist them as Data
              Processor.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              8. Children&apos;s Data Exclusion
            </h2>
            <p>
              FastCC QR is a B2B industrial, kitchen, and facility operations
              platform intended solely for adults aged{" "}
              <strong className="font-medium text-ink">18 years and older</strong>.
              We do not knowingly collect or process personal data of children
              under 18. If you believe a minor&apos;s data has been submitted,
              contact our Grievance Officer for immediate removal.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">
              9. Technical &amp; Organizational Security Safeguards
            </h2>
            <p>
              We implement reasonable security practices under the IT Act 2000
              and DPDP Act 2023, including:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>TLS encryption for all data in transit.</li>
              <li>
                Cryptographic <span className="font-mono text-xs">scrypt</span>{" "}
                hashing for 4-digit Staff PINs.
              </li>
              <li>
                HMAC-SHA256 signed cookies for worker PIN sessions and guest
                quotas.
              </li>
              <li>
                Supabase Row Level Security (RLS) isolating workspace data per
                account.
              </li>
              <li>
                Server-Side Request Forgery (SSRF) guards on customer-configured
                webhook URLs and SHA-256 photo hashing for duplicate-photo
                detection.
              </li>
            </ul>
          </section>

          <section className="space-y-3 rounded-xl border border-border bg-canvas p-5">
            <h2 className="text-lg font-semibold text-ink">
              10. Grievance Officer &amp; Statutory Escalation
            </h2>
            <p>
              In accordance with the DPDP Act 2023 and IT (SPDI) Rules 2011,
              questions, data requests, or grievances may be directed to our
              designated Grievance Officer:
            </p>
            <ul className="space-y-1 text-sm">
              <li>
                <strong className="font-medium text-ink">
                  Grievance Officer:
                </strong>{" "}
                Abdul Wahab, FastCC Corp.
              </li>
              <li>
                <strong className="font-medium text-ink">Location:</strong>{" "}
                Hyderabad, Telangana, India
              </li>
              <li>
                <strong className="font-medium text-ink">Email:</strong>{" "}
                <a
                  href="mailto:mawahab2786@gmail.com"
                  className="font-medium text-utility-blue hover:underline"
                >
                  mawahab2786@gmail.com
                </a>
              </li>
              <li>
                <strong className="font-medium text-ink">Response SLA:</strong>{" "}
                Acknowledgment within 48 hours and substantive resolution within{" "}
                <strong className="font-medium text-ink">7 to 30 days</strong>{" "}
                of receiving a verified request.
              </li>
            </ul>
            <p className="text-xs text-ink-muted">
              If your grievance is not resolved to your satisfaction within the
              statutory timeline, you have the right to escalate a complaint to
              the{" "}
              <strong className="font-medium text-ink">
                Data Protection Board of India
              </strong>{" "}
              in accordance with the DPDP Act 2023.
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
