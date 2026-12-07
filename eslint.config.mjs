import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Capacitor Android assets & build outputs:
    "android/app/src/main/assets/**",
    "android/app/build/**",
    "android/.gradle/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "public/maplibre-gl-worker.mjs",
    "public/sw.js",
  ]),
]);

export default eslintConfig;
