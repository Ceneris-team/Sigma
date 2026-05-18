import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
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
