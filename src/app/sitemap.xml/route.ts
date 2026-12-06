import { COMPARISON_LIST } from "@/data/comparisons";
import { getAllSeoTemplates } from "@/data/seo-templates";

const CANONICAL_BASE_URL = "https://qrfast.cc";

interface SitemapEntry {
  url: string;
  changeFrequency: "weekly" | "monthly" | "yearly";
  priority: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildSitemapXml(entries: SitemapEntry[]): string {
  const urlNodes = entries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.url)}</loc>\n    <changefreq>${entry.changeFrequency}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

/** Serves the canonical XML sitemap without Content-Disposition headers. */
export async function GET() {
  const staticRoutes: SitemapEntry[] = [
    { url: `${CANONICAL_BASE_URL}/`, changeFrequency: "weekly", priority: 1.0 },
    {
      url: `${CANONICAL_BASE_URL}/how-it-works`,
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_BASE_URL}/templates`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_BASE_URL}/pricing`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${CANONICAL_BASE_URL}/docs`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_BASE_URL}/about`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${CANONICAL_BASE_URL}/contact`,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${CANONICAL_BASE_URL}/privacy`,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_BASE_URL}/terms`,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_BASE_URL}/refund-policy`,
      changeFrequency: "yearly",
      priority: 0.4,
    },
  ];

  const templateRoutes: SitemapEntry[] = getAllSeoTemplates().map(
    (template) => ({
      url: `${CANONICAL_BASE_URL}/templates/${template.slug}`,
      changeFrequency: "monthly",
      priority: 0.8,
    }),
  );

  const compareRoutes: SitemapEntry[] = COMPARISON_LIST.map((item) => ({
    url: `${CANONICAL_BASE_URL}/compare/${item.slug}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const xml = buildSitemapXml([
    ...staticRoutes,
    ...templateRoutes,
    ...compareRoutes,
  ]);

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
