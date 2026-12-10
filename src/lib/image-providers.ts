export type ImageProviderName = 'wikimedia' | 'unsplash' | 'pexels' | 'nikdhara-verified';

export interface ProviderImageCandidate {
  provider: ImageProviderName;
  providerImageId: string;
  originalImageUrl: string;
  displayImageUrl: string;
  thumbnailUrl: string;
  title: string;
  description: string;
  photographerName: string;
  photographerProfileUrl?: string;
  sourcePageUrl: string;
  licenseName: string;
  licenseUrl?: string;
  attributionText: string;
  imageWidth: number;
  imageHeight: number;
  imageFormat: string;
  matchConfidence: number;
}

export interface DestinationSearchContext {
  destinationId?: string;
  name: string;
  shortName?: string;
  state?: string;
  district?: string;
  category?: string;
}

const BLOCKED_EXTENSIONS = /\.(svg|pdf|ogg|ogv|webm|djvu|tif|tiff)$/i;
const BLOCKED_TITLE_TERMS = /\b(map|locator|flag|coat of arms|emblem|logo|diagram|chart|signature|coin|stamp|minister|politician|mla|mp|lok sabha|rajya sabha|governor|president|chief minister|prime minister|portrait|profile|headshot|official photo|inauguration|oath|ceremony|press conference|swearing|collector|ias|ips|actor|actress|singer|cricketer|dhoni|virat|kohli|airport|white tiger|electric bus|bus of|railway station|rigi|painting|drawing|sketch|with axe|paparayudu|iss0\d+|view of earth)\b/i;
const GENERIC_PLACE_WORDS = new Set([
  'india', 'temple', 'mandir', 'dham', 'baba', 'shri', 'mata', 'devi', 'nath', 'sri',
  'mahadev', 'shiva', 'hanuman', 'kali', 'durga', 'hill', 'hills', 'fort', 'lake',
  'falls', 'waterfall', 'waterfalls', 'national', 'park', 'wildlife', 'sanctuary',
  'beach', 'ghat', 'ghats', 'ashram', 'ancient', 'sacred', 'complex', 'road', 'town',
  'city', 'valley', 'river', 'bridge', 'island', 'islands', 'point', 'peak', 'cave',
  'caves', 'palace', 'museum', 'garden', 'gardens', 'reserve',
]);

export function isBlockedNonPlaceCandidate(title: string, description = ''): boolean {
  const normalized = `${title} ${description}`.replace(/[_-]+/g, ' ');
  return BLOCKED_TITLE_TERMS.test(normalized);
}

function stripHtml(raw: string): string {
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function scoreImageCandidate(
  candidate: Pick<ProviderImageCandidate, 'title' | 'description' | 'imageWidth' | 'imageHeight' | 'licenseName' | 'provider'>,
  ctx: DestinationSearchContext
): number {
  let score = 0;
  const hay = `${candidate.title} ${candidate.description}`.toLowerCase();
  const cleanName = ctx.name.replace(/\(.*?\)/g, '').replace(/—/g, ' ').trim().toLowerCase();
  const shortName = (ctx.shortName || '').trim().toLowerCase();

  if (isBlockedNonPlaceCandidate(candidate.title, candidate.description)) {
    return 0;
  }

  // 1. Exact destination name or distinctive token match (REQUIRED)
  if (cleanName && hay.includes(cleanName)) {
    score += 45;
  } else {
    const tokens = cleanName
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !GENERIC_PLACE_WORDS.has(t));
    const hits = tokens.filter((t) => hay.includes(t)).length;
    if (tokens.length > 0 && hits === 0) {
      // Never return an unrelated image just because state/category matched
      return 0;
    }
    if (tokens.length > 0) {
      score += Math.round((hits / tokens.length) * 38);
    }
  }

  if (shortName && shortName.length >= 4 && hay.includes(shortName)) {
    score += 15;
  }

  // 2. Geographic relevance
  if (ctx.district && hay.includes(ctx.district.toLowerCase())) score += 10;
  if (ctx.state && hay.includes(ctx.state.toLowerCase())) score += 10;

  // 3. Category / landmark relevance
  if (ctx.category && hay.includes(ctx.category.toLowerCase().replace(/s$/, ''))) {
    score += 8;
  }

  // 4. Resolution & landscape suitability (avoid vertical headshots)
  if (candidate.imageWidth >= 1000 && candidate.imageHeight >= 600 && candidate.imageWidth >= candidate.imageHeight) {
    score += 14;
  } else if (candidate.imageWidth >= 600 && candidate.imageWidth >= candidate.imageHeight) {
    score += 8;
  } else if (candidate.imageWidth > 0 && candidate.imageWidth < 400) {
    score -= 25;
  }
  if (candidate.imageHeight > 0 && candidate.imageWidth > 0 && candidate.imageHeight > candidate.imageWidth * 1.15) {
    score -= 20;
  }

  // 5. License & provider reliability
  if (candidate.licenseName && !candidate.licenseName.toLowerCase().includes('unknown')) {
    score += 10;
  }
  if (isBlockedNonPlaceCandidate(candidate.title, candidate.description)) {
    score -= 80;
  }

  return Math.max(0, Math.min(100, score));
}

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit = {},
  timeoutMs = 7500,
  retries = 1
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res;
      }
      if (attempt === retries) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function searchWikipediaPlaceImages(
  query: string,
  ctx: DestinationSearchContext,
  limit = 6
): Promise<ProviderImageCandidate[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: query,
    gsrlimit: String(limit),
    prop: 'pageimages|extracts|info',
    piprop: 'thumbnail|original',
    pithumbsize: '1200',
    exintro: '1',
    explaintext: '1',
    exchars: '350',
    inprop: 'url',
  });

  const res = await fetchWithTimeoutAndRetry(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
    { headers: { 'User-Agent': 'NIKDHARA/2.0 (https://nikdhara.in; bharatoneyatra@gmail.com)' } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}) as any[];
  const PERSON_BIO_RE =
    /\b(is an indian politician|was an indian politician|member of parliament|member of the legislative|chief minister of|cricketer|indian actor|actress|singer|born \d{1,2}\s+[a-z]+\s+\d{4})\b/i;

  const candidates: ProviderImageCandidate[] = [];
  for (const page of pages) {
    const title = String(page.title || '');
    const extract = String(page.extract || '');
    if (PERSON_BIO_RE.test(extract)) continue;
    const thumb = page?.thumbnail?.source;
    const orig = page?.original?.source || thumb;
    if (!thumb) continue;
    if (BLOCKED_EXTENSIONS.test(thumb) || isBlockedNonPlaceCandidate(title, `${extract} ${thumb}`)) {
      continue;
    }
    const width = Number(page?.thumbnail?.width || 0);
    const height = Number(page?.thumbnail?.height || 0);
    if (width > 0 && width < 250) continue;

    const base: ProviderImageCandidate = {
      provider: 'wikimedia',
      providerImageId: `wp-${page.pageid}`,
      originalImageUrl: String(orig),
      displayImageUrl: String(thumb),
      thumbnailUrl: String(thumb).replace(/\/\d+px-/, '/400px-'),
      title,
      description: extract,
      photographerName: 'Wikipedia Contributor',
      sourcePageUrl: String(page.fullurl || ''),
      licenseName: 'Wikipedia / CC',
      attributionText: `Wikipedia — ${title}`,
      imageWidth: width,
      imageHeight: height,
      imageFormat: 'jpeg',
      matchConfidence: 0,
    };
    base.matchConfidence = scoreImageCandidate(base, ctx);
    if (base.matchConfidence > 0) {
      candidates.push(base);
    }
  }
  return candidates.sort((a, b) => b.matchConfidence - a.matchConfidence).slice(0, limit);
}

export async function searchWikimediaCommons(
  query: string,
  ctx: DestinationSearchContext,
  limit = 10
): Promise<ProviderImageCandidate[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: String(Math.min(15, limit + 4)),
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1200',
  });

  const res = await fetchWithTimeoutAndRetry(
    `https://commons.wikimedia.org/w/api.php?${params.toString()}`,
    { headers: { 'User-Agent': 'NIKDHARA/2.0 (https://nikdhara.in; contact@nikdhara.in)' } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}) as any[];

  const candidates: ProviderImageCandidate[] = [];
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info?.url) continue;
    const title = String(page.title || '').replace(/^File:/i, '');
    if (BLOCKED_EXTENSIONS.test(title) || BLOCKED_TITLE_TERMS.test(title)) continue;
    if (!String(info.mime || '').startsWith('image/')) continue;
    const width = Number(info.width || 0);
    const height = Number(info.height || 0);
    if (width > 0 && width < 400) continue;

    const meta = info.extmetadata || {};
    const artist = stripHtml(String(meta.Artist?.value || 'Wikimedia Commons Contributor'));
    const licenseName = stripHtml(String(meta.LicenseShortName?.value || 'CC / Wikimedia'));
    const licenseUrl = meta.LicenseUrl?.value ? String(meta.LicenseUrl.value) : undefined;
    const description = stripHtml(String(meta.ImageDescription?.value || meta.ObjectName?.value || title));
    if (isBlockedNonPlaceCandidate(title, description)) continue;
    const displayImageUrl = String(info.thumburl || info.url);
    const thumbnailUrl = displayImageUrl.replace(/\/\d+px-/, '/400px-');

    const base: ProviderImageCandidate = {
      provider: 'wikimedia',
      providerImageId: `wm-${page.pageid}`,
      originalImageUrl: String(info.url),
      displayImageUrl,
      thumbnailUrl,
      title,
      description,
      photographerName: artist.slice(0, 80),
      sourcePageUrl: String(info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || '')}`),
      licenseName,
      licenseUrl,
      attributionText: `${artist.slice(0, 60)} · ${licenseName} · Wikimedia Commons`,
      imageWidth: width,
      imageHeight: height,
      imageFormat: String(info.mime || 'image/jpeg').replace('image/', ''),
      matchConfidence: 0,
    };
    base.matchConfidence = scoreImageCandidate(base, ctx);
    candidates.push(base);
  }

  return candidates.sort((a, b) => b.matchConfidence - a.matchConfidence).slice(0, limit);
}

export async function searchUnsplash(
  query: string,
  ctx: DestinationSearchContext,
  limit = 6
): Promise<ProviderImageCandidate[]> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return [];

  const params = new URLSearchParams({
    query,
    per_page: String(limit),
    orientation: 'landscape',
  });
  const res = await fetchWithTimeoutAndRetry(
    `https://api.unsplash.com/search/photos?${params.toString()}`,
    { headers: { Authorization: `Client-ID ${key}` } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  return results
    .map((item: any): ProviderImageCandidate => {
      const photographer = String(item.user?.name || 'Unsplash Photographer');
      const base: ProviderImageCandidate = {
        provider: 'unsplash',
        providerImageId: `un-${item.id}`,
        originalImageUrl: String(item.urls?.raw || item.urls?.full || item.urls?.regular),
        displayImageUrl: String(item.urls?.regular || item.urls?.small),
        thumbnailUrl: String(item.urls?.small || item.urls?.thumb),
        title: String(item.alt_description || item.description || query),
        description: String(item.description || item.alt_description || ''),
        photographerName: photographer,
        photographerProfileUrl: item.user?.links?.html,
        sourcePageUrl: String(item.links?.html || 'https://unsplash.com'),
        licenseName: 'Unsplash License',
        licenseUrl: 'https://unsplash.com/license',
        attributionText: `Photo by ${photographer} on Unsplash`,
        imageWidth: Number(item.width || 1200),
        imageHeight: Number(item.height || 800),
        imageFormat: 'jpeg',
        matchConfidence: 0,
      };
      base.matchConfidence = scoreImageCandidate(base, ctx);
      return base;
    })
    .sort((a: ProviderImageCandidate, b: ProviderImageCandidate) => b.matchConfidence - a.matchConfidence);
}

export async function searchPexels(
  query: string,
  ctx: DestinationSearchContext,
  limit = 6
): Promise<ProviderImageCandidate[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];

  const params = new URLSearchParams({
    query,
    per_page: String(limit),
    orientation: 'landscape',
  });
  const res = await fetchWithTimeoutAndRetry(
    `https://api.pexels.com/v1/search?${params.toString()}`,
    { headers: { Authorization: key } }
  );
  if (!res.ok) return [];
  const data = await res.json();
  const photos = Array.isArray(data?.photos) ? data.photos : [];

  return photos
    .map((item: any): ProviderImageCandidate => {
      const photographer = String(item.photographer || 'Pexels Photographer');
      const base: ProviderImageCandidate = {
        provider: 'pexels',
        providerImageId: `px-${item.id}`,
        originalImageUrl: String(item.src?.original || item.src?.large2x),
        displayImageUrl: String(item.src?.large2x || item.src?.large),
        thumbnailUrl: String(item.src?.medium || item.src?.small),
        title: String(item.alt || query),
        description: String(item.alt || ''),
        photographerName: photographer,
        photographerProfileUrl: item.photographer_url,
        sourcePageUrl: String(item.url || 'https://www.pexels.com'),
        licenseName: 'Pexels License',
        licenseUrl: 'https://www.pexels.com/license/',
        attributionText: `Photo by ${photographer} on Pexels`,
        imageWidth: Number(item.width || 1200),
        imageHeight: Number(item.height || 800),
        imageFormat: 'jpeg',
        matchConfidence: 0,
      };
      base.matchConfidence = scoreImageCandidate(base, ctx);
      return base;
    })
    .sort((a: ProviderImageCandidate, b: ProviderImageCandidate) => b.matchConfidence - a.matchConfidence);
}
