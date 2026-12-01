import type { MetadataRoute } from "next";
import { COMPARISON_LIST } from "@/data/comparisons";
import { getAllSeoTemplates } from "@/data/seo-templates";

const CANONICAL_BASE_URL = "https://qrfast.cc";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${CANONICAL_BASE_URL}/`,
      changeFrequency: "weekly",
      priority: 1.0,
    },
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

  const templateRoutes: MetadataRoute.Sitemap = getAllSeoTemplates().map(
    (template) => ({
      url: `${CANONICAL_BASE_URL}/templates/${template.slug}`,
      changeFrequency: "monthly",
      priority: 0.8,
    }),
  );

  const compareRoutes: MetadataRoute.Sitemap = COMPARISON_LIST.map((item) => ({
    url: `${CANONICAL_BASE_URL}/compare/${item.slug}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...staticRoutes, ...templateRoutes, ...compareRoutes];
}
