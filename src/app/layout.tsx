import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  weight: "400",
  variable: "--font-serif-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://qrfast.cc"),
  applicationName: "FastCC QR",
  title: "FastCC QR — AI QR Agent & Industrial SOP Inspection Platform",
  description:
    "AI-agent-powered QR SOP & frontline inspection platform: describe your fleet or facility, clarify requirements, approve every SOP, and print 10–200+ QRs in minutes.",
  authors: [{ name: "Abdul Wahab", url: "https://qrfast.cc/about" }],
  publisher: "FastCC Corp.",
  openGraph: {
    type: "website",
    url: "https://qrfast.cc",
    siteName: "FastCC QR",
    title: "FastCC QR — Industrial QR SOP, Audit & Equipment Inspection Platform",
    description:
      "Create permanent machine QR codes in seconds. Workers scan with zero app or login, capture GPS-stamped photos, and managers export 1-click audit PDFs.",
    images: [
      {
        url: "https://qrfast.cc/icon-512.png",
        width: 512,
        height: 512,
        alt: "FastCC QR Logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "FastCC QR — Industrial QR SOP & Equipment Inspection Platform",
    description:
      "Permanent machine QR codes, GPS-stamped photo proof, 5-language worker checklists, MCP server & 1-click audit PDFs.",
    images: ["https://qrfast.cc/icon-512.png"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <head>
        <link
          rel="alternate"
          type="text/plain"
          href="/llms.txt"
          title="LLMs.txt"
        />
      </head>
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <AnalyticsProvider />
        <Navbar />
        <div className="flex-1">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
