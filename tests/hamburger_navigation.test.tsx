import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import { ExploreNavDrawer } from '@/components/ExploreNavDrawer';
import { ExploreIndiaView } from '@/components/views/ExploreIndiaView';
import {
  TravelResourcesView,
  TravelToolsView,
  calculateHaversineKm,
} from '@/components/views/TravelResourcesAndTools';
import { AiAssistantView } from '@/components/views/AiAssistantView';
import { GroupsView } from '@/components/views/GroupsView';
import { CommunityView } from '@/components/views/CommunityView';
import {
  OfflineDownloadsView,
  SavedBookmarksView,
} from '@/components/views/DiscoveriesViews';
import { TAMIL_NADU_2026_TRIP } from '@/lib/tamil-nadu-2026-seed';

describe('NIKDHARA V2.0 — Left Hamburger Navigation & All 13 Destinations', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as any).window = globalThis;
  });

  it('1. ExploreNavDrawer renders all sections, 13 items, search bar, and pale green active highlight', () => {
    const html = renderToStaticMarkup(
      <ExploreNavDrawer
        isOpen={true}
        activePage="explore-bharat"
        onClose={() => {}}
        onSelectPage={() => {}}
      />
    );
    expect(html).toContain('NIKDHARA');
    expect(html).toContain('THE JOURNEY THROUGH EVERY LANDSCAPE OF BHARAT');
    expect(html).toContain('Search features, places, tools...');
    expect(html).toContain('Home');
    expect(html).toContain('My Trip History');
    expect(html).toContain('Explore Bharat');
    expect(html).toContain('Bharat 3D Interactive Map');
    expect(html).toContain('Pilgrimage &amp; Spiritual Journeys');
    expect(html).toContain('Plan a Trip');
    expect(html).toContain('Travel Resources');
    expect(html).toContain('Travel Tools');
    expect(html).toContain('AI Travel Assistant');
    expect(html).toContain('Group Trips &amp; Expense Splitting');
    expect(html).toContain('NIKDHARA Community');
    expect(html).toContain('Saved &amp; Bookmarks');
    expect(html).toContain('Downloads &amp; Offline Places');
    expect(html).toContain('bg-[#D7EFDC]');
    expect(html).not.toContain('Sign Out');
    expect(html).not.toContain('Backups &amp; Restore');
  });

  it('2. Renders Explore Bharat, Pilgrimage mode, Travel Resources, and Travel Tools', () => {
    const exploreHtml = renderToStaticMarkup(<ExploreIndiaView />);
    expect(exploreHtml).toContain('Explore Every Corner of Bharat');
    expect(exploreHtml).not.toContain('>Jyotirlingas<');
    expect(exploreHtml).not.toContain('>Temples<');

    const pilgrimageHtml = renderToStaticMarkup(<ExploreIndiaView pilgrimageMode />);
    expect(pilgrimageHtml).toContain('Pilgrimage &amp; Spiritual Journeys');
    expect(pilgrimageHtml).toContain('All Sacred Places');
    expect(pilgrimageHtml).not.toContain('Explore Every Corner of Bharat');

    const resourcesHtml = renderToStaticMarkup(<TravelResourcesView />);
    expect(resourcesHtml).toContain('Travel Resources &amp; Guidance');
    expect(resourcesHtml).toContain('Trains (IRCTC)');

    const toolsHtml = renderToStaticMarkup(<TravelToolsView />);
    expect(toolsHtml).toContain('Travel Tools &amp; Safety SOS');
    expect(toolsHtml).toContain('Safety &amp; Emergency Quick Access');
    expect(calculateHaversineKm(17.385, 78.4867, 28.6139, 77.209)).toBeGreaterThan(1200);
  });

  it('3. Renders AI Assistant, Groups, Community, Saved & Bookmarks, and Offline Downloads', () => {
    const aiHtml = renderToStaticMarkup(<AiAssistantView />);
    expect(aiHtml).toContain('NIKDHARA AI Travel Assistant');

    const groupsHtml = renderToStaticMarkup(<GroupsView />);
    expect(groupsHtml).toContain('South India Friends Yatra');

    const commHtml = renderToStaticMarkup(<CommunityView />);
    expect(commHtml).toContain('Public Travel Stories Across Bharat');

    const savedHtml = renderToStaticMarkup(
      <SavedBookmarksView
        trips={[{ ...TAMIL_NADU_2026_TRIP, isSaved: true }]}
        onOpenTripOverview={() => {}}
      />
    );
    expect(savedHtml).toContain('1 Saved Trips');
    expect(savedHtml).toContain(TAMIL_NADU_2026_TRIP.title);

    const offlineHtml = renderToStaticMarkup(
      <OfflineDownloadsView trips={[TAMIL_NADU_2026_TRIP]} />
    );
    expect(offlineHtml).toContain('Downloads &amp; Offline Places');
    expect(offlineHtml).toContain('Trips Cached in IndexedDB');
  });
});
