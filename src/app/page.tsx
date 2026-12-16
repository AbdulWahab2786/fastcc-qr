import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeWorkbench } from "@/components/HomeWorkbench";
import { LandingShowcase } from "@/components/LandingShowcase";
import { DirectoriesMarquee } from "@/components/DirectoriesMarquee";

export const metadata: Metadata = {
  title:
    "FastCC QR — AI QR Agent, Industrial SOP & Equipment Inspection Platform",
  description:
    "AI-agent-powered QR SOPs, per-QR manager approval, live GPS-watermarked photo proof, 5-language worker checklists, WhatsApp faulty alerts, A4 sticker sheets, and 1-click FSSAI/ISO audit PDFs.",
  alternates: {
    canonical: "https://qrfast.cc/",
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "FastCC QR",
  alternateName: ["fastCC QR", "FastCC", "qrfast.cc"],
  url: "https://qrfast.cc",
  publisher: {
    "@type": "Organization",
    name: "FastCC Corp.",
    url: "https://qrfast.cc",
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "FastCC Corp.",
  alternateName: "FastCC QR",
  url: "https://qrfast.cc",
  logo: {
    "@type": "ImageObject",
    url: "https://qrfast.cc/icon-512.png",
    width: 512,
    height: 512,
  },
  email: "mawahab2786@gmail.com",
  founder: {
    "@type": "Person",
    name: "Abdul Wahab",
  },
};

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "FastCC QR",
  alternateName: "fastCC QR",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web, Android, iOS",
  url: "https://qrfast.cc",
  image: "https://qrfast.cc/icon-512.png",
  logo: "https://qrfast.cc/icon-512.png",
  email: "mawahab2786@gmail.com",
  description:
    "FastCC QR (qrfast.cc) is an industrial QR SOP, equipment inspection, and compliance audit SaaS platform with GPS-watermarked photo proof, duplicate-photo detection, 5-language worker checklists, native MCP server, real-time webhooks, A4 sticker sheets, and 1-click FSSAI/ISO audit PDFs.",
  featureList: [
    "Conversational AI Batch QR Agent (10–200+ QRs with Per-QR Approval)",
    "AI Video & Paper-to-SOP",
    "GPS-Stamped & Duplicate-Proof Photos",
    "Zero-App Scan & 4-Digit Staff PIN",
    "Native MCP Server & Scoped API Keys",
    "Real-Time HMAC Webhooks",
    "1-Click Audit PDF & A4 Bulk Print",
  ],
  publisher: {
    "@type": "Organization",
    name: "FastCC Corp.",
  },
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "What is FastCC QR?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "FastCC QR (qrfast.cc) is an industrial QR SOP, equipment inspection, and compliance audit platform built by FastCC Corp. Teams paste permanent QR stickers on machines, kitchens, and warehouse assets so workers can scan with zero app install, follow 5-language checklists, and submit GPS-stamped live photo proof.",
      },
    },
    {
      "@type": "Question",
      name: "Is FastCC QR a credit-card or payment QR tool?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "No. FastCC QR is a B2B industrial operations, SOP checklist, and equipment inspection platform (an AI-first CaoLiao QR Code alternative), not a payment or credit-card QR workflow.",
      },
    },
  ],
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
          __html: JSON.stringify(websiteJsonLd),
        }}
      />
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqJsonLd),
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
