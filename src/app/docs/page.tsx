import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { DocsClient } from "@/components/docs/DocsClient";

export const metadata: Metadata = {
  title: "FastCC QR API & MCP Documentation — Developer & AI Agent Hub",
  description:
    "Developer and AI agent documentation for FastCC QR (qrfast.cc): Streamable HTTP MCP server (/api/mcp), REST API v1, signed HMAC webhooks, rate limits, and OpenAPI 3.1.0.",
  alternates: {
    canonical: "https://qrfast.cc/docs",
  },
  openGraph: {
    type: "website",
    url: "https://qrfast.cc/docs",
    siteName: "FastCC QR",
    title: "FastCC QR API & MCP Documentation",
    description:
      "Connect Claude, Cursor, Windsurf, ChatGPT, or n8n to shop-floor QR SOPs, frontline inspection logs, and real-time signed webhooks.",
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
    title: "FastCC QR API & MCP Documentation",
    description:
      "Streamable HTTP MCP server, REST API v1, signed HMAC webhooks, and OpenAPI 3.1.0 for FastCC QR.",
    images: ["https://qrfast.cc/icon-512.png"],
  },
};

function readLlmsFullMarkdown(): string {
  const filePath = path.join(process.cwd(), "public", "llms-full.txt");
  return fs.readFileSync(filePath, "utf8");
}

export default function DocsPage() {
  const llmsFullMarkdown = readLlmsFullMarkdown();
  return <DocsClient llmsFullMarkdown={llmsFullMarkdown} />;
}
