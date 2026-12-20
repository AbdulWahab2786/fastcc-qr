"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { Footer } from "@/components/Footer";

function AppFooterInner() {
  const pathname = usePathname();
  if (pathname?.startsWith("/dashboard")) {
    return null;
  }
  return <Footer />;
}

export function AppFooter() {
  return (
    <Suspense fallback={null}>
      <AppFooterInner />
    </Suspense>
  );
}
