import type { NextConfig } from "next";

const backendOrigin = (
  process.env.BACKEND_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const NOINDEX_HEADER = [
  {
    key: "X-Robots-Tag",
    value: "noindex, nofollow, noarchive",
  },
];

const PRIVATE_ROUTE_PATTERNS = [
  "/api/:path*",
  "/dashboard/:path*",
  "/platform/:path*",
  "/school/:path*",
  "/teacher/:path*",
  "/student/:path*",
  "/parent/:path*",
  "/settings/:path*",
  "/forgot-password",
  "/reset-password",
  "/staff/:path*",
  "/accept-staff-invite",
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  images: {
    unoptimized: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      ...PRIVATE_ROUTE_PATTERNS.map((source) => ({
        source,
        headers: NOINDEX_HEADER,
      })),
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
