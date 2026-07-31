import type { NextConfig } from "next";

/**
 * Security headers (defense-in-depth; also useful when no reverse proxy
 * injects them). The app is fully self-contained — no external scripts,
 * styles or fonts — so the CSP can stay tight:
 * - `unsafe-inline` script/style is required by Next.js App Router hydration
 *   (inline RSC payload) and React inline styles.
 * - `unsafe-eval` is dev-only (react-refresh); never sent in production.
 * - `frame-ancestors 'none'` + X-Frame-Options: the app is never embedded.
 * - HSTS is ignored over plain HTTP and applies behind the TLS proxy.
 */
const isDev = process.env.NODE_ENV === "development";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  // Standalone output for small Docker production images (Coolify/VPS friendly).
  output: "standalone",
  // Business app: avoid leaking build info.
  poweredByHeader: false,
  eslint: {
    // Linting runs as an explicit CI/dev step (`pnpm lint`), not during build.
    ignoreDuringBuilds: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
