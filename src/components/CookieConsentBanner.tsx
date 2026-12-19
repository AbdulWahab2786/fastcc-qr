"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import posthog from "posthog-js";

export const COOKIE_CONSENT_KEY = "fastcc_cookie_consent";
export type CookieConsentChoice = "all" | "essential";

const CONSENT_CHANGE_EVENT = "fastcc:cookie-consent-change";
const OPEN_PREFERENCES_EVENT = "fastcc:open-cookie-preferences";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
const ANALYTICS_CONFIGURED = Boolean(POSTHOG_KEY || CLARITY_ID);

export function getStoredCookieConsent(): CookieConsentChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (val === "all" || val === "essential") return val;
    return null;
  } catch {
    return null;
  }
}

export function subscribeCookieConsent(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === COOKIE_CONSENT_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CONSENT_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CONSENT_CHANGE_EVENT, listener);
  };
}

function setStoredCookieConsent(choice: CookieConsentChoice): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
    } catch {
      // Ignore storage errors (e.g. private browsing).
    }
    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  }
}

export function openCookiePreferences(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_PREFERENCES_EVENT));
  }
}

export function CookiePreferencesButton() {
  return (
    <button
      type="button"
      onClick={openCookiePreferences}
      className="text-left hover:text-ink hover:underline"
    >
      Cookie Preferences
    </button>
  );
}

const subscribeNoop = () => () => {};

export function CookieConsentBanner() {
  const storedConsent = useSyncExternalStore(
    subscribeCookieConsent,
    getStoredCookieConsent,
    () => null,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [isReopened, setIsReopened] = useState(false);

  useEffect(() => {
    const onOpen = () => setIsReopened(true);
    window.addEventListener(OPEN_PREFERENCES_EVENT, onOpen);
    return () => {
      window.removeEventListener(OPEN_PREFERENCES_EVENT, onOpen);
    };
  }, []);

  const shouldShow =
    isHydrated &&
    (isReopened || (ANALYTICS_CONFIGURED && storedConsent === null));

  if (!shouldShow) {
    return null;
  }

  function handleAcceptAll() {
    setStoredCookieConsent("all");
    setIsReopened(false);
  }

  function handleRejectNonEssential() {
    setStoredCookieConsent("essential");
    try {
      posthog.opt_out_capturing();
      posthog.reset();
    } catch {
      // Non-blocking if PostHog was not initialized.
    }
    setIsReopened(false);
  }

  return (
    <aside
      role="dialog"
      aria-label="Cookie preferences"
      className="no-print fixed inset-x-0 bottom-4 z-50 mx-auto max-w-2xl px-4 print:hidden"
    >
      <div className="rounded-xl border border-border bg-surface p-4 shadow-xl sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">
              Cookie &amp; Analytics Preferences
            </p>
            <p className="text-xs leading-relaxed text-ink-muted">
              We use essential cookies for authentication and security. With
              your consent, we also use optional analytics (PostHog and
              Microsoft Clarity) to improve product reliability.{" "}
              <Link
                href="/privacy"
                className="font-medium text-ink underline hover:text-utility-blue"
              >
                Privacy Policy
              </Link>
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRejectNonEssential}
              className="min-h-10 rounded-lg border border-ink bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-muted"
            >
              Reject Non-Essential
            </button>
            <button
              type="button"
              onClick={handleAcceptAll}
              className="min-h-10 rounded-lg border border-ink bg-ink px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              Accept All
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
