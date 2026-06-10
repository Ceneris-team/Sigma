import type { NextConfig } from "next";
import path from "path";

const backendInternal =
  process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:3001";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendInternal}/:path*`,
      },
    ];
  },
  // Evita que Next.js/Turbopack procese el barrel completo de 12K íconos
  experimental: {
    optimizePackageImports: ["@tabler/icons-react"],
  },
  turbopack: {
    root: path.resolve(__dirname),
    ignoreIssue: [
      {
        path: "**/postcss.config.mjs",
      },
    ],
  },
};

export default nextConfig;