import type { AtlasDestination } from './atlas-data';
import { matchesCategory } from '../data/categories-registry';

export type MapMarkerMode = 'idle' | 'filtered' | 'search' | 'selected';
export type MapStatusFilter = 'all' | 'visited' | 'wishlist';

export interface MapFilterState {
  mode: MapMarkerMode;
  stateFilter: string;
  categoryFilter: string;
  statusFilter: MapStatusFilter;
  searchQuery: string;
  selectedDestId: string | null;
  explicitAllRequested: boolean;
}

export function createInitialMapFilterState(initialCategory?: string): MapFilterState {
  const hasInitialCat = Boolean(initialCategory && initialCategory !== 'all');
  return {
    mode: hasInitialCat ? 'filtered' : 'idle',
    stateFilter: 'All',
    categoryFilter: hasInitialCat ? initialCategory! : 'all',
    statusFilter: 'all',
    searchQuery: '',
    selectedDestId: null,
    explicitAllRequested: false,
  };
}

export function hasActiveMapFilters(state: MapFilterState): boolean {
  return (
    state.stateFilter !== 'All' ||
    state.categoryFilter !== 'all' ||
    state.statusFilter !== 'all' ||
    state.explicitAllRequested ||
    Boolean(state.selectedDestId && state.mode === 'search')
  );
}

export function computeMapVisibleDestinations(
  destinations: AtlasDestination[],
  state: MapFilterState,
  marks: { visitedIds: string[]; wishlistIds: string[] }
): AtlasDestination[] {
  if (state.mode === 'idle') {
    return [];
  }

  // Search selection mode: show only the selected search destination
  if (state.mode === 'search' && state.selectedDestId) {
    const match = destinations.find((d) => d.id === state.selectedDestId);
    return match ? [match] : [];
  }

  // Filtered or explicit All mode
  if (!hasActiveMapFilters(state) && state.mode !== 'selected') {
    return [];
  }

  if (state.mode === 'selected' && !hasActiveMapFilters(state) && state.selectedDestId) {
    const match = destinations.find((d) => d.id === state.selectedDestId);
    return match ? [match] : [];
  }

  return destinations.filter((d) => {
    if (state.stateFilter !== 'All' && d.state !== state.stateFilter) return false;
    if (state.categoryFilter !== 'all' && !matchesCategory(d as any, state.categoryFilter)) return false;
    if (state.statusFilter === 'visited' && !marks.visitedIds.includes(d.id)) return false;
    if (state.statusFilter === 'wishlist' && !marks.wishlistIds.includes(d.id)) return false;
    return true;
  });
}

export function getSearchSuggestions(
  destinations: AtlasDestination[],
  query: string,
  limit = 8
): AtlasDestination[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return destinations
    .filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q) ||
        (d.district || '').toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q)
    )
    .slice(0, limit);
}
