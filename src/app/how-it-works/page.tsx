import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Camera,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Languages,
  MapPin,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Smartphone,
  Video,
  AlertTriangle,
} from "lucide-react";

export const metadata: Metadata = {
  title: "How It Works — FastCC QR | Manager Setup & Worker Scan Workflow",
  description:
    "See how operations teams set up AI-powered QR SOPs, print A4 sticker sheets, and collect zero-app, 5-language, GPS-watermarked worker inspections.",
  alternates: {
    canonical: "https://qrfast.cc/how-it-works",
  },
};

const WORKER_LANGUAGES = [
  "English",
  "हिन्दी",
  "తెలుగు",
  "मराठी",
  "தமிழ்",
] as const;

export default function HowItWorksPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      {/* Hero */}
      <section className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-action-green">
          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          Manager Setup + Worker Entry Workflow
        </span>

        <h1 className="mt-4 font-serif-display text-4xl font-normal tracking-tight text-ink sm:text-5xl md:text-6xl">
          How FastCC QR Works
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
          One connected loop powered by our AI QR Agent. Describe your facility,
          clarify details, approve each QR&apos;s SOP, and print A4 stickers in
          minutes; workers scan with zero app or login for GPS-verified proof.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/agent"
            className="inline-flex items-center gap-2 rounded-md bg-action-green px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Launch AI QR Agent
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/studio/demo"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            Try Label Studio Demo
          </Link>
          <Link
            href="/q/demo"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            <Smartphone className="h-4 w-4 text-utility-blue" aria-hidden="true" />
            Preview Worker Scan (/q/demo)
          </Link>
          <Link
            href="/templates"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
          >
            Browse Templates
          </Link>
        </div>
      </section>

      {/* Part 1: For Managers */}
      <section
        aria-labelledby="manager-setup-heading"
        className="mt-14 border-t border-border pt-12 sm:mt-16"
      >
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-utility-blue">
              Phase 01 · For Managers &amp; Operations Teams
            </span>
            <h2
              id="manager-setup-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
            >
              Set Up Checklists &amp; Print Permanent QR Stickers
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            No complex software rollout. Turn existing paper logs, videos, or
            spreadsheets into live QR checklists.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Step 01: AI SOP Creation / Templates / CSV */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Step 01 · Create SOP
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                  <Sparkles className="h-3 w-3 text-action-green" aria-hidden="true" />
                  AI + Templates + CSV
                </span>
              </div>

              <h3 className="mt-3 text-xl font-semibold text-ink">
                AI Agent Interview, SOP Approval, Video, or CSV
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Chat with the AI QR Agent to generate 10–200+ QRs with
                per-QR SOP approval before publishing, convert a paper sheet or
                video with AI, or bulk-import from CSV.
              </p>

              <ul className="mt-4 space-y-2 text-sm text-ink">
                <li className="flex items-start gap-2">
                  <Video className="mt-0.5 h-4 w-4 shrink-0 text-utility-blue" aria-hidden="true" />
                  <span>
                    <strong>Video &amp; Paper-to-SOP AI:</strong> Snap a paper
                    checklist or upload a walk-through video to auto-generate
                    steps.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-action-green" aria-hidden="true" />
                  <span>
                    <strong>Bulk CSV Import:</strong> Create dozens of asset QR
                    codes organized by floor, line, or branch.
                  </span>
                </li>
              </ul>
            </div>

            {/* Mock UI: Manager Input Sources */}
            <div className="mt-6 rounded-lg border border-border bg-canvas p-4">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="font-mono text-xs font-semibold text-ink">
                  STUDIO · SOP GENERATOR
                </span>
                <span className="rounded bg-action-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-action-green">
                  READY IN 30s
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <span className="block font-mono text-[11px] font-semibold text-ink">
                    Paper Photo
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted">
                    AI OCR → Steps
                  </span>
                </div>
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <span className="block font-mono text-[11px] font-semibold text-ink">
                    Video SOP
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted">
                    Frames → Guide
                  </span>
                </div>
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <span className="block font-mono text-[11px] font-semibold text-ink">
                    CSV / Template
                  </span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted">
                    1-Click Import
                  </span>
                </div>
              </div>
            </div>
          </article>

          {/* Step 02: A4 Bulk Sticker Print Sheet */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Step 02 · Print &amp; Paste
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                  <Printer className="h-3 w-3 text-utility-blue" aria-hidden="true" />
                  8 / 12 / 16 PER A4
                </span>
              </div>

              <h3 className="mt-3 text-xl font-semibold text-ink">
                Download A4 Bulk Sticker Sheets &amp; Label Machines
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Every checklist gets a permanent short URL and QR code. Export
                print-ready A4 PDF sticker sheets with cut-lines, or single
                equipment plates, and stick them right onto your assets.
              </p>

              <ul className="mt-4 space-y-2 text-sm text-ink">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-action-green" aria-hidden="true" />
                  <span>
                    <strong>Permanent QR Codes:</strong> Update SOP steps
                    anytime without reprinting the sticker on the machine.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Printer className="mt-0.5 h-4 w-4 shrink-0 text-utility-blue" aria-hidden="true" />
                  <span>
                    <strong>Cut-Ready A4 PDFs:</strong> Print 8, 12, or 16
                    stickers per sheet on any standard office printer.
                  </span>
                </li>
              </ul>
            </div>

            {/* Mock UI: A4 Sticker Preview */}
            <div className="mt-6 rounded-lg border border-border bg-canvas p-4">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="font-mono text-xs font-semibold text-ink">
                  A4 STICKER SHEET · LINE B
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  12-UP GRID
                </span>
              </div>
              <div className="mt-3 flex items-center gap-4 rounded-md border border-dashed border-ink-muted/40 bg-surface p-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded border border-border bg-canvas-muted">
                  <QrCode className="h-9 w-9 text-ink" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs font-semibold text-ink">
                    CHILLER-02 · DAILY SANITATION
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Scan with phone camera · No app required
                  </p>
                  <span className="mt-1.5 inline-block rounded bg-canvas-muted px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                    fastcc.in/q/chiller-02
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Workflow Relationship Bridge */}
      <div
        aria-label="Workflow connection from manager setup to worker scan"
        className="my-10 flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-canvas-muted/70 px-4 py-5 text-center sm:flex-row sm:gap-4"
      >
        <span className="font-mono text-xs font-semibold uppercase tracking-wide text-ink">
          Manager pastes QR on machine
        </span>
        <ArrowDown className="h-4 w-4 text-ink-muted sm:hidden" aria-hidden="true" />
        <ArrowRight className="hidden h-4 w-4 text-ink-muted sm:block" aria-hidden="true" />
        <span className="rounded-md bg-surface px-3 py-1 font-mono text-xs font-semibold text-action-green border border-border">
          Worker scans on shop floor (Zero App)
        </span>
        <ArrowDown className="h-4 w-4 text-ink-muted sm:hidden" aria-hidden="true" />
        <ArrowRight className="hidden h-4 w-4 text-ink-muted sm:block" aria-hidden="true" />
        <span className="font-mono text-xs font-semibold uppercase tracking-wide text-ink">
          Verified proof syncs to Manager
        </span>
      </div>

      {/* Part 2: For Workers */}
      <section aria-labelledby="worker-entry-heading">
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-action-green">
              Phase 02 · For Frontline Workers
            </span>
            <h2
              id="worker-entry-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
            >
              Scan with Zero App, Switch Language &amp; Capture Live Proof
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-muted">
            Built for gloved hands, noisy shop floors, and 1-minute shift
            checks. No passwords or app store installs.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Step 03: Zero-App Scan + 5 Indian Languages */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Step 03 · Zero-App Scan
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                  <Languages className="h-3 w-3 text-action-green" aria-hidden="true" />
                  5 INDIAN LANGUAGES
                </span>
              </div>

              <h3 className="mt-3 text-xl font-semibold text-ink">
                Open in Any Browser &amp; Tap Your Language
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Workers scan the QR code with their normal phone camera or
                WhatsApp scanner. The checklist opens instantly with large 48px+
                tap targets and a 1-tap language switcher.
              </p>

              <ul className="mt-4 space-y-2 text-sm text-ink">
                <li className="flex items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-utility-blue" aria-hidden="true" />
                  <span>
                    <strong>Zero App / Zero Login:</strong> Works on any Android
                    or iPhone browser in seconds.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Languages className="mt-0.5 h-4 w-4 shrink-0 text-action-green" aria-hidden="true" />
                  <span>
                    <strong>1-Tap Translation:</strong> Author once in English;
                    workers read steps in English, हिन्दी, తెలుగు, मराठी, or
                    தமிழ்.
                  </span>
                </li>
              </ul>
            </div>

            {/* Mock UI: 5-Language Worker Selector */}
            <div className="mt-6 rounded-lg border border-border bg-canvas p-4">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="font-mono text-xs font-semibold text-ink">
                  WORKER VIEW · /q/demo
                </span>
                <span className="font-mono text-[11px] text-action-green">
                  NO LOGIN
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {WORKER_LANGUAGES.map((lang, index) => (
                  <span
                    key={lang}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      index === 1
                        ? "border-action-green bg-action-green/10 text-action-green"
                        : "border-border bg-surface text-ink-muted"
                    }`}
                  >
                    {lang}
                  </span>
                ))}
              </div>
              <p className="mt-3 rounded-md border border-border bg-surface px-3 py-2 text-xs text-ink">
                <span className="font-mono font-semibold text-ink-muted">
                  01.{" "}
                </span>
                चिलर तापमान की जाँच करें (2°C – 4°C) और लाइव फोटो लें।
              </p>
            </div>
          </article>

          {/* Step 04: Anti-Fake Live Camera + GPS Photo Proof */}
          <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-6">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Step 04 · Verified Proof
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                  <Camera className="h-3 w-3 text-alert-red" aria-hidden="true" />
                  LIVE CAMERA + GPS
                </span>
              </div>

              <h3 className="mt-3 text-xl font-semibold text-ink">
                Anti-Fake Live Camera with GPS &amp; Time Watermark
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                No old photos from the phone gallery. FastCC QR enforces live
                camera capture and automatically burns the exact date, time, and
                GPS location onto every inspection photo before signature.
              </p>

              <ul className="mt-4 space-y-2 text-sm text-ink">
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-action-green" aria-hidden="true" />
                  <span>
                    <strong>Gallery Upload Blocked:</strong> Prevents fake or
                    reused photos during shift handovers.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-alert-red" aria-hidden="true" />
                  <span>
                    <strong>Tamper-Evident Stamp:</strong> Watermarks
                    coordinates, timestamp, and Pass / Faulty status.
                  </span>
                </li>
              </ul>
            </div>

            {/* Mock UI: Live Watermarked Photo + Pass/Fail */}
            <div className="mt-6 rounded-lg border border-border bg-canvas p-4">
              <div className="flex items-center justify-between rounded-md border border-border bg-ink px-3 py-2 text-white">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-action-green" aria-hidden="true" />
                  <span className="font-mono text-[11px]">
                    LIVE PROOF · 19.0760° N, 72.8777° E
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-300">
                  08:42 IST
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-action-green/30 bg-action-green/10 font-mono text-xs font-semibold text-action-green">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  PASS · OK
                </div>
                <div className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-alert-red/30 bg-alert-red/10 font-mono text-xs font-semibold text-alert-red">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  FAULTY · ALERT
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Part 3: Closing the Loop Back to Managers */}
      <section
        aria-labelledby="audit-loop-heading"
        className="mt-10 rounded-xl border border-border bg-surface p-6 sm:p-8"
      >
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-utility-blue">
              Step 05 · Back to the Manager Dashboard
            </span>
            <h2
              id="audit-loop-heading"
              className="mt-1.5 text-2xl font-semibold tracking-tight text-ink"
            >
              Instant Faulty Alerts &amp; 1-Click FSSAI / ISO Audit PDFs
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Every worker submission updates your asset dashboard in real time.
              If a machine is marked <strong>Faulty</strong>, trigger a 1-tap
              WhatsApp alert to maintenance. When an auditor arrives, export
              chronological PDF reports with GPS photos and worker signatures in
              one click.
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row lg:flex-col">
            <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-canvas px-4 py-2.5 text-sm font-medium text-ink">
              <FileCheck2 className="h-4 w-4 text-action-green" aria-hidden="true" />
              1-Click Audit PDF &amp; CSV
            </div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-canvas px-4 py-2.5 text-sm font-medium text-ink">
              <AlertTriangle className="h-4 w-4 text-alert-red" aria-hidden="true" />
              WhatsApp Faulty Escalation
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Dual CTA */}
      <section className="mt-12 rounded-xl border border-border bg-canvas-muted/60 p-8 text-center sm:p-10">
        <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Try Both Sides Right Now
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-ink-muted">
          Test the manager Label Studio, preview the mobile worker scan view, or
          pick an industry template to start free.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/studio/demo"
            className="inline-flex items-center gap-2 rounded-md bg-action-green px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            Try Label Studio Demo
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/q/demo"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            Preview Worker Scan (/q/demo)
          </Link>
          <Link
            href="/templates"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            Browse Templates
          </Link>
        </div>
      </section>
    </main>
  );
}
