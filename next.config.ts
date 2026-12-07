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
    : {
        async headers() {
          return [
            {
              source: '/api/:path*',
              headers: [
                { key: 'Access-Control-Allow-Origin', value: '*' },
                { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PATCH, DELETE, OPTIONS' },
                {
                  key: 'Access-Control-Allow-Headers',
                  value: 'Content-Type, Authorization, X-Nikdhara-Local-User',
                },
              ],
            },
          ];
        },
      }),
  devIndicators: false,
  allowedDevOrigins: [
    "10.162.38.167",
    "10.162.*",
    "192.168.31.76",
    "192.168.31.*",
    "192.168.1.12",
    "192.168.1.71",
    "192.168.1.*",
    "192.168.*",
    "*.local",
    "*.lhr.life",
    "*.app.lhr.life",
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

