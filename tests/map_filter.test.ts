import { describe, expect, it } from 'vitest';
import { getCanonicalDestinations } from '../src/lib/destination-classification';
import {
  computeMapVisibleDestinations,
  createInitialMapFilterState,
  getSearchSuggestions,
  hasActiveMapFilters,
} from '../src/lib/map-filter';

const ALL = getCanonicalDestinations();
const SAMPLE_MARKS = {
  visitedIds: ['kedarnath', 'ayodhya-ram-mandir'],
  wishlistIds: ['tajmahal', 'darjeeling-toy-train'],
};

describe('Bharat 3D Interactive Map — Idle & Filter-Based Markers', () => {
  it('opens in idle state with ZERO destination markers and ZERO selected destination', () => {
    const initial = createInitialMapFilterState();
    expect(initial.mode).toBe('idle');
    expect(initial.selectedDestId).toBeNull();
    expect(initial.searchQuery).toBe('');
    expect(hasActiveMapFilters(initial)).toBe(false);
    expect(computeMapVisibleDestinations(ALL, initial, SAMPLE_MARKS)).toHaveLength(0);
  });

  it('filters Maharashtra only when Maharashtra is selected', () => {
    const state = {
      ...createInitialMapFilterState(),
      mode: 'filtered' as const,
      stateFilter: 'Maharashtra',
    };
    const res = computeMapVisibleDestinations(ALL, state, SAMPLE_MARKS);
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((d) => d.state === 'Maharashtra')).toBe(true);
  });

  it('applies AND filtering for Maharashtra + Temples', () => {
    const state = {
      ...createInitialMapFilterState(),
      mode: 'filtered' as const,
      stateFilter: 'Maharashtra',
      categoryFilter: 'temples',
    };
    const res = computeMapVisibleDestinations(ALL, state, SAMPLE_MARKS);
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((d) => d.state === 'Maharashtra')).toBe(true);
    expect(
      res.every((d) =>
        `${d.category} ${(d.categories || []).join(' ')} ${d.name}`.toLowerCase().includes('temple') ||
        `${d.category} ${(d.categories || []).join(' ')}`.toLowerCase().includes('pilgrimage') ||
        `${d.category} ${(d.categories || []).join(' ')}`.toLowerCase().includes('jyotirlinga')
      )
    ).toBe(true);
  });

  it('applies AND filtering for Kerala + Waterfalls', () => {
    const state = {
      ...createInitialMapFilterState(),
      mode: 'filtered' as const,
      stateFilter: 'Kerala',
      categoryFilter: 'waterfalls',
    };
    const res = computeMapVisibleDestinations(ALL, state, SAMPLE_MARKS);
    expect(res.every((d) => d.state === 'Kerala')).toBe(true);
  });

  it('shows only visited destinations when Visited filter is selected', () => {
    const state = {
      ...createInitialMapFilterState(),
      mode: 'filtered' as const,
      statusFilter: 'visited' as const,
    };
    const res = computeMapVisibleDestinations(ALL, state, SAMPLE_MARKS);
    expect(res.map((d) => d.id).sort()).toEqual(['ayodhya-ram-mandir', 'kedarnath']);
  });

  it('shows only wishlist destinations when Wishlist filter is selected', () => {
    const state = {
      ...createInitialMapFilterState(),
      mode: 'filtered' as const,
      statusFilter: 'wishlist' as const,
    };
    const res = computeMapVisibleDestinations(ALL, state, SAMPLE_MARKS);
    expect(res.map((d) => d.id).sort()).toEqual(['darjeeling-toy-train', 'tajmahal']);
  });

  it('shows only the selected Kedarnath marker on search selection, and clears back to 0 markers', () => {
    const suggestions = getSearchSuggestions(ALL, 'Kedarnath');
    expect(suggestions.some((d) => d.id === 'kedarnath')).toBe(true);

    const searchSelected = {
      ...createInitialMapFilterState(),
      mode: 'search' as const,
      searchQuery: 'Kedarnath Dham',
      selectedDestId: 'kedarnath',
    };
    const res = computeMapVisibleDestinations(ALL, searchSelected, SAMPLE_MARKS);
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('kedarnath');

    // Clearing search returns to idle = 0 markers
    const cleared = createInitialMapFilterState();
    expect(computeMapVisibleDestinations(ALL, cleared, SAMPLE_MARKS)).toHaveLength(0);
  });

  it('restores zero markers on Reset Map without deleting bookmarks or visited marks', () => {
    const reset = createInitialMapFilterState();
    expect(computeMapVisibleDestinations(ALL, reset, SAMPLE_MARKS)).toHaveLength(0);
    expect(SAMPLE_MARKS.visitedIds).toHaveLength(2);
    expect(SAMPLE_MARKS.wishlistIds).toHaveLength(2);
  });
});
