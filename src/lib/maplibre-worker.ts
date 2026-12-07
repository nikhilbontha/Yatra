/**
 * Utility to reliably configure the MapLibre GL worker across Next.js Turbopack,
 * Webpack, development, and production environments.
 */
export function configureMapLibreWorker(maplibreglModule: any) {
  if (typeof window === "undefined" || !maplibreglModule) return;

  const origin = window.location.origin || "";
  const workerUrl = `${origin}/maplibre-gl-worker.mjs`;

  try {
    // 1. Direct function export (MapLibre v3+)
    if (typeof maplibreglModule.setWorkerUrl === "function") {
      maplibreglModule.setWorkerUrl(workerUrl);
    }

    // 2. config object on module namespace
    if (maplibreglModule.config && typeof maplibreglModule.config === "object") {
      maplibreglModule.config.WORKER_URL = workerUrl;
    }

    // 3. Check default export if present
    const defaultExport = maplibreglModule.default;
    if (defaultExport && defaultExport !== maplibreglModule) {
      if (typeof defaultExport.setWorkerUrl === "function") {
        defaultExport.setWorkerUrl(workerUrl);
      }
      if (defaultExport.config && typeof defaultExport.config === "object") {
        defaultExport.config.WORKER_URL = workerUrl;
      }
    }
  } catch (err) {
    console.warn("Could not configure MapLibre worker URL:", err);
  }
}

