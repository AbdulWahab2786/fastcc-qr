import Link from "next/link";
import { CookiePreferencesButton } from "@/components/CookieConsentBanner";

export function Footer() {
  return (
    <footer
      id="compare"
      className="no-print mt-auto border-t border-border bg-surface print:hidden"
    >
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/fastcc-logo.png"
                alt="FastCC QR"
                width={24}
                height={24}
                className="h-6 w-6 rounded border border-border bg-white object-contain p-0.5"
              />
              <span className="text-sm font-semibold text-ink">FastCC QR</span>
              <span className="rounded border border-border bg-canvas-muted px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                Operations
              </span>
            </div>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-muted">
              AI-agent-powered operations QR platform for SMB shop floors:
              describe your fleet or facility, approve every SOP, and deploy
              10–200+ permanent QR labels in minutes.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">
              Product
            </h3>
            <ul className="mt-2.5 space-y-2 text-xs text-ink-muted">
              <li>
                <Link href="/agent" className="hover:text-ink hover:underline">
                  AI QR Agent
                </Link>
              </li>
              <li>
                <Link href="/how-it-works" className="hover:text-ink hover:underline">
                  How It Works
                </Link>
              </li>
              <li>
                <Link href="/templates" className="hover:text-ink hover:underline">
                  Templates
                </Link>
              </li>
              <li>
                <Link href="/studio/demo" className="hover:text-ink hover:underline">
                  Label Studio
                </Link>
              </li>
              <li>
                <Link href="/q/demo" className="hover:text-ink hover:underline">
                  Worker View
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="hover:text-ink hover:underline">
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/docs" className="hover:text-ink hover:underline">
                  Docs &amp; API
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">
              Compare
            </h3>
            <ul className="mt-2.5 space-y-2 text-xs text-ink-muted">
              <li>
                <Link href="/compare/sopx" className="hover:text-ink hover:underline">
                  FastCC QR vs. SOPX
                </Link>
              </li>
              <li>
                <Link href="/compare/clappia" className="hover:text-ink hover:underline">
                  FastCC QR vs. Clappia
                </Link>
              </li>
              <li>
                <Link href="/compare/uniqode" className="hover:text-ink hover:underline">
                  FastCC QR vs. Uniqode
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink">
              Company &amp; Legal
            </h3>
            <ul className="mt-2.5 space-y-2 text-xs text-ink-muted">
              <li>
                <Link href="/about" className="hover:text-ink hover:underline">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-ink hover:underline">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-ink hover:underline">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-ink hover:underline">
                  Terms &amp; Conditions
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-ink hover:underline">
                  Refund Policy
                </Link>
              </li>
              <li>
                <CookiePreferencesButton />
              </li>
              <li>
                <a
                  href="mailto:mawahab2786@gmail.com"
                  className="hover:text-ink hover:underline"
                >
                  mawahab2786@gmail.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-border pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; 2026 FastCC Corp. All rights reserved.</p>
          <p>Built with ❤️ in Hyderabad</p>
        </div>
      </div>
    </footer>
  );
}
