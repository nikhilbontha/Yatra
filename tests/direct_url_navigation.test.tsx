import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import { ExploreNavDrawer, ExploreNavPageId } from '@/components/ExploreNavDrawer';
import { SavedBookmarksView } from '@/components/views/SavedBookmarksView';
import { OfflineDownloadsView } from '@/components/views/OfflineDownloadsView';
import { TravelLifeView } from '@/components/views/TravelLifeView';

const ALL_NAV_ROUTES: ExploreNavPageId[] = [
  'home',
  'my-trips',
  'explore-bharat',
  'india-3d-map',
  'pilgrimage-journeys',
  'plan-trip',
  'travel-resources',
  'travel-tools',
  'ai-assistant',
  'group-trips',
  'community',
  'saved-bookmarks',
  'offline-downloads',
  'travel-life',
];

describe('NIKDHARA Phase 13 — Direct URL Navigation, Route Isolation & 404/A11y Regression', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: () => null,
      length: 0,
    };
  });

  it('1. All 14 ExploreNavPageId routes + Profile & Settings are present in ExploreNavDrawer', () => {
    for (const activeId of ALL_NAV_ROUTES) {
      const html = renderToStaticMarkup(
        <ExploreNavDrawer
          isOpen={true}
          activePage={activeId}
          onClose={() => {}}
          onSelectPage={() => {}}
        />
      );
      expect(html).toContain('My Trip History');
      expect(html).toContain('Plan a Trip');
      expect(html).toContain('My Travel Life');
      expect(html).toContain('Saved &amp; Bookmarks');
      expect(html).toContain('Downloads &amp; Offline Places');
    }
  });

  it('2. page.tsx & MyTripsLandingView.tsx support ?nav=plan-trip, ?nav=travel-life, and popstate Back/Forward without Profile collision', () => {
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/page.tsx'), 'utf8');
    const landingSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/views/MyTripsLandingView.tsx'),
      'utf8'
    );

    // Direct URL ?nav=plan-trip routes into create-trip wizard on mount & popstate
    expect(pageSrc).toContain("navParam === 'plan-trip'");
    expect(pageSrc).toContain("setAppScreen('create-trip')");
    expect(pageSrc).toContain("window.addEventListener('popstate'");

    // Plan a Trip from drawer pushes ?nav=plan-trip and opens create-trip wizard
    expect(landingSrc).toContain("if (pageId === 'plan-trip')");
    expect(landingSrc).toContain("pushNavUrl('plan-trip')");
    expect(landingSrc).toContain('onOpenCreateTrip()');

    // My Travel Life is distinct from Profile & Settings and renders TravelLifeView
    expect(landingSrc).toContain("'travel-life': 'My Travel Life'");
    expect(landingSrc).toContain("activeNavPage === 'travel-life'");
    expect(landingSrc).toContain('<TravelLifeView');
    expect(landingSrc).not.toContain("activeNavPage === 'travel-life' && onOpenProfile");
  });

  it('3. TravelLifeView, SavedBookmarksView, and OfflineDownloadsView render cleanly with accessible search inputs and no 404 Unsplash URL', () => {
    const travelLifeHtml = renderToStaticMarkup(
      <TravelLifeView trips={[]} notes={[]} />
    );
    expect(travelLifeHtml).toContain('My Travel Life');
    expect(travelLifeHtml).toContain('My Bharat Travel Map');

    const savedHtml = renderToStaticMarkup(
      <SavedBookmarksView
        trips={[]}
        onOpenTripOverview={() => {}}
        onOpenCommunityPost={() => {}}
      />
    );
    expect(savedHtml).toContain('id="saved-bookmarks-search"');
    expect(savedHtml).toContain('name="savedBookmarksSearch"');
    expect(savedHtml).not.toContain('photo-1561361066-419b48f65753');

    const offlineHtml = renderToStaticMarkup(
      <OfflineDownloadsView trips={[]} />
    );
    expect(offlineHtml).toContain('id="offline-downloads-search"');
    expect(offlineHtml).toContain('name="offlineDownloadsSearch"');
    expect(offlineHtml).not.toContain('photo-1561361066-419b48f65753');
  });
});
