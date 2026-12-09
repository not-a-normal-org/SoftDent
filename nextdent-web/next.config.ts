import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // minimal, self-contained production image (only required runtime files)
  output: "standalone",
  // headless Chromium for prescription PDFs (lib/pdf-render.ts): loaded from
  // node_modules at runtime, not bundled — it resolves its own files by path
  serverExternalPackages: ["playwright-core"],
};

export default nextConfig;
