import { NextRequest, NextResponse } from 'next/server';
import {
  searchPexels,
  searchUnsplash,
  searchWikimediaCommons,
  searchWikipediaPlaceImages,
  type DestinationSearchContext,
  type ProviderImageCandidate,
} from '@/lib/image-providers';

export const dynamic = 'force-dynamic';

interface CachedSearchResult {
  candidates: ProviderImageCandidate[];
  bestMatch: ProviderImageCandidate | null;
  providersChecked: string[];
  cachedAt: number;
}

const SERVER_CACHE = new Map<string, CachedSearchResult>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const AUTO_CONFIDENCE_THRESHOLD = 45;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get('q') || '').trim();
    const name = (searchParams.get('name') || query).trim();
    const state = (searchParams.get('state') || '').trim();
    const district = (searchParams.get('district') || '').trim();
    const category = (searchParams.get('category') || '').trim();
    const destinationId = (searchParams.get('destinationId') || '').trim();
    const forceRefresh = searchParams.get('refresh') === '1';

    if (!query && !name) {
      return NextResponse.json({ error: 'Missing query or destination name' }, { status: 400 });
    }

    const cleanName = name.replace(/\(.*?\)/g, '').replace(/—/g, ' ').trim();
    const searchQuery = query || [cleanName, state, 'India'].filter(Boolean).join(' ');
    const cacheKey = `${destinationId || cleanName.toLowerCase()}::${searchQuery.toLowerCase()}`;

    const cached = SERVER_CACHE.get(cacheKey);
    if (!forceRefresh && cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return NextResponse.json({
        success: true,
        cached: true,
        query: searchQuery,
        providersChecked: cached.providersChecked,
        bestMatch: cached.bestMatch,
        candidates: cached.candidates,
      });
    }

    const ctx: DestinationSearchContext = {
      destinationId,
      name: cleanName || searchQuery,
      state,
      district,
      category,
    };

    const providersChecked = ['wikimedia', 'wikipedia'];
    const [wpResults, wmResults, unResults, pxResults] = await Promise.all([
      searchWikipediaPlaceImages(searchQuery, ctx, 6).catch(() => []),
      searchWikimediaCommons(searchQuery, ctx, 10).catch(() => []),
      searchUnsplash(searchQuery, ctx, 6).catch(() => []),
      searchPexels(searchQuery, ctx, 6).catch(() => []),
    ]);

    if (process.env.UNSPLASH_ACCESS_KEY) providersChecked.push('unsplash');
    if (process.env.PEXELS_API_KEY) providersChecked.push('pexels');

    const merged = [...wpResults, ...wmResults, ...unResults, ...pxResults].sort(
      (a, b) => b.matchConfidence - a.matchConfidence
    );

    const bestMatch =
      merged.find((c) => c.matchConfidence >= AUTO_CONFIDENCE_THRESHOLD) || null;

    SERVER_CACHE.set(cacheKey, {
      candidates: merged,
      bestMatch,
      providersChecked,
      cachedAt: Date.now(),
    });

    return NextResponse.json({
      success: true,
      cached: false,
      query: searchQuery,
      providersChecked,
      bestMatch,
      candidates: merged,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Image discovery failed', candidates: [] },
      { status: 500 }
    );
  }
}
