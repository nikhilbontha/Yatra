import type { NextConfig } from "next";
import path from "path";

const isCapacitorBuild = process.env.CAPACITOR_BUILD === '1';

const nextConfig: NextConfig = {
  ...(isCapacitorBuild
    ? {
        output: 'export' as const,
        images: { unoptimized: true },
        typescript: { ignoreBuildErrors: true },
      }
    : {}),
  devIndicators: false,
  allowedDevOrigins: [
    "192.168.1.12",
    "192.168.1.71",
    "192.168.1.*",
    "192.168.*",
    "*.local",
    "localhost",
  ],
  turbopack: {
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

