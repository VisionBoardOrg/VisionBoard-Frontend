import type { NextConfig } from "next";
import { buildCsp } from "./lib/csp";

/**
 * Security headers applied to every response via Next.js static headers config.
 *
 * The CSP value is produced by lib/csp.ts — the single source of truth shared
 * with proxy.ts (Edge middleware).  Do not inline CSP directives here.
 */
const securityHeaders = [
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin-allow-popups",
  },
  {
    key: "Cross-Origin-Resource-Policy",
    value: "same-origin",
  },
  {
    key: "Reporting-Endpoints",
    value: 'csp-endpoint="/api/csp-report"',
  },
  {
    key: "Content-Security-Policy",
    // No nonce in static headers — 'strict-dynamic' allows Next.js chunk loading.
    value: buildCsp(),
  },
];

const nextConfig: NextConfig = {
  // Explicitly enable gzip/brotli compression — important when not behind a CDN
  compress: true,
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "@tiptap/react",
      "@tiptap/starter-kit",
      "motion",
      "@dnd-kit/core",
      "@dnd-kit/sortable",
      "recharts",
    ],
  },
  // instrumentation.js is enabled by default in Next.js 15+ — no flag needed.
  images: {
    remotePatterns: [
      // Google OAuth avatars
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "*.googleusercontent.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
