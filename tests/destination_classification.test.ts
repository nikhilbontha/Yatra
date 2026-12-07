import { describe, expect, it } from 'vitest';
import { ATLAS_DESTINATIONS, INDIAN_STATES } from '../src/lib/atlas-data';
import {
  DUPLICATE_CANONICAL_MAP,
  REVIEWED_CLASSIFICATION_OVERRIDES,
  getCanonicalDestinations,
  getCanonicalMeta,
  getExploreBharatDestinations,
  getPilgrimageDestinations,
  resolveCanonicalDestinationId,
  resolveDestinationImage,
} from '../src/lib/destination-classification';

describe('NIKDHARA Canonical Destination Classification & Migration', () => {
  it('preserves all 1,024 source records and reconciles 2 duplicate pairs into 1,022 canonical records', () => {
    expect(ATLAS_DESTINATIONS.length).toBe(1024);
    const canonical = getCanonicalDestinations();
    expect(canonical.length).toBe(1022);

    const ids = new Set(canonical.map((d) => d.id));
    expect(ids.size).toBe(1022);
  });

  it('resolves legacy duplicate IDs safely to canonical IDs', () => {
    expect(resolveCanonicalDestinationId('up-ayodhya-shri-ram-janmabhoomi-mandir')).toBe('ayodhya-ram-mandir');
    expect(resolveCanonicalDestinationId('wb-darjeeling-himalayan-railway')).toBe('darjeeling-toy-train');
    expect(Object.keys(DUPLICATE_CANONICAL_MAP).length).toBe(4);
  });

  it('covers all 36 States & UTs and valid India coordinates', () => {
    expect(INDIAN_STATES.length).toBe(36);
    const canonical = getCanonicalDestinations();
    const stateSet = new Set(canonical.map((d) => d.stateId));
    expect(stateSet.size).toBe(36);

    for (const d of canonical) {
      expect(d.coordinates.lat).toBeGreaterThanOrEqual(6.5);
      expect(d.coordinates.lat).toBeLessThanOrEqual(37.6);
      expect(d.coordinates.lng).toBeGreaterThanOrEqual(68.1);
      expect(d.coordinates.lng).toBeLessThanOrEqual(97.5);
    }
  });

  it('separates Explore Bharat (590) and Pilgrimage & Spiritual Journeys (468) with zero pure-temple leakage', () => {
    const explore = getExploreBharatDestinations();
    const pilgrimage = getPilgrimageDestinations();

    expect(explore.length).toBe(590);
    expect(pilgrimage.length).toBe(468);

    // Pure pilgrimage items must never appear in Explore Bharat
    for (const d of explore) {
      expect(d.canonicalMeta.classification).not.toBe('pilgrimage');
    }
    // Pure tourism items must never appear in Pilgrimage & Spiritual Journeys
    for (const d of pilgrimage) {
      expect(d.canonicalMeta.classification).not.toBe('tourism');
    }

    // Specific reviewed false-positives and misclassifications
    expect(getCanonicalMeta(ATLAS_DESTINATIONS.find((d) => d.id === 'gj-morbi-mani-mandir')!).classification).toBe('tourism');
    expect(getCanonicalMeta(ATLAS_DESTINATIONS.find((d) => d.id === 'undavalli-caves')!).classification).toBe('pilgrimage');
    expect(getCanonicalMeta(ATLAS_DESTINATIONS.find((d) => d.id === 'basilica-of-bom-jesus')!).classification).toBe('both');
    expect(Object.keys(REVIEWED_CLASSIFICATION_OVERRIDES).length).toBe(51);
  });

  it('resolves every destination image to a valid URL, copied card asset, or category SVG fallback', () => {
    for (const d of getCanonicalDestinations()) {
      const img = resolveDestinationImage(d);
      expect(img.length).toBeGreaterThan(0);
      expect(
        img.startsWith('https://') ||
          img.startsWith('http://') ||
          img.startsWith('/images/cards/') ||
          img.startsWith('data:image/svg+xml')
      ).toBe(true);
    }
  });
});
