import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The offline service worker must never be cached, so updates reach phones at once.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] }];
  },
  experimental: {
    // Allow file uploads through Server Actions (default cap is 1 MB).
    serverActions: { bodySizeLimit: "55mb" },
  },
};

export default nextConfig;
