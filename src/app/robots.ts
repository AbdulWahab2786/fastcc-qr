import type { MetadataRoute } from "next";

const AI_AND_SEARCH_CRAWLERS = [
  "Googlebot",
  "Google-Extended",
  "GoogleOther",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "Claude-SearchBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Applebot",
  "Applebot-Extended",
  "Bingbot",
  "FacebookBot",
  "meta-externalagent",
  "meta-externalfetcher",
  "CCBot",
  "Bytespider",
  "Amazonbot",
  "cohere-ai",
  "DuckAssistBot",
  "YouBot",
  "MistralAI-User",
  "GrokBot",
  "xAI-Grok",
  "AI2Bot",
  "Diffbot",
  "omgili",
  "Timpibot",
];

const PRIVATE_PATHS = ["/api/", "/dashboard", "/studio/", "/agent", "/q/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: AI_AND_SEARCH_CRAWLERS,
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
    ],
    sitemap: "https://qrfast.cc/sitemap.xml",
  };
}
