import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone output for small Docker production images (Coolify/VPS friendly).
  output: "standalone",
  // Business app: avoid leaking build info.
  poweredByHeader: false,
  eslint: {
    // Linting runs as an explicit CI/dev step (`pnpm lint`), not during build.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
