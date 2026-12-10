import type { AtlasDestination } from './atlas-data';
import {
  getCanonicalDestinations,
  getCanonicalMeta,
  getCategoryFallbackImage,
  resolveCanonicalDestinationId,
  resolveDestinationImage,
  VERIFIED_LOCAL_CARD_IMAGES,
} from './destination-classification';
import type { ImageProviderName, ProviderImageCandidate } from './image-providers';
import { scopeStorageKey } from './user-isolation';
import { safeParseJson } from './safe-json';
import { isCapacitorNative } from './capacitor-native';
import discoveredImagesJson from '../data/discovered-destination-images.json';

function resolveDestinationImageApiUrl(queryString: string): string {
  const path = `/api/destination-images?${queryString}`;
  if (isCapacitorNative()) {
    const base = (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
    return base ? `${base}${path}` : path;
  }
  return path;
}

const DISCOVERED_STATIC_IMAGES = discoveredImagesJson as Record<
  string,
  {
    provider: ImageProviderName;
    providerImageId: string;
    originalImageUrl: string;
    displayImageUrl: string;
    thumbnailUrl: string;
    photographerName?: string;
    sourcePageUrl?: string;
    licenseName?: string;
    attributionText?: string;
    matchConfidence: number;
  }
>;

let cachedRepeatedUrls: Set<string> | null = null;
export function getRepeatedGenericUrls(): Set<string> {
  if (cachedRepeatedUrls) return cachedRepeatedUrls;
  const counts = new Map<string, number>();
  for (const d of getCanonicalDestinations()) {
    const img = (d.image || '').trim();
    if (img) counts.set(img, (counts.get(img) || 0) + 1);
  }
  cachedRepeatedUrls = new Set(
    Array.from(counts.entries())
      .filter(([, count]) => count > 2)
      .map(([url]) => url)
  );
  return cachedRepeatedUrls;
}

export type ImageSelectionMode = 'automatic' | 'manual';
export type ImageScopeType = 'destination' | 'personal';
export type ImageVerificationStatus = 'verified' | 'auto_matched' | 'user_uploaded' | 'fallback';

export interface DestinationImageRecord {
  imageId: string;
  destinationId: string;
  provider: ImageProviderName | 'user-upload' | 'category-fallback';
  providerImageId: string;
  originalImageUrl: string;
  displayImageUrl: string;
  thumbnailUrl: string;
  photographerName?: string;
  photographerProfileUrl?: string;
  sourcePageUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  attributionText?: string;
  imageWidth?: number;
  imageHeight?: number;
  imageFormat?: string;
  imageRole: 'cover' | 'hero' | 'card' | 'gallery' | 'thumbnail' | 'itinerary' | 'day-plan' | 'map-preview';
  matchConfidence: number;
  verificationStatus: ImageVerificationStatus;
  selectionMode: ImageSelectionMode;
  imageScope: ImageScopeType;
  selectedByUserId?: string;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastVerifiedAt: string;
}

const PUBLIC_AUTO_CACHE_KEY = 'nikdhara_dest_auto_images_v2';
const PERSONAL_OVERRIDE_BASE_KEY = 'nikdhara_personal_image_overrides_v1';

const inflightDiscoveries = new Map<string, Promise<DestinationImageRecord | null>>();

const MEMORY_STORE = new Map<string, string>();

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(key)
        : MEMORY_STORE.get(key) ?? null;
    if (raw) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    const serialized = JSON.stringify(value);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    } else {
      MEMORY_STORE.set(key, serialized);
    }
  } catch {}
}

export function getPublicAutoImageCache(): Record<string, DestinationImageRecord> {
  return safeReadJson<Record<string, DestinationImageRecord>>(PUBLIC_AUTO_CACHE_KEY, {});
}

export function getPersonalImageOverrides(): Record<string, DestinationImageRecord> {
  return safeReadJson<Record<string, DestinationImageRecord>>(
    scopeStorageKey(PERSONAL_OVERRIDE_BASE_KEY),
    {}
  );
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

export function findCanonicalDestination(nameOrId?: string): AtlasDestination | undefined {
  if (!nameOrId) return undefined;
  const trimmed = nameOrId.trim();
  if (!trimmed) return undefined;
  const all = getCanonicalDestinations();

  // Split multi-destination inputs like "kedernath / bardinath / hairdwar" or "Tirupati, Srikalahasti"
  const parts = trimmed
    .split(/[/,&→+]+|\band\b/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const candidates = parts.length > 1 ? [trimmed, ...parts] : [trimmed];

  for (const part of candidates) {
    const canonicalId = resolveCanonicalDestinationId(part);
    const byId = all.find((d) => d.id === canonicalId);
    if (byId) return byId;

    const low = part.toLowerCase();
    const exact =
      all.find((d) => d.name.toLowerCase() === low || (d.shortName || '').toLowerCase() === low) ||
      all.find((d) => {
        const base = (d.shortName || d.name.split('(')[0]).trim().toLowerCase();
        return base.length >= 4 && (d.name.toLowerCase().includes(low) || low.includes(base));
      });
    if (exact) return exact;
  }

  // Fuzzy fallback for typos (e.g. "kedernath" -> "kedarnath", "tirupathi" -> "tirupati")
  let bestMatch: AtlasDestination | undefined;
  let bestDist = 3;
  for (const part of candidates) {
    const low = part.toLowerCase();
    if (low.length < 5) continue;
    for (const d of all) {
      const base = (d.shortName || d.name.split('(')[0]).trim().toLowerCase().split(/\s+/)[0];
      const idLow = d.id.toLowerCase();
      const dist = Math.min(editDistance(low, base), editDistance(low, idLow));
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = d;
      }
    }
  }
  return bestMatch;
}

/**
 * Priority:
 * 1. Personal manual/upload override (scopeKey e.g. "trip:123" or canonical destinationId)
 * 2. Cached automatic/verified primary image from provider discovery
 * 3. Approved static/external asset from atlas-data / BHARATONE cards
 * 4. Neutral category SVG fallback
 */
export function getEffectiveDestinationImageRecord(
  dest: AtlasDestination,
  scopeKey?: string
): DestinationImageRecord {
  const canonicalId = resolveCanonicalDestinationId(dest.id);
  const personal = getPersonalImageOverrides();

  if (scopeKey && personal[scopeKey]) {
    return personal[scopeKey];
  }
  if (personal[canonicalId]) {
    return personal[canonicalId];
  }

  const autoCache = getPublicAutoImageCache();
  if (autoCache[canonicalId]) {
    return autoCache[canonicalId];
  }

  const staticDiscovered = DISCOVERED_STATIC_IMAGES[canonicalId];
  if (staticDiscovered?.displayImageUrl) {
    const now = new Date().toISOString();
    return {
      imageId: `discovered-${canonicalId}`,
      destinationId: canonicalId,
      provider: staticDiscovered.provider || 'wikimedia',
      providerImageId: staticDiscovered.providerImageId || canonicalId,
      originalImageUrl: staticDiscovered.originalImageUrl || staticDiscovered.displayImageUrl,
      displayImageUrl: staticDiscovered.displayImageUrl,
      thumbnailUrl: staticDiscovered.thumbnailUrl || staticDiscovered.displayImageUrl,
      photographerName: staticDiscovered.photographerName,
      sourcePageUrl: staticDiscovered.sourcePageUrl,
      licenseName: staticDiscovered.licenseName,
      attributionText: staticDiscovered.attributionText,
      imageRole: 'cover',
      matchConfidence: staticDiscovered.matchConfidence || 60,
      verificationStatus: 'auto_matched',
      selectionMode: 'automatic',
      imageScope: 'destination',
      isPrimary: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastVerifiedAt: now,
    };
  }

  const isGenericRepeated = getRepeatedGenericUrls().has((dest.image || '').trim());
  const baseResolved = isGenericRepeated
    ? getCategoryFallbackImage(dest.category, getCanonicalMeta(dest).classification)
    : resolveDestinationImage(dest);
  const isFallback = baseResolved.startsWith('data:image/svg+xml');
  const now = new Date().toISOString();

  return {
    imageId: `base-${canonicalId}`,
    destinationId: canonicalId,
    provider: isFallback ? 'category-fallback' : 'nikdhara-verified',
    providerImageId: canonicalId,
    originalImageUrl: baseResolved,
    displayImageUrl: baseResolved,
    thumbnailUrl: baseResolved,
    attributionText: isFallback
      ? 'NIKDHARA Category Placeholder'
      : VERIFIED_LOCAL_CARD_IMAGES.has(dest.image)
      ? 'Verified BharatOneYatra Card Asset'
      : 'Verified Atlas Image',
    imageRole: 'cover',
    matchConfidence: isFallback ? 0 : 90,
    verificationStatus: isFallback ? 'fallback' : 'verified',
    selectionMode: 'automatic',
    imageScope: 'destination',
    isPrimary: true,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    lastVerifiedAt: now,
  };
}

export function getEffectiveDestinationImageUrl(dest: AtlasDestination, scopeKey?: string): string {
  return getEffectiveDestinationImageRecord(dest, scopeKey).displayImageUrl;
}

export function setManualDestinationImage(
  destinationId: string,
  opts: {
    url: string;
    thumbnailUrl?: string;
    provider?: ImageProviderName | 'user-upload';
    providerImageId?: string;
    photographerName?: string;
    sourcePageUrl?: string;
    licenseName?: string;
    attributionText?: string;
    scopeKey?: string;
    userId?: string;
  }
): DestinationImageRecord {
  const canonicalId = resolveCanonicalDestinationId(destinationId);
  const key = opts.scopeKey || canonicalId;
  const now = new Date().toISOString();
  const isUpload = opts.provider === 'user-upload' || opts.url.startsWith('data:image/');

  const record: DestinationImageRecord = {
    imageId: `manual-${key}-${Date.now()}`,
    destinationId: canonicalId,
    provider: isUpload ? 'user-upload' : opts.provider || 'wikimedia',
    providerImageId: opts.providerImageId || `manual-${Date.now()}`,
    originalImageUrl: opts.url,
    displayImageUrl: opts.url,
    thumbnailUrl: opts.thumbnailUrl || opts.url,
    photographerName: opts.photographerName,
    sourcePageUrl: opts.sourcePageUrl,
    licenseName: opts.licenseName || (isUpload ? 'Personal Upload' : undefined),
    attributionText: opts.attributionText || (isUpload ? 'Uploaded by you' : undefined),
    imageRole: 'cover',
    matchConfidence: 100,
    verificationStatus: isUpload ? 'user_uploaded' : 'verified',
    selectionMode: 'manual',
    imageScope: 'personal',
    selectedByUserId: opts.userId,
    isPrimary: true,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    lastVerifiedAt: now,
  };

  const personal = getPersonalImageOverrides();
  personal[key] = record;
  safeWriteJson(scopeStorageKey(PERSONAL_OVERRIDE_BASE_KEY), personal);
  return record;
}

export function restoreAutomaticDestinationImage(destinationId: string, scopeKey?: string): void {
  const canonicalId = resolveCanonicalDestinationId(destinationId);
  const personal = getPersonalImageOverrides();
  if (scopeKey && personal[scopeKey]) {
    delete personal[scopeKey];
  }
  if (personal[canonicalId]) {
    delete personal[canonicalId];
  }
  safeWriteJson(scopeStorageKey(PERSONAL_OVERRIDE_BASE_KEY), personal);
}

export function candidateToImageRecord(
  destinationId: string,
  candidate: ProviderImageCandidate,
  mode: ImageSelectionMode = 'automatic'
): DestinationImageRecord {
  const canonicalId = resolveCanonicalDestinationId(destinationId);
  const now = new Date().toISOString();
  return {
    imageId: `${candidate.provider}-${candidate.providerImageId}`,
    destinationId: canonicalId,
    provider: candidate.provider,
    providerImageId: candidate.providerImageId,
    originalImageUrl: candidate.originalImageUrl,
    displayImageUrl: candidate.displayImageUrl,
    thumbnailUrl: candidate.thumbnailUrl,
    photographerName: candidate.photographerName,
    photographerProfileUrl: candidate.photographerProfileUrl,
    sourcePageUrl: candidate.sourcePageUrl,
    licenseName: candidate.licenseName,
    licenseUrl: candidate.licenseUrl,
    attributionText: candidate.attributionText,
    imageWidth: candidate.imageWidth,
    imageHeight: candidate.imageHeight,
    imageFormat: candidate.imageFormat,
    imageRole: 'cover',
    matchConfidence: candidate.matchConfidence,
    verificationStatus: 'auto_matched',
    selectionMode: mode,
    imageScope: mode === 'manual' ? 'personal' : 'destination',
    isPrimary: true,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    lastVerifiedAt: now,
  };
}

export async function searchDestinationImagesOnline(
  query: string,
  dest?: Partial<AtlasDestination>
): Promise<ProviderImageCandidate[]> {
  const params = new URLSearchParams({
    q: query,
    name: dest?.name || query,
    state: dest?.state || '',
    district: dest?.district || '',
    category: dest?.category || '',
    destinationId: dest?.id || '',
  });
  const res = await fetch(resolveDestinationImageApiUrl(params.toString()));
  if (!res.ok) return [];
  const data = await safeParseJson<any>(res);
  return Array.isArray(data?.candidates) ? data.candidates : [];
}

/**
 * Non-blocking automatic discovery for a canonical destination.
 * Never overwrites a user's manual selection.
 * Reuses cached discovery results without repeating API calls.
 */
export async function discoverDestinationImage(
  dest: AtlasDestination,
  forceRefresh = false
): Promise<DestinationImageRecord | null> {
  const canonicalId = resolveCanonicalDestinationId(dest.id);

  // Never overwrite manual override
  const personal = getPersonalImageOverrides();
  if (personal[canonicalId]?.selectionMode === 'manual' && !forceRefresh) {
    return personal[canonicalId];
  }

  // Reuse existing cached automatic match
  const autoCache = getPublicAutoImageCache();
  if (autoCache[canonicalId] && !forceRefresh) {
    return autoCache[canonicalId];
  }

  // If destination already has a unique verified photo (not fallback & not repeated generic), skip unless forceRefresh
  const isGenericRepeated = getRepeatedGenericUrls().has((dest.image || '').trim());
  const hasStaticDiscovered = Boolean(DISCOVERED_STATIC_IMAGES[canonicalId]?.displayImageUrl);
  const currentUrl = resolveDestinationImage(dest);
  if (
    (hasStaticDiscovered || (!currentUrl.startsWith('data:image/svg+xml') && !isGenericRepeated)) &&
    !forceRefresh
  ) {
    return getEffectiveDestinationImageRecord(dest);
  }

  if (inflightDiscoveries.has(canonicalId)) {
    return inflightDiscoveries.get(canonicalId)!;
  }

  const job = (async () => {
    try {
      const params = new URLSearchParams({
        name: dest.name,
        state: dest.state,
        district: dest.district || '',
        category: dest.category || '',
        destinationId: canonicalId,
      });
      if (forceRefresh) params.set('refresh', '1');
      const res = await fetch(resolveDestinationImageApiUrl(params.toString()));
      if (!res.ok) return null;
      const data = await safeParseJson<any>(res);
      if (!data) return null;
      const best = data?.bestMatch as ProviderImageCandidate | null;
      if (!best) return null;

      const record = candidateToImageRecord(canonicalId, best, 'automatic');
      const latestCache = getPublicAutoImageCache();
      latestCache[canonicalId] = record;
      safeWriteJson(PUBLIC_AUTO_CACHE_KEY, latestCache);
      return record;
    } catch {
      return null;
    } finally {
      inflightDiscoveries.delete(canonicalId);
    }
  })();

  inflightDiscoveries.set(canonicalId, job);
  return job;
}

export function getImageBackfillSummary(destinations = getCanonicalDestinations()) {
  const autoCache = getPublicAutoImageCache();
  let verifiedOrExternal = 0;
  let autoDiscovered = 0;
  let pendingFallback = 0;

  for (const d of destinations) {
    const isGeneric = getRepeatedGenericUrls().has((d.image || '').trim());
    if (autoCache[d.id] || DISCOVERED_STATIC_IMAGES[d.id]?.displayImageUrl) {
      autoDiscovered++;
    } else if (!resolveDestinationImage(d).startsWith('data:image/svg+xml') && !isGeneric) {
      verifiedOrExternal++;
    } else {
      pendingFallback++;
    }
  }

  return {
    totalCanonical: destinations.length,
    verifiedOrExternal,
    autoDiscovered,
    pendingFallback,
    fallbackExample: getCategoryFallbackImage('Temples', getCanonicalMeta(destinations[0]).classification),
  };
}

/**
 * Resolves a trip card's cover image across My Trips & Trip History.
 * Preserves any user-selected or custom cover, and upgrades generic defaults
 * to the primary destination's authentic landmark photo (e.g. Kedarnath Temple, Tirumala).
 */
export function resolveTripCoverImage(trip: {
  id?: string;
  title?: string;
  destination?: string;
  origin?: string;
  coverImage?: string;
}): string {
  const raw = (trip.coverImage || '').trim();
  const isGenericDefault =
    !raw ||
    raw === '/images/covers/india-temples.jpg' ||
    raw === '/images/flow/page02-my-trips.jpg' ||
    raw === '/images/cards/kedarnath-card.jpg' ||
    raw.startsWith('data:image/svg+xml');

  if (!isGenericDefault) {
    return raw;
  }

  // Try trip.title first when destination is a broad state or matches origin (e.g. "andhra pradesh", "Khammam, Telangana")
  const titleLow = (trip.title || '').toLowerCase();
  const destLow = (trip.destination || '').toLowerCase();
  const originLow = (trip.origin || '').toLowerCase();
  const destLooksBroadOrOrigin =
    !destLow ||
    destLow === 'andhra pradesh' ||
    destLow === 'telangana' ||
    (originLow && destLow.includes(originLow.split(',')[0].trim()));

  const candidates = destLooksBroadOrOrigin
    ? [trip.title, trip.destination]
    : [trip.destination, trip.title];

  for (const cand of candidates) {
    if (!cand) continue;
    // Do not hijack broad multi-state temple yatra titles with an origin city
    if (titleLow.includes('tamil nadu') && cand.toLowerCase().includes('khammam')) continue;
    const matched = findCanonicalDestination(cand);
    if (matched) {
      return getEffectiveDestinationImageUrl(matched, trip.id ? `trip:${trip.id}` : undefined);
    }
  }

  return raw || '/images/covers/india-temples.jpg';
}
