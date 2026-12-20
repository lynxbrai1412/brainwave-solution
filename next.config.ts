import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Every route is authenticated and per-user, so we use classic dynamic rendering.
  cacheComponents: false,
  experimental: {
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
}

export default nextConfig
