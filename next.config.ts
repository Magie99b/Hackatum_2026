import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Case cards, personalities and prompt files are read from disk at runtime,
  // so make sure they are bundled into the serverless functions on Vercel.
  outputFileTracingIncludes: {
    "/**": ["./data/**/*"],
  },
};

export default nextConfig;
