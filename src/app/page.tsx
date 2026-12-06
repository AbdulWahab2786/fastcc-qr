import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeWorkbench } from "@/components/HomeWorkbench";
import { LandingShowcase } from "@/components/LandingShowcase";
import { DirectoriesMarquee } from "@/components/DirectoriesMarquee";

export const metadata: Metadata = {
  title:
    "FastCC QR — Industrial QR SOP, Audit & Equipment Inspection Platform",
  description:
    "QR SOPs, live GPS-watermarked photo proof, 5-language worker checklists, WhatsApp faulty alerts, A4 sticker sheets, and 1-click FSSAI/ISO audit PDFs for Indian factories, cloud kitchens, and warehouses.",
  alternates: {
    canonical: "https://qrfast.cc/",
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "FastCC Corp.",
  url: "https://qrfast.cc",
  logo: "https://qrfast.cc/icon-512.png",
  email: "wahab@qrfast.cc",
};

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "FastCC QR",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: "https://qrfast.cc",
  logo: "https://qrfast.cc/icon-512.png",
  email: "wahab@qrfast.cc",
  description:
    "Industrial QR SOP, audit & equipment inspection platform with GPS-watermarked photo proof, 5-language worker checklists, A4 sticker sheets, and 1-click FSSAI/ISO audit PDFs.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
};

interface HomePageProps {
  searchParams: Promise<{ template?: string }>;
}

async function HomeContent({ searchParams }: HomePageProps) {
  const { template } = await searchParams;
  return <HomeWorkbench initialTemplateId={template} />;
}

export default function HomePage({ searchParams }: HomePageProps) {
  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(softwareApplicationJsonLd),
        }}
      />
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
            <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
          </div>
        }
      >
        <HomeContent searchParams={searchParams} />
      </Suspense>
      <LandingShowcase />
      <DirectoriesMarquee />
    </main>
  );
}
