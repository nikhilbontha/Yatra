import type { NextConfig } from "next";
import fs from "fs";
import path from "path";

function resolveAppVersion(): string {
  try {
    const gradlePath = path.resolve(__dirname, "android", "app", "build.gradle");
    if (fs.existsSync(gradlePath)) {
      const gradle = fs.readFileSync(gradlePath, "utf8");
      const nameMatch = gradle.match(/versionName\s+["']([^"']+)["']/);
      const codeMatch = gradle.match(/versionCode\s+(\d+)/);
      if (nameMatch?.[1]) {
        return codeMatch?.[1] ? `${nameMatch[1]} (${codeMatch[1]})` : nameMatch[1];
      }
    }
  } catch { }
  try {
    const pkgPath = path.resolve(__dirname, "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (pkg?.version) return String(pkg.version);
  } catch { }
  return "0.1.0";
}

const isCapacitorBuild = process.env.CAPACITOR_BUILD === '1';

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: resolveAppVersion(),
  },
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

