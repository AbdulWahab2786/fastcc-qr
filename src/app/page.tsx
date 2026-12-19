import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeWorkbench } from "@/components/HomeWorkbench";
import { LandingShowcase } from "@/components/LandingShowcase";
import { DirectoriesMarquee } from "@/components/DirectoriesMarquee";

export const metadata: Metadata = {
  title:
    "FastCC QR — AI QR Agent, Industrial SOP & Equipment Inspection Platform",
  description:
    "Draft a QR checklist, review each item, print equipment labels and collect browser inspections. Supervisors can review results and export inspection PDFs.",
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
    "FastCC QR helps teams review SOP drafts, print labels and collect equipment checks in a browser. A workspace may require a staff PIN.",
  featureList: [
    "Conversational AI Batch QR Agent (Up to 200 QRs by plan, with per-QR review)",
    "AI Video & Paper-to-SOP",
    "Inspection photos and matching-file flags",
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
        text: "FastCC QR helps teams review SOP drafts, print labels and collect equipment checks in a browser. A workspace may require a staff PIN.",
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
