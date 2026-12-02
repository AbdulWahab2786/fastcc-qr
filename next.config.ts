import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "fastcc-qr.vercel.app",
          },
        ],
        destination: "https://qrfast.cc/:path*",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "www.qrfast.cc",
          },
        ],
        destination: "https://qrfast.cc/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
