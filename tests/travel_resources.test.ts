import { describe, expect, it } from 'vitest';
import {
  generateSmartPackingSuggestions,
  loadPackingChecklists,
  loadSavedResourceLibrary,
  savePackingChecklists,
  toggleSavedResource,
  VERIFIED_BOOKING_PORTALS,
  VERIFIED_EMERGENCY_HELPLINES,
} from '../src/lib/travel-resources-data';

describe('NIKDHARA Travel Resources Hub', () => {
  it('provides verified official booking portals across all 7 categories with valid HTTPS URLs', () => {
    const categories = new Set(VERIFIED_BOOKING_PORTALS.map((p) => p.category));
    expect(categories.has('Trains')).toBe(true);
    expect(categories.has('Buses')).toBe(true);
    expect(categories.has('Flights')).toBe(true);
    expect(categories.has('Accommodation')).toBe(true);
    expect(categories.has('Local Transport')).toBe(true);
    expect(categories.has('Tourism & Activities')).toBe(true);
    expect(categories.has('Temple Booking')).toBe(true);

    for (const p of VERIFIED_BOOKING_PORTALS) {
      expect(p.url.startsWith('https://')).toBe(true);
    }
  });

  it('includes verified national & rail emergency helplines (112, 100, 108, 139, 1091, 1098)', () => {
    const numbers = VERIFIED_EMERGENCY_HELPLINES.map((h) => h.number);
    expect(numbers).toContain('112');
    expect(numbers).toContain('100');
    expect(numbers).toContain('108');
    expect(numbers).toContain('139');
    expect(numbers).toContain('1091');
    expect(numbers).toContain('1098');
  });

  it('generates smart packing suggestions (never pre-packed) and persists checklists', () => {
    const items = generateSmartPackingSuggestions('Pilgrimage', 5);
    expect(items.length).toBeGreaterThanOrEqual(10);
    expect(items.every((i) => i.packed === false)).toBe(true);

    savePackingChecklists([
      {
        id: 'list-1',
        title: 'Tirupati Trip',
        category: 'Pilgrimage',
        items,
        updatedAt: new Date().toISOString(),
      },
    ]);
    const loaded = loadPackingChecklists();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].title).toBe('Tirupati Trip');
  });

  it('saves and unsaves resources in My Travel Resource Library', () => {
    const afterAdd = toggleSavedResource({
      id: 'portal:irctc',
      kind: 'portal',
      title: 'IRCTC Official Rail Booking',
      subtitle: 'Trains',
      url: 'https://www.irctc.co.in',
    });
    expect(afterAdd.some((x) => x.id === 'portal:irctc')).toBe(true);
    expect(loadSavedResourceLibrary().some((x) => x.id === 'portal:irctc')).toBe(true);

    const afterRemove = toggleSavedResource({
      id: 'portal:irctc',
      kind: 'portal',
      title: 'IRCTC Official Rail Booking',
      subtitle: 'Trains',
    });
    expect(afterRemove.some((x) => x.id === 'portal:irctc')).toBe(false);
  });
});
