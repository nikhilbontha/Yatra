import { beforeEach, describe, expect, it } from 'vitest';
import { scoreImageCandidate } from '../src/lib/image-providers';
import {
  findCanonicalDestination,
  getEffectiveDestinationImageRecord,
  getImageBackfillSummary,
  resolveTripCoverImage,
  restoreAutomaticDestinationImage,
  setManualDestinationImage,
} from '../src/lib/destination-image-engine';

describe('NIKDHARA Universal Automatic & Manual Destination Image Engine', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('scores exact landmark photographs higher than generic city or map images', () => {
    const ctx = {
      destinationId: 'tirupati',
      name: 'Tirumala Venkateswara Temple',
      state: 'Andhra Pradesh',
      district: 'Tirupati',
      category: 'Temples',
    };

    const exact = scoreImageCandidate(
      {
        title: 'Tirumala Venkateswara Temple Gopuram, Tirupati.jpg',
        description: 'Main entrance of Sri Venkateswara Temple in Tirumala, Andhra Pradesh',
        imageWidth: 1600,
        imageHeight: 1066,
        licenseName: 'CC BY-SA 4.0',
        provider: 'wikimedia',
      },
      ctx
    );

    const genericCity = scoreImageCandidate(
      {
        title: 'Traffic street in city.jpg',
        description: 'A busy street scene',
        imageWidth: 800,
        imageHeight: 600,
        licenseName: 'CC BY 2.0',
        provider: 'wikimedia',
      },
      ctx
    );

    const mapDiagram = scoreImageCandidate(
      {
        title: 'Tirupati district locator map.png',
        description: 'Locator map of Tirupati district',
        imageWidth: 1200,
        imageHeight: 900,
        licenseName: 'CC0',
        provider: 'wikimedia',
      },
      ctx
    );

    expect(exact).toBeGreaterThanOrEqual(70);
    expect(genericCity).toBeLessThan(35);
    expect(mapDiagram).toBeLessThan(35);
  });

  it('finds canonical destinations by name or ID (e.g. Tirupati, Kedarnath, Taj Mahal)', () => {
    const tirupati = findCanonicalDestination('Tirupati');
    const kedarnath = findCanonicalDestination('Kedarnath');
    const taj = findCanonicalDestination('Taj Mahal');

    expect(tirupati).toBeDefined();
    expect(kedarnath).toBeDefined();
    expect(taj).toBeDefined();

    // Multi-destination & typo resolution ("kedernath / bardinath / hairdwar")
    const fuzzyMulti = findCanonicalDestination('kedernath / bardinath / hairdwar');
    expect(fuzzyMulti?.id).toBe('kedarnath');

    // Original temple photos for Kedarnath & Tirupati trips
    const kedarnathCover = resolveTripCoverImage({
      id: 't1',
      title: 'kedernath',
      destination: 'kedernath / bardinath / hairdwar',
      coverImage: '/images/covers/india-temples.jpg',
    });
    expect(kedarnathCover).toContain('Kedarnath_Temple');

    const tirupatiCover = resolveTripCoverImage({
      id: 't2',
      title: 'tirupati',
      destination: 'andhra pradesh',
      coverImage: '/images/covers/india-temples.jpg',
    });
    expect(tirupatiCover).toContain('Tirumala');

    const tnCover = resolveTripCoverImage({
      id: 't3',
      title: 'Tamil Nadu Temple Yatra 2026',
      destination: 'Khammam, Telangana',
      coverImage: '/images/covers/india-temples.jpg',
    });
    expect(tnCover).toBe('/images/covers/india-temples.jpg');
  });

  it('enforces priority: manual override > automatic/verified > category fallback and supports Restore Auto', () => {
    const tirupati = findCanonicalDestination('Tirupati')!;
    const initial = getEffectiveDestinationImageRecord(tirupati);
    expect(initial.selectionMode).toBe('automatic');

    // User manually selects a custom image
    setManualDestinationImage(tirupati.id, {
      url: 'https://upload.wikimedia.org/example-tirumala.jpg',
      provider: 'wikimedia',
      attributionText: 'Sample Author · CC BY-SA 4.0',
    });

    const afterManual = getEffectiveDestinationImageRecord(tirupati);
    expect(afterManual.selectionMode).toBe('manual');
    expect(afterManual.displayImageUrl).toBe('https://upload.wikimedia.org/example-tirumala.jpg');
    expect(afterManual.attributionText).toBe('Sample Author · CC BY-SA 4.0');

    // Trip-scoped override does not overwrite another trip scope
    setManualDestinationImage(tirupati.id, {
      url: 'data:image/jpeg;base64,trip2',
      provider: 'user-upload',
      scopeKey: 'trip:trip-2',
    });
    expect(getEffectiveDestinationImageRecord(tirupati, 'trip:trip-2').displayImageUrl).toBe(
      'data:image/jpeg;base64,trip2'
    );
    expect(getEffectiveDestinationImageRecord(tirupati).displayImageUrl).toBe(
      'https://upload.wikimedia.org/example-tirumala.jpg'
    );

    // Restore automatic removes manual override
    restoreAutomaticDestinationImage(tirupati.id);
    const restored = getEffectiveDestinationImageRecord(tirupati);
    expect(restored.selectionMode).toBe('automatic');
  });

  it('reports accurate backfill summary and unique place-specific images across canonical destinations', () => {
    const summary = getImageBackfillSummary();
    expect(summary.totalCanonical).toBe(1022);
    expect(summary.verifiedOrExternal + summary.autoDiscovered + summary.pendingFallback).toBe(1022);
    expect(summary.autoDiscovered).toBeGreaterThanOrEqual(980);
    expect(summary.pendingFallback).toBeLessThanOrEqual(5);

    // Verify previously missing/placeholder destinations now resolve to real Wikipedia/Wikimedia photos
    for (const q of ['Mallelatheertham', 'Srisailam', 'Markapur', 'Tatamari', 'Yadagirigutta', 'Kolanupaka']) {
      const dest = findCanonicalDestination(q);
      expect(dest).toBeDefined();
      const rec = getEffectiveDestinationImageRecord(dest!);
      expect(rec.verificationStatus).not.toBe('fallback');
      expect(rec.displayImageUrl.startsWith('https://')).toBe(true);
    }

    // Verify Telangana temples no longer share the same generic Kerala boat Unsplash URL
    const yadadri = findCanonicalDestination('Yadagirigutta')!;
    const kolanupaka = findCanonicalDestination('Kolanupaka')!;
    const srisailam = findCanonicalDestination('Srisailam')!;
    const urls = [
      getEffectiveDestinationImageRecord(yadadri).displayImageUrl,
      getEffectiveDestinationImageRecord(kolanupaka).displayImageUrl,
      getEffectiveDestinationImageRecord(srisailam).displayImageUrl,
    ];
    expect(new Set(urls).size).toBe(3);
  });
});
