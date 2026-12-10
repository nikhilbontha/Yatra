import { ATLAS_DESTINATIONS, type AtlasDestination } from './atlas-data';

export type DestinationClassification = 'tourism' | 'pilgrimage' | 'both';

export type SpiritualTradition =
  | 'Hindu'
  | 'Buddhist'
  | 'Sikh'
  | 'Christian'
  | 'Islamic'
  | 'Jain'
  | 'Interfaith / Spiritual';

export interface CanonicalDestinationMeta {
  classification: DestinationClassification;
  tradition?: SpiritualTradition;
  canonicalId: string;
  aliasOf?: string;
  aliasIds?: string[];
  reviewNote?: string;
}

/**
 * Duplicate candidate reconciliation map (verified by coordinates, names, and summaries).
 * Original records are preserved in atlas-data.ts; canonical mapping redirects legacy IDs safely.
 */
export const DUPLICATE_CANONICAL_MAP: Record<
  string,
  { canonicalId: string; aliasIds: string[]; reason: string }
> = {
  'ayodhya-ram-mandir': {
    canonicalId: 'ayodhya-ram-mandir',
    aliasIds: ['up-ayodhya-shri-ram-janmabhoomi-mandir'],
    reason:
      'Same physical complex (26.7956,82.1944 vs 26.7981,82.1950; ~280m apart), identical name "Shri Ram Janmabhoomi Mandir & Saryu Ghats". Canonical record has verified Unsplash image & richer tags.',
  },
  'up-ayodhya-shri-ram-janmabhoomi-mandir': {
    canonicalId: 'ayodhya-ram-mandir',
    aliasIds: ['up-ayodhya-shri-ram-janmabhoomi-mandir'],
    reason: 'Legacy duplicate ID for ayodhya-ram-mandir.',
  },
  'darjeeling-toy-train': {
    canonicalId: 'darjeeling-toy-train',
    aliasIds: ['wb-darjeeling-himalayan-railway'],
    reason:
      'Same physical attraction (identical coordinates 27.041,88.2663), identical name "Darjeeling Himalayan Railway & Tiger Hill". Canonical record has verified Unsplash image & UNESCO tags.',
  },
  'wb-darjeeling-himalayan-railway': {
    canonicalId: 'darjeeling-toy-train',
    aliasIds: ['wb-darjeeling-himalayan-railway'],
    reason: 'Legacy duplicate ID for darjeeling-toy-train.',
  },
};

/**
 * Explicit human-reviewed overrides for all 51 mixed/misclassified records
 * so Explore Bharat and Pilgrimage & Spiritual Journeys never rely on naive keyword guessing.
 */
export const REVIEWED_CLASSIFICATION_OVERRIDES: Record<
  string,
  { classification: DestinationClassification; tradition?: SpiritualTradition; note: string }
> = {
  // --- Pure Tourism (false positives from keyword/name matching) ---
  'gj-morbi-mani-mandir': {
    classification: 'tourism',
    note: 'Mani Mandir (Waghji Palace) is a 1935 royal palace monument, not a temple.',
  },
  'jh-jamtara-parwat-vihar-vidyasagar': {
    classification: 'tourism',
    note: 'Vidyasagar Smriti Mandir is a memorial cottage/museum to Ishwar Chandra Vidyasagar, not a temple.',
  },
  'nubra-valley-hunder': {
    classification: 'tourism',
    note: 'Cold desert valley & sand dunes; Buddhist Heritage is a secondary regional tag.',
  },
  'gangtok-tsomgo-nathula': {
    classification: 'tourism',
    note: 'High-altitude glacial lake & mountain pass; primary experience is alpine tourism.',
  },

  // --- Pure Pilgrimage (misclassified under Heritage / Archaeology / Buddhism / Culture) ---
  'undavalli-caves': {
    classification: 'pilgrimage',
    tradition: 'Hindu',
    note: '7th-century rock-cut cave temple housing reclining Anantasayana Vishnu.',
  },
  'vikramshila-mahavihara': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'Ancient Vajrayana Buddhist monastic university (Mahavihara).',
  },
  'kesaria-stupa': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'Sacred Buddhist stupa where Buddha gave his begging bowl to the Licchavis.',
  },
  'tala-deorani-jethani-temples': {
    classification: 'pilgrimage',
    tradition: 'Hindu',
    note: '5th-century Gupta-era Shiva/Hindu temples.',
  },
  'ramakrishna-mission-narayanpur': {
    classification: 'pilgrimage',
    tradition: 'Interfaith / Spiritual',
    note: 'Spiritual ashram & mission center.',
  },
  'safa-masjid-ponda': {
    classification: 'pilgrimage',
    tradition: 'Islamic',
    note: '1560 CE historic mosque & Islamic heritage monument.',
  },
  'up-budaun-shahi-jama-masjid-12th-century': {
    classification: 'pilgrimage',
    tradition: 'Islamic',
    note: '13th-century Shamsi Jama Masjid & Sufi shrines.',
  },
  'up-kaushambi-ghositarama-monastery-and-ashokan-pillar': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'Ancient Buddhist monastery where Buddha spent rainy seasons.',
  },
  'up-kushinagar-mahaparinirvana-temple': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'One of the Four Holy Buddhist Pilgrimage sites (Mahaparinirvana).',
  },
  'up-shrawasti-jetavana-monastery': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'Supreme Buddhist pilgrimage center (Jetavana Monastery).',
  },
  'up-siddharthnagar-kapilvastu-piprahwa-stupa': {
    classification: 'pilgrimage',
    tradition: 'Buddhist',
    note: 'Kapilvastu & Piprahwa Buddha relic stupa.',
  },

  // --- Both (Genuine Dual Tourism + Pilgrimage Complexes) ---
  'medak-fort-cathedral': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Medak Cathedral + 12th-century Kakatiya Hill Citadel.',
  },
  'ts-medak-cathedral-medak-fort': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Asia’s largest diocesan cathedral + Medak Fort.',
  },
  'palin-river-valley': {
    classification: 'both',
    tradition: 'Christian',
    note: 'River valley, pine hills & Holy Rosary Church.',
  },
  'basilica-of-bom-jesus': {
    classification: 'both',
    tradition: 'Christian',
    note: 'UNESCO World Heritage site & major Christian pilgrimage basilica.',
  },
  'our-lady-immaculate-conception': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Iconic Panaji landmark & active Baroque church.',
  },
  'divar-island-piety': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Mandovi river island heritage & Our Lady of Piety Church.',
  },
  'hr-panipat-battlefield-memorial': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Kala Amb battlefield memorial & Babur’s 1526 Kabuli Bagh Mosque.',
  },
  'hp-chamba-khajjiar-dalhousie': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Khajjiar alpine meadow & Lakshmi Narayan Temple Complex.',
  },
  'mh-wardha-sevagram-ashram': {
    classification: 'both',
    tradition: 'Interfaith / Spiritual',
    note: 'Gandhi’s Sevagram Ashram & Paunar spiritual heritage.',
  },
  'mn-kakching-garden': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Kakching Eco-Garden & Mahadev Temple.',
  },
  'pb-kapurthala-jagatjit-palace': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Jagatjit Palace & historic Moorish Mosque.',
  },
  'rj-baran-shergarh-kakoni': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Shergarh Fort & Kakoni archaeological temples.',
  },
  'rj-dausa-chand-baori-abhaneri': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Chand Baori stepwell & Harshat Mata Temple.',
  },
  'tn-chengalpattu-mahabalipuram-shore-temple': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'UNESCO Pallava monuments & Shore Temple.',
  },
  'tr-dhalai-dumboor-lake': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Dumboor Lake, 48 islands & Longtharai Mandir.',
  },
  'up-bijnor-upper-ganges-canal-and-kanva-ashram': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Ganga Barrage sanctuary & Kanva Ashram.',
  },
  'up-firozabad-glass-bangle-industry-heritage': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Glass City heritage & Sufi Shah Sufi Dargah.',
  },
  'up-jaunpur-atala-mosque-and-shahi-bridge': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Atala Masjid & 16th-century Shahi Bridge.',
  },
  'up-mahoba-madan-sagar-and-chandel-forts': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Chandel lakes/forts & Rahila Sun Temple.',
  },
  'up-mainpuri-saman-bird-sanctuary': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Ramsar bird sanctuary & Chyavan Ashram.',
  },
  'up-meerut-shaheed-smarak-1857-uprising': {
    classification: 'both',
    tradition: 'Christian',
    note: '1857 Shaheed Smarak & historic St John’s Church.',
  },
  'up-saharanpur-shakumbhari-devi-botanical-gardens': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Maa Shakumbhari Devi Shakti Peeth & 1750 Company Garden.',
  },
  'uk-pithoragarh-patal-bhuvaneshwar': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Subterranean cave temple & Munsiyari Himalayan vistas.',
  },
  'wb-cooch-behar-royal-palace': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Cooch Behar Palace & Madan Mohan Temple.',
  },
  'wb-murshidabad-hazarduari-palace': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Hazarduari Palace Museum & Katra Mosque.',
  },
  'wb-bankura-bishnupur-terracotta-temples': {
    classification: 'both',
    tradition: 'Hindu',
    note: '17th-century terracotta temples & Baluchari craft heritage.',
  },
  'wb-jhargram-palace-chilkigarh': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Jhargram Palace & Chilkigarh Kanak Durga Temple.',
  },
  'wb-hooghly-bandel-church-chandannagar': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Bandel Basilica (1599 CE) & Chandannagar French Strand.',
  },
  'dn-daman-moti-daman-fort-bom-jesus': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Moti Daman Fort, Jampore Beach & Church of Bom Jesus.',
  },
  'dn-diu-fort-naida-caves': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Diu Fort, Naida Caves & St. Paul’s Church.',
  },
  'dl-central-delhi-red-fort-chandni-chowk': {
    classification: 'both',
    tradition: 'Islamic',
    note: 'Red Fort (UNESCO), Chandni Chowk & Jama Masjid.',
  },
  'dl-south-east-delhi-humayun-tomb-lotus-temple': {
    classification: 'both',
    tradition: 'Interfaith / Spiritual',
    note: 'Humayun’s Tomb (UNESCO), Sunder Nursery & Bahá’í Lotus Temple.',
  },
  'jk-jammu-bahu-fort-raghunath-temple': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Bahu Fort & Raghunath Temple / Bawe Wali Mata shrine.',
  },
  'jk-pulwama-pampore-saffron-avantishwar': {
    classification: 'both',
    tradition: 'Hindu',
    note: 'Pampore saffron fields & 9th-century Avantishwar Temple.',
  },
  'la-leh-pangong-tso-thiksey': {
    classification: 'both',
    tradition: 'Buddhist',
    note: 'Pangong Tso Lake & Thiksey Monastery.',
  },
  'py-mahe-river-walkway-st-teresa': {
    classification: 'both',
    tradition: 'Christian',
    note: 'Mahe River Walkway, Tagore Park & St. Teresa’s Church.',
  },
};

const CORE_PILGRIMAGE_CATS = [
  'temple',
  'jyotirlinga',
  'char dham',
  'pilgrimage',
  'ghat',
  'spiritual',
  'shrine',
  'monaster',
];

export function inferSpiritualTradition(d: AtlasDestination): SpiritualTradition {
  const text = `${d.name} ${d.category || ''} ${(d.categories || []).join(' ')} ${d.summary || ''}`.toLowerCase();
  if (/\b(buddhist|buddha|stupa|monastery|gompa|mahavihara|viharas?)\b/.test(text)) return 'Buddhist';
  if (/\b(gurudwara|gurdwara|sikh|harmandir|golden temple|hemis? sahib|takht)\b/.test(text)) return 'Sikh';
  if (/\b(church|basilica|cathedral|christian|st\.|saint)\b/.test(text)) return 'Christian';
  if (/\b(mosque|masjid|dargah|islamic|sufi|jama)\b/.test(text)) return 'Islamic';
  if (/\b(jain|derasar|tirthankar|palitana|dilwara|gommateshwara|shravanabelagola)\b/.test(text)) return 'Jain';
  if (/\b(ashram|lotus temple|bahá|baha|interfaith|spiritual)\b/.test(text)) return 'Interfaith / Spiritual';
  return 'Hindu';
}

export function getCanonicalMeta(d: AtlasDestination): CanonicalDestinationMeta {
  const dup = DUPLICATE_CANONICAL_MAP[d.id];
  const canonicalId = dup ? dup.canonicalId : d.id;
  const aliasOf = dup && dup.canonicalId !== d.id ? dup.canonicalId : undefined;
  const aliasIds = dup && dup.canonicalId === d.id ? dup.aliasIds : undefined;

  const override = REVIEWED_CLASSIFICATION_OVERRIDES[d.id];
  if (override) {
    return {
      classification: override.classification,
      tradition: override.tradition,
      canonicalId,
      aliasOf,
      aliasIds,
      reviewNote: override.note,
    };
  }

  const catLow = `${d.category || ''} ${(d.categories || []).join(' ')}`.toLowerCase();
  const isCorePilgrimage = CORE_PILGRIMAGE_CATS.some((kw) => catLow.includes(kw));

  if (isCorePilgrimage) {
    return {
      classification: 'pilgrimage',
      tradition: inferSpiritualTradition(d),
      canonicalId,
      aliasOf,
      aliasIds,
    };
  }

  return {
    classification: 'tourism',
    canonicalId,
    aliasOf,
    aliasIds,
  };
}

/**
 * Category-based SVG data-URI fallback for destinations whose local /images/cards/...
 * asset is unavailable on disk. Never misrepresents an unrelated photograph as the destination.
 */
export function getRepresentativeCategoryPhoto(
  category?: string,
  classification?: DestinationClassification
): string {
  const cat = (category || '').toLowerCase();
  if (cat.includes('ghat') || cat.includes('ashram') || cat.includes('river')) {
    return '/images/covers/india-ghats.jpg';
  }
  if (cat.includes('beach') || cat.includes('island') || cat.includes('coast')) {
    return '/images/covers/india-beaches.jpg';
  }
  if (cat.includes('hill') || cat.includes('mountain') || cat.includes('valley') || cat.includes('glacier')) {
    return '/images/covers/india-himalayas.jpg';
  }
  if (cat.includes('fort') || cat.includes('palace') || cat.includes('heritage') || cat.includes('monument')) {
    return '/images/covers/india-heritage.jpg';
  }
  if (
    cat.includes('temple') ||
    cat.includes('jyotirlinga') ||
    cat.includes('char dham') ||
    cat.includes('pilgrim') ||
    cat.includes('spiritual') ||
    classification === 'pilgrimage'
  ) {
    return '/images/covers/india-temples.jpg';
  }
  return '/images/covers/india-nature.jpg';
}

export function getCategoryFallbackImage(category?: string, classification?: DestinationClassification): string {
  const cat = (category || '').toLowerCase();
  let bg1 = '#0B3528';
  let bg2 = '#146B51';
  let label = category || (classification === 'pilgrimage' ? 'Sacred Bharat' : 'Explore Bharat');

  if (cat.includes('temple') || cat.includes('jyotirlinga') || cat.includes('char dham') || cat.includes('pilgrim') || cat.includes('spiritual') || cat.includes('ghat')) {
    bg1 = '#5A2D0C';
    bg2 = '#9A4F16';
  } else if (cat.includes('beach') || cat.includes('island') || cat.includes('lake')) {
    bg1 = '#0C3B5E';
    bg2 = '#146B8C';
  } else if (cat.includes('hill') || cat.includes('mountain') || cat.includes('valley') || cat.includes('glacier')) {
    bg1 = '#163A32';
    bg2 = '#286655';
  } else if (cat.includes('fort') || cat.includes('palace') || cat.includes('heritage') || cat.includes('monument')) {
    bg1 = '#4A2E1B';
    bg2 = '#7A4E2D';
  } else if (cat.includes('wildlife') || cat.includes('sanctuar') || cat.includes('national park') || cat.includes('nature')) {
    bg1 = '#123D24';
    bg2 = '#22663D';
  }

  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="800" height="450" fill="url(#g)"/><circle cx="680" cy="95" r="52" fill="#D4AF37" fill-opacity="0.22"/><path d="M0 360 Q200 290 400 340 T800 320 L800 450 L0 450 Z" fill="#000000" fill-opacity="0.22"/><text x="400" y="215" text-anchor="middle" font-family="Georgia, serif" font-size="28" font-weight="bold" fill="#FAF6ED">${safeLabel}</text><text x="400" y="250" text-anchor="middle" font-family="sans-serif" font-size="14" letter-spacing="3" fill="#D4AF37">NIKDHARA · CATEGORY PLACEHOLDER</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Verified local card images copied from BHARATONE into YATRA/public/images/cards/.
 * Any other local /images/... path that is missing on disk falls back to getCategoryFallbackImage().
 */
export const VERIFIED_LOCAL_CARD_IMAGES = new Set<string>([
  '/images/cards/goa-card.jpg',
  '/images/cards/goa.jpg',
  '/images/cards/jaipur-card.jpg',
  '/images/cards/jaipur.jpg',
  '/images/cards/kedarnath-card.jpg',
  '/images/cards/kedarnath.jpg',
  '/images/cards/rameswaram-card.jpg',
  '/images/cards/rameswaram.jpg',
  '/images/cards/rishikesh-card.jpg',
  '/images/cards/rishikesh.jpg',
  '/images/cards/varanasi-ghats-card.jpg',
  '/images/cards/varanasi.jpg',
]);

export function resolveCanonicalDestinationId(id: string): string {
  const dup = DUPLICATE_CANONICAL_MAP[id];
  return dup ? dup.canonicalId : id;
}

export function resolveDestinationImage(d: AtlasDestination): string {
  const img = (d.image || '').trim();
  if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('data:')) {
    return img;
  }
  if (VERIFIED_LOCAL_CARD_IMAGES.has(img)) {
    return img;
  }
  const meta = getCanonicalMeta(d);
  return getCategoryFallbackImage(d.category, meta.classification);
}

export interface CanonicalDestination extends AtlasDestination {
  canonicalMeta: CanonicalDestinationMeta;
  resolvedImage: string;
}

let cachedCanonicalList: CanonicalDestination[] | null = null;

export function getCanonicalDestinations(): CanonicalDestination[] {
  if (cachedCanonicalList) return cachedCanonicalList;
  const list: CanonicalDestination[] = [];
  for (const d of ATLAS_DESTINATIONS) {
    const meta = getCanonicalMeta(d);
    if (meta.aliasOf) continue; // exclude legacy duplicate alias from primary listing
    list.push({
      ...d,
      canonicalMeta: meta,
      resolvedImage: resolveDestinationImage(d),
    });
  }
  cachedCanonicalList = list;
  return list;
}

export function getExploreBharatDestinations(): CanonicalDestination[] {
  return getCanonicalDestinations().filter(
    (d) => d.canonicalMeta.classification === 'tourism' || d.canonicalMeta.classification === 'both'
  );
}

export function getPilgrimageDestinations(): CanonicalDestination[] {
  return getCanonicalDestinations().filter(
    (d) => d.canonicalMeta.classification === 'pilgrimage' || d.canonicalMeta.classification === 'both'
  );
}
