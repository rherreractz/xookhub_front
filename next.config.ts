import type { NextConfig } from "next";

const nextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://localhost/api/v1/:path*", 
      },
    ];
  },
};
export default nextConfig;