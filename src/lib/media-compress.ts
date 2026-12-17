import { safeParseJson } from './safe-json';

export type CompressionQuality = 'saver' | 'balanced' | 'high';

export interface CompressedMediaResult {
  mediaType: 'photo' | 'video';
  originalBytes: number;
  optimizedBytes: number;
  savingsPercent: number;
  thumbnailUrl: string;
  optimizedDataUrl: string;
  videoDuration?: string;
  normalizedFile?: File;
}

const QUALITY_MAP: Record<CompressionQuality, { maxDim: number; jpegQuality: number }> = {
  saver: { maxDim: 960, jpegQuality: 0.6 },
  balanced: { maxDim: 1280, jpegQuality: 0.74 },
  high: { maxDim: 1600, jpegQuality: 0.84 },
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.round((base64.length * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    if (typeof FileReader === 'undefined') {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

function generateVideoPosterFallback(fileName: string, duration = 'Video'): string {
  const safeLabel = (fileName || 'Travel Video')
    .replace(/\.[^.]+$/, '')
    .replace(/[<>&"']/g, '')
    .slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#062E22"/><stop offset="100%" stop-color="#0F5B44"/></linearGradient></defs><rect width="480" height="360" fill="url(#g)"/><circle cx="240" cy="162" r="38" fill="rgba(255,255,255,0.18)" stroke="rgba(252,211,77,0.85)" stroke-width="3"/><polygon points="228,144 262,162 228,180" fill="#FCD34D"/><text x="240" y="236" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="16" font-weight="bold">${safeLabel}</text><text x="240" y="262" text-anchor="middle" fill="#FDE68A" font-family="sans-serif" font-size="13">${duration}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return new Blob([dataUrl], { type: 'application/octet-stream' });
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  if (header.includes(';base64')) {
    const binStr = atob(dataUrl.slice(commaIdx + 1));
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(dataUrl.slice(commaIdx + 1))], { type: mime });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function isRenderableImageDataUrl(url?: string): boolean {
  if (!url) return false;
  if (!url.startsWith('data:image/')) return false;
  if (url.startsWith('data:image/heic') || url.startsWith('data:image/heif')) return false;
  return url.length > 64;
}

function renderScaledCanvas(
  source: HTMLImageElement | HTMLVideoElement | ImageBitmap,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  jpegQuality: number
): string {
  const scale = Math.min(1, maxDim / Math.max(1, srcWidth, srcHeight));
  const w = Math.max(1, Math.round(srcWidth * scale));
  const h = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', jpegQuality);
    return isRenderableImageDataUrl(out) ? out : '';
  } catch {
    return '';
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function compressPhotoViaBitmap(
  file: File,
  maxDim: number,
  jpegQuality: number
): Promise<{ optimizedDataUrl: string; thumbnailUrl: string } | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return null;
  }
  let fullBitmap: ImageBitmap | null = null;
  let thumbBitmap: ImageBitmap | null = null;
  try {
    // Decode directly at target dimensions to avoid multi-hundred-MB full-res bitmaps on mobile
    try {
      fullBitmap = await createImageBitmap(file, {
        resizeWidth: maxDim,
        resizeQuality: 'high',
      });
    } catch {
      fullBitmap = await createImageBitmap(file);
    }
    const optimizedDataUrl = renderScaledCanvas(
      fullBitmap,
      fullBitmap.width || maxDim,
      fullBitmap.height || maxDim,
      maxDim,
      jpegQuality
    );
    if (!optimizedDataUrl) return null;

    let thumbnailUrl = '';
    try {
      thumbBitmap = await createImageBitmap(file, {
        resizeWidth: 360,
        resizeQuality: 'medium',
      });
      thumbnailUrl = renderScaledCanvas(
        thumbBitmap,
        thumbBitmap.width || 360,
        thumbBitmap.height || 360,
        360,
        0.65
      );
    } catch {
      thumbnailUrl = renderScaledCanvas(
        fullBitmap,
        fullBitmap.width || maxDim,
        fullBitmap.height || maxDim,
        360,
        0.65
      );
    }
    if (thumbnailUrl && thumbnailUrl.length > 100_000) {
      thumbnailUrl =
        renderScaledCanvas(
          thumbBitmap || fullBitmap,
          (thumbBitmap || fullBitmap).width || 260,
          (thumbBitmap || fullBitmap).height || 260,
          260,
          0.55
        ) || thumbnailUrl;
    }
    if (!thumbnailUrl) thumbnailUrl = optimizedDataUrl;
    return { optimizedDataUrl, thumbnailUrl };
  } catch {
    return null;
  } finally {
    fullBitmap?.close?.();
    thumbBitmap?.close?.();
  }
}

export async function saveLocalVideoToCache(noteId: string, file: Blob): Promise<boolean> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open('nikdhara-local-videos');
    const res = new Response(file, {
      headers: { 'Content-Type': file.type || 'video/mp4' },
    });
    await cache.put(`/local-video/${encodeURIComponent(noteId)}`, res);
    return true;
  } catch {
    return false;
  }
}

export async function loadLocalVideoUrlFromCache(noteId: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open('nikdhara-local-videos');
    const match = await cache.match(`/local-video/${encodeURIComponent(noteId)}`);
    if (!match) return null;
    const blob = await match.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function isVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(file.name || '');
}

export function isHeicFile(file: Blob, fileName?: string): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/heic' || mime === 'image/heif' || mime === 'image/heic-sequence' || mime === 'image/heif-sequence') {
    return true;
  }
  const name = fileName || (typeof File !== 'undefined' && file instanceof File ? file.name : '');
  return /\.(heic|heif)$/i.test(name || '');
}

let heicQueue: Promise<unknown> = Promise.resolve();

export async function convertHeicBlobToJpeg(blob: Blob, quality = 0.85): Promise<Blob> {
  if (typeof window === 'undefined') {
    throw new Error('HEIC conversion is only available in browser environments.');
  }
  const run = async (): Promise<Blob> => {
    const mod = await import('heic2any');
    const heic2any = (mod as any).default || mod;
    const converted = await heic2any({
      blob,
      toType: 'image/jpeg',
      quality,
    });
    const outBlob = Array.isArray(converted) ? converted[0] : converted;
    if (!(outBlob instanceof Blob) || outBlob.size === 0) {
      throw new Error('HEIC conversion produced an empty output.');
    }
    return outBlob;
  };
  const next = heicQueue.then(run, run);
  heicQueue = next.catch(() => {});
  return next;
}

function buildNormalizedJpegFile(dataUrl: string, originalName: string, fallback: File): File {
  const baseName = (originalName || 'photo').replace(/\.[^.]+$/, '') || 'photo';
  if (dataUrl && dataUrl.startsWith('data:image/jpeg')) {
    try {
      const blob = dataUrlToBlob(dataUrl);
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } catch {
      // fall through
    }
  }
  if (fallback.type === 'image/jpeg' && /\.jpe?g$/i.test(fallback.name)) {
    return fallback;
  }
  return new File([fallback], `${baseName}.jpg`, { type: 'image/jpeg' });
}

export async function normalizeVideoToMp4(file: File): Promise<File> {
  const baseName = (file.name || 'video').replace(/\.[^.]+$/, '') || 'video';
  const targetName = `${baseName}.mp4`;
  if (file.type === 'video/mp4' && /\.mp4$/i.test(file.name)) {
    return file;
  }
  // Transcode non-MP4 clips (e.g. webm/3gp/ogg) up to 25 MB when browser/WebView supports MP4 MediaRecorder
  const isAlreadyMp4Container =
    file.type === 'video/mp4' || /\.(mp4|m4v)$/i.test(file.name || '');
  if (
    !isAlreadyMp4Container &&
    file.size <= 25 * 1024 * 1024 &&
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof document !== 'undefined'
  ) {
    const mp4Mime = ['video/mp4;codecs=avc1', 'video/mp4'].find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    });
    if (mp4Mime) {
      const url = URL.createObjectURL(file);
      const vid = document.createElement('video');
      try {
        vid.muted = true;
        vid.playsInline = true;
        vid.src = url;
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('timeout')), 8000);
          vid.onloadeddata = () => {
            clearTimeout(t);
            resolve();
          };
          vid.onerror = () => {
            clearTimeout(t);
            reject(new Error('decode error'));
          };
        });
        const w = Math.min(1280, vid.videoWidth || 640);
        const h = Math.min(720, vid.videoHeight || 360);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx && typeof canvas.captureStream === 'function') {
          const stream = canvas.captureStream(24);
          const chunks: BlobPart[] = [];
          const rec = new MediaRecorder(stream, { mimeType: mp4Mime });
          rec.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) chunks.push(e.data);
          };
          const done = new Promise<Blob>((resolve) => {
            rec.onstop = () => resolve(new Blob(chunks, { type: 'video/mp4' }));
          });
          rec.start(250);
          await vid.play().catch(() => {});
          let rafId = 0;
          const draw = () => {
            if (vid.paused || vid.ended) return;
            ctx.drawImage(vid, 0, 0, w, h);
            rafId = requestAnimationFrame(draw);
          };
          draw();
          await new Promise<void>((resolve) => {
            const maxWait = setTimeout(() => resolve(), Math.min(45000, Math.max(5000, (vid.duration || 10) * 1200)));
            vid.onended = () => {
              clearTimeout(maxWait);
              resolve();
            };
          });
          cancelAnimationFrame(rafId);
          if (rec.state !== 'inactive') rec.stop();
          const outBlob = await done;
          if (outBlob.size > 0) {
            return new File([outBlob], targetName, { type: 'video/mp4' });
          }
        }
      } catch {
        // Fallback below to container/extension normalization
      } finally {
        vid.removeAttribute('src');
        vid.load();
        URL.revokeObjectURL(url);
      }
    }
  }
  return new File([file], targetName, { type: 'video/mp4' });
}

export async function compressMediaFile(
  file: File,
  quality: CompressionQuality = 'balanced'
): Promise<CompressedMediaResult> {
  const originalBytes = file.size;
  const preset = QUALITY_MAP[quality];
  const isVid = isVideoFile(file);

  // 200 MB limit guard
  if (originalBytes > 200 * 1024 * 1024) {
    const poster = isVid ? generateVideoPosterFallback(file.name, 'Video') : '';
    return {
      mediaType: isVid ? 'video' : 'photo',
      originalBytes,
      optimizedBytes: 24000,
      savingsPercent: 99,
      thumbnailUrl: poster,
      optimizedDataUrl: poster,
      videoDuration: isVid ? 'Video' : undefined,
      normalizedFile: isVid
        ? new File([file], `${(file.name || 'video').replace(/\.[^.]+$/, '')}.mp4`, { type: 'video/mp4' })
        : undefined,
    };
  }

  if (isVid) {
    const normalizedVideo = await normalizeVideoToMp4(file);
    const objectUrl =
      typeof URL !== 'undefined' && URL.createObjectURL
        ? URL.createObjectURL(normalizedVideo)
        : '';
    const video = typeof document !== 'undefined' ? document.createElement('video') : null;
    if (!objectUrl || !video) {
      const poster = generateVideoPosterFallback(normalizedVideo.name, 'Video');
      return {
        mediaType: 'video',
        originalBytes,
        optimizedBytes: estimateDataUrlBytes(poster),
        savingsPercent: 90,
        thumbnailUrl: poster,
        optimizedDataUrl: poster,
        videoDuration: 'Video',
        normalizedFile: normalizedVideo,
      };
    }
    try {
      const meta = await new Promise<{ thumb: string; duration: string }>((resolve) => {
        let settled = false;
        const finish = (thumb: string, duration: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          video.onloadedmetadata = null;
          video.onloadeddata = null;
          video.onseeked = null;
          video.onerror = null;
          resolve({ thumb, duration });
        };

        const timer = setTimeout(() => finish('', 'Video'), 5000);
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;
        video.src = objectUrl;

        const captureFrame = (durationStr: string) => {
          try {
            const thumb = renderScaledCanvas(
              video,
              video.videoWidth || 640,
              video.videoHeight || 360,
              480,
              0.72
            );
            finish(thumb, durationStr);
          } catch {
            finish('', durationStr);
          }
        };

        video.onloadedmetadata = () => {
          const secs = Math.max(0, Math.round(video.duration || 0));
          const mm = String(Math.floor(secs / 60)).padStart(2, '0');
          const ss = String(secs % 60).padStart(2, '0');
          const durationStr = secs > 0 ? `${mm}:${ss}` : 'Video';
          const seekTarget = secs > 1 ? Math.min(1, video.duration * 0.1) : 0;
          video.onloadeddata = () => {
            if (seekTarget <= 0) {
              captureFrame(durationStr);
            }
          };
          if (seekTarget > 0) {
            video.currentTime = seekTarget;
            video.onseeked = () => captureFrame(durationStr);
          }
        };

        video.onerror = () => finish('', 'Video');
      });

      const resolvedThumb = meta.thumb || generateVideoPosterFallback(normalizedVideo.name, meta.duration);
      const thumbBytes = estimateDataUrlBytes(resolvedThumb);
      const savingsPercent =
        originalBytes > 0
          ? Math.max(0, Math.min(99, Math.round(((originalBytes - thumbBytes) / originalBytes) * 100)))
          : 0;

      // Only inline tiny clips (<= 2 MB) as base64; larger MP4s stream directly via File/Drive without RAM bloat
      let playableDataUrl = resolvedThumb;
      if (normalizedVideo.size <= 2 * 1024 * 1024) {
        const readUrl = await readFileAsDataUrl(normalizedVideo);
        if (readUrl) playableDataUrl = readUrl;
      }

      return {
        mediaType: 'video',
        originalBytes,
        optimizedBytes: thumbBytes,
        savingsPercent,
        thumbnailUrl: resolvedThumb,
        optimizedDataUrl: playableDataUrl,
        videoDuration: meta.duration,
        normalizedFile: normalizedVideo,
      };
    } finally {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    }
  }

  // Try low-memory native createImageBitmap first (also works on devices with native HEIC codec)
  const nativeBitmapResult = await compressPhotoViaBitmap(file, preset.maxDim, preset.jpegQuality);
  if (nativeBitmapResult) {
    const optimizedBytes = estimateDataUrlBytes(nativeBitmapResult.optimizedDataUrl);
    const savingsPercent =
      originalBytes > 0
        ? Math.max(0, Math.min(98, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)))
        : 0;
    return {
      mediaType: 'photo',
      originalBytes,
      optimizedBytes,
      savingsPercent,
      thumbnailUrl: nativeBitmapResult.thumbnailUrl,
      optimizedDataUrl: nativeBitmapResult.optimizedDataUrl,
      normalizedFile: buildNormalizedJpegFile(nativeBitmapResult.optimizedDataUrl, file.name, file),
    };
  }

  // Auto-convert HEIC/HEIF images (when native codec is absent) to JPEG
  let workingFile: File = file;
  if (isHeicFile(file)) {
    try {
      const jpegBlob = await convertHeicBlobToJpeg(file, 0.68);
      const jpegName = (file.name || 'photo.heic').replace(/\.(heic|heif)$/i, '.jpg');
      workingFile = new File([jpegBlob], jpegName.endsWith('.jpg') ? jpegName : `${jpegName}.jpg`, {
        type: 'image/jpeg',
      });
      await new Promise((r) => setTimeout(r, 150));
      const convertedBitmap = await compressPhotoViaBitmap(workingFile, preset.maxDim, preset.jpegQuality);
      if (convertedBitmap) {
        const optimizedBytes = estimateDataUrlBytes(convertedBitmap.optimizedDataUrl);
        const savingsPercent =
          originalBytes > 0
            ? Math.max(0, Math.min(98, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)))
            : 0;
        return {
          mediaType: 'photo',
          originalBytes,
          optimizedBytes,
          savingsPercent,
          thumbnailUrl: convertedBitmap.thumbnailUrl,
          optimizedDataUrl: convertedBitmap.optimizedDataUrl,
          normalizedFile: buildNormalizedJpegFile(convertedBitmap.optimizedDataUrl, file.name, workingFile),
        };
      }
    } catch {
      // Continue with fallback handling if conversion fails
    }
  }

  // Photo compression using ObjectURL with safe FileReader fallback
  const photoObjectUrl =
    typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(workingFile) : '';
  try {
    if (photoObjectUrl) {
      try {
        const img = await loadImage(photoObjectUrl);
        const w = img.naturalWidth || img.width || 1200;
        const h = img.naturalHeight || img.height || 900;

        const optimizedDataUrl = renderScaledCanvas(img, w, h, preset.maxDim, preset.jpegQuality);
        let thumbnailUrl = renderScaledCanvas(img, w, h, 360, 0.65);
        if (thumbnailUrl && thumbnailUrl.length > 100_000) {
          thumbnailUrl = renderScaledCanvas(img, w, h, 260, 0.55) || thumbnailUrl;
        }
        if (!thumbnailUrl) thumbnailUrl = optimizedDataUrl;

        if (optimizedDataUrl) {
          const optimizedBytes = estimateDataUrlBytes(optimizedDataUrl);
          const savingsPercent =
            originalBytes > 0
              ? Math.max(0, Math.min(98, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)))
              : 0;

          return {
            mediaType: 'photo',
            originalBytes,
            optimizedBytes,
            savingsPercent,
            thumbnailUrl,
            optimizedDataUrl,
            normalizedFile: buildNormalizedJpegFile(optimizedDataUrl, file.name, workingFile),
          };
        }
      } catch {
        // Fallback below if WebView image decode or canvas export fails
      }
    }

    // If native decode failed and file wasn't explicitly tagged as HEIC, try HEIC-to-JPEG conversion once
    if (workingFile === file && !isHeicFile(file)) {
      try {
        const jpegBlob = await convertHeicBlobToJpeg(file, 0.86);
        const jpegFile = new File([jpegBlob], `${(file.name || 'photo').replace(/\.[^.]+$/, '')}.jpg`, {
          type: 'image/jpeg',
        });
        const retryBitmap = await compressPhotoViaBitmap(jpegFile, preset.maxDim, preset.jpegQuality);
        if (retryBitmap) {
          const optimizedBytes = estimateDataUrlBytes(retryBitmap.optimizedDataUrl);
          const savingsPercent =
            originalBytes > 0
              ? Math.max(0, Math.min(98, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)))
              : 0;
          return {
            mediaType: 'photo',
            originalBytes,
            optimizedBytes,
            savingsPercent,
            thumbnailUrl: retryBitmap.thumbnailUrl,
            optimizedDataUrl: retryBitmap.optimizedDataUrl,
            normalizedFile: buildNormalizedJpegFile(retryBitmap.optimizedDataUrl, file.name, jpegFile),
          };
        }
      } catch {
        // Not a HEIC file or conversion failed
      }
    }

    const fallbackDataUrl = await readFileAsDataUrl(workingFile);
    if (fallbackDataUrl) {
      try {
        const img = await loadImage(fallbackDataUrl);
        const w = img.naturalWidth || img.width || 1200;
        const h = img.naturalHeight || img.height || 900;
        const optimizedDataUrl =
          renderScaledCanvas(img, w, h, preset.maxDim, preset.jpegQuality) || fallbackDataUrl;
        let thumbnailUrl = renderScaledCanvas(img, w, h, 360, 0.65);
        if (thumbnailUrl && thumbnailUrl.length > 100_000) {
          thumbnailUrl = renderScaledCanvas(img, w, h, 260, 0.55) || thumbnailUrl;
        }
        if (!thumbnailUrl) thumbnailUrl = optimizedDataUrl;
        const optimizedBytes = estimateDataUrlBytes(optimizedDataUrl);
        const savingsPercent =
          originalBytes > 0 && optimizedBytes < originalBytes
            ? Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)
            : 0;
        return {
          mediaType: 'photo',
          originalBytes,
          optimizedBytes,
          savingsPercent,
          thumbnailUrl,
          optimizedDataUrl,
          normalizedFile: buildNormalizedJpegFile(optimizedDataUrl, file.name, workingFile),
        };
      } catch {
        // Ignore if fallbackDataUrl cannot be decoded into Image
      }
    }
    const fallbackBytes = fallbackDataUrl ? estimateDataUrlBytes(fallbackDataUrl) : originalBytes;
    const safeFallbackThumb =
      isRenderableImageDataUrl(fallbackDataUrl) && fallbackDataUrl.length <= 250_000
        ? fallbackDataUrl
        : '';
    return {
      mediaType: 'photo',
      originalBytes,
      optimizedBytes: fallbackBytes,
      savingsPercent:
        originalBytes > 0 && fallbackBytes < originalBytes
          ? Math.round(((originalBytes - fallbackBytes) / originalBytes) * 100)
          : 0,
      thumbnailUrl: safeFallbackThumb,
      optimizedDataUrl: fallbackDataUrl,
    };
  } finally {
    if (photoObjectUrl) URL.revokeObjectURL(photoObjectUrl);
  }
}

import { isCapacitorNative } from './capacitor-native';
import { getLocalSyncBaseUrl } from './local-sync';

export async function probeMediaServerReachable(): Promise<boolean> {
  const baseUrl = getLocalSyncBaseUrl();
  if (isCapacitorNative() && !baseUrl) return false;
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;
    try {
      const res = await fetch(`${baseUrl}/api/media`, {
        method: 'OPTIONS',
        signal: controller?.signal,
      });
      return res.ok || res.status === 204;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

export async function uploadOriginalMediaToServer(
  memoryId: string,
  file: File
): Promise<{ url: string; sizeBytes: number } | null> {
  const baseUrl = getLocalSyncBaseUrl();
  // On Capacitor APK without a reachable PC sync server, fall back to IndexedDB cleanly
  if (isCapacitorNative() && !baseUrl) return null;
  try {
    const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB chunks keep browser & server RAM flat even on 500MB+ videos
    if (file.size > CHUNK_SIZE) {
      const extMatch = /\.[^.]+$/.exec(file.name || '');
      const ext = extMatch ? extMatch[0].toLowerCase() : file.type.startsWith('video/') ? '.mp4' : '.jpg';
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      let finalResult: { url: string; sizeBytes: number } | null = null;

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(file.size, start + CHUNK_SIZE);
        const slice = file.slice(start, end);
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        // Fail fast on chunk 0 if the local PC server is unreachable (e.g. away from home Wi-Fi)
        const timeoutMs = i === 0 ? 3500 : 15000;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        let res: Response;
        try {
          res = await fetch(
            `${baseUrl}/api/media?id=${encodeURIComponent(memoryId)}&chunk=${i}&totalChunks=${totalChunks}&ext=${encodeURIComponent(ext)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: slice,
              signal: controller?.signal,
            }
          );
        } finally {
          if (timer) clearTimeout(timer);
        }
        if (!res.ok) return null;
        const json = await safeParseJson<any>(res);
        if (json?.url) {
          finalResult = { url: json.url, sizeBytes: json.sizeBytes || file.size };
        }
        // Yield briefly so Chrome GC can reclaim the 2 MB slice before the next chunk
        if (i % 4 === 3) {
          await new Promise((r) => setTimeout(r, 15));
        }
      }
      return finalResult;
    }

    const formData = new FormData();
    formData.append('id', memoryId);
    formData.append('file', file);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api/media`, {
        method: 'POST',
        body: formData,
        signal: controller?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) return null;
    const json = await safeParseJson<any>(res);
    if (json?.url) {
      return { url: json.url, sizeBytes: json.sizeBytes || file.size };
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteOriginalMediaFromServer(memoryId: string): Promise<void> {
  try {
    const baseUrl = getLocalSyncBaseUrl();
    if (isCapacitorNative() && !baseUrl) return;
    await fetch(`${baseUrl}/api/media?id=${encodeURIComponent(memoryId)}`, { method: 'DELETE' });
  } catch {}
}
