import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { AppFooter } from "@/components/AppFooter";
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
    "Draft a QR checklist, review each item, print equipment labels and collect browser inspections. Supervisors can review results and export inspection PDFs.",
  authors: [{ name: "Abdul Wahab", url: "https://qrfast.cc/about" }],
  publisher: "FastCC Corp.",
  openGraph: {
    type: "website",
    url: "https://qrfast.cc",
    siteName: "FastCC QR",
    title: "FastCC QR — Industrial QR SOP, Audit & Equipment Inspection Platform",
    description:
      "Draft a QR checklist, review each item, print equipment labels and collect browser inspections. Supervisors can review results and export inspection PDFs.",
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
      "Draft a QR checklist, review each item, print equipment labels and collect browser inspections. Supervisors can review results and export inspection PDFs.",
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
        <div className="min-w-0 flex-1 overflow-x-hidden">{children}</div>
        <AppFooter />
      </body>
    </html>
  );
}
