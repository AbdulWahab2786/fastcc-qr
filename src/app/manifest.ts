import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FastCC QR — Industrial SOP & Inspection QR Codes",
    short_name: "FastCC QR",
    description:
      "Draft a QR checklist, review each item, print equipment labels and collect browser inspections. Supervisors can review results and export inspection PDFs.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
