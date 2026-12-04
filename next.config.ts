import type { NextConfig } from "next";

/**
 * `STATIC_EXPORT=1 npm run build` (or `npm run export`) writes a self-contained website to `out/`,
 * the form the app is published in as a Claude artifact. Static exports don't support Cache
 * Components / Partial Prefetching, and assets use relative paths so the site works under any sub-path.
 */
const staticExport = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  ...(staticExport
    ? { output: "export", assetPrefix: "./", images: { unoptimized: true } }
    : { cacheComponents: true, partialPrefetching: true }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
