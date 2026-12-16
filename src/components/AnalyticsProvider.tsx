"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Script from "next/script";
import posthog from "posthog-js";
import {
  CookieConsentBanner,
  getStoredCookieConsent,
  subscribeCookieConsent,
} from "@/components/CookieConsentBanner";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;

/**
 * Safely captures a custom analytics event only when the user has granted
 * full cookie consent (`fastcc_cookie_consent === "all"`).
 */
export function trackEvent(
  event: string,
  props?: Record<string, unknown>,
): void {
  try {
    if (
      typeof window === "undefined" ||
      !POSTHOG_KEY ||
      getStoredCookieConsent() !== "all"
    ) {
      return;
    }
    posthog.capture(event, props);
  } catch {
    // Non-blocking analytics failure.
  }
}

export function AnalyticsProvider() {
  const consent = useSyncExternalStore(
    subscribeCookieConsent,
    getStoredCookieConsent,
    () => null,
  );
  const posthogInitRef = useRef(false);
  const hasFullConsent = consent === "all";

  useEffect(() => {
    if (!POSTHOG_KEY) return;
    try {
      if (hasFullConsent) {
        if (!posthogInitRef.current) {
          posthog.init(POSTHOG_KEY, {
            api_host: POSTHOG_HOST,
            capture_pageview: true,
          });
          posthogInitRef.current = true;
        } else {
          posthog.opt_in_capturing();
        }
      } else if (posthogInitRef.current) {
        posthog.opt_out_capturing();
        posthog.reset();
      }
    } catch {
      // Never block rendering if analytics fails to initialize.
    }
  }, [hasFullConsent]);

  return (
    <>
      {hasFullConsent && CLARITY_ID ? (
        <Script
          id="microsoft-clarity"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(CLARITY_ID)});`,
          }}
        />
      ) : null}
      <CookieConsentBanner />
    </>
  );
}
