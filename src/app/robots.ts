import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/dashboard", "/studio/"],
      },
    ],
    sitemap: "https://qrfast.cc/sitemap.xml",
  };
}
