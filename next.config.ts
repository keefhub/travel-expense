import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The screens of the removed solo mode. "/" offers the old trip, or opens a held one.
  async redirects() {
    return ["/expenses/new", "/expenses/:id", "/categories", "/trip/edit"].map((source) => ({
      source,
      destination: "/",
      permanent: false,
    }));
  },
};

export default nextConfig;
