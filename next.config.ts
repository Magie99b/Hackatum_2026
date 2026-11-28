import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Case cards, personalities and prompt files are read from disk at runtime,
  // so make sure they are bundled into the serverless functions on Vercel.
  outputFileTracingIncludes: {
    "/**": ["./data/**/*"],
  },
  // Dev server only: lets the app work when opened via the network IP
  // (e.g. from a phone) instead of localhost. Without it the page loads but
  // never becomes interactive. The IP changes with the network you're on.
  allowedDevOrigins: ["131.159.223.135"],
};

export default nextConfig;
