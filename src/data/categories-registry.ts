// BHARATONE TYPED CATEGORY REGISTRY
// Centralized, verified categories for national travel discovery across India

export interface CategoryDefinition {
  id: string;
  name: string;
  shortTitle: string;
  description: string;
  iconName: string;
  accentColor: string;
  badgeLabel: string;
  tagMatches: string[];
  canonicalIds?: string[];
  featuredIds?: string[];
  cameraFit: {
    padding: { top: number; bottom: number; left: number; right: number };
    pitch?: number;
    minZoom?: number;
    maxZoom?: number;
  };
}

export const CATEGORIES_REGISTRY: CategoryDefinition[] = [
  {
    "id": "all",
    "name": "All Destinations",
    "shortTitle": "All India",
    "description": "Explore India in an immersive 3D view. Discover sacred temples, heritage landmarks, waterfalls, beaches, and mountain retreats across all 36 regions.",
    "iconName": "Compass",
    "accentColor": "#F59E0B",
    "badgeLabel": "National Atlas",
    "tagMatches": [
      "all"
    ],
    "cameraFit": {
      "padding": {
        "top": 70,
        "bottom": 100,
        "left": 80,
        "right": 380
      },
      "pitch": 46
    }
  },
  {
    "id": "jyotirlingas",
    "name": "12 Jyotirlingas",
    "shortTitle": "Jyotirlingas",
    "description": "The 12 radiant self-manifested (Swayambhu) Jyotirlinga shrines of Lord Shiva, spanning from Somnath on the Arabian Sea to Kedarnath in the Garhwal Himalayas.",
    "iconName": "Flame",
    "accentColor": "#F97316",
    "badgeLabel": "12 Sacred Shrines",
    "tagMatches": [
      "jyotirlingas"
    ],
    "canonicalIds": [
      "somnath",
      "mallikarjuna",
      "mahakaleshwar",
      "omkareshwar",
      "kedarnath",
      "bhimashankar",
      "kashi",
      "trimbakeshwar",
      "vaidyanath",
      "nageshwar",
      "rameshwaram",
      "grishneshwar"
    ],
    "featuredIds": [
      "somnath",
      "kashi",
      "kedarnath",
      "mallikarjuna",
      "mahakaleshwar"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "chardhams",
    "name": "Char Dham",
    "shortTitle": "Char Dham",
    "description": "The four sacred cardinal pillars of Sanatana Dharma established by Adi Shankaracharya: Badrinath (North), Dwarka (West), Puri (East), and Rameshwaram (South).",
    "iconName": "MountainSnow",
    "accentColor": "#EAB308",
    "badgeLabel": "4 Cardinal Pillars",
    "tagMatches": [
      "char dhams"
    ],
    "canonicalIds": [
      "badrinath",
      "dwarka",
      "puri",
      "rameshwaram",
      "kedarnath"
    ],
    "featuredIds": [
      "badrinath",
      "puri",
      "dwarka",
      "rameshwaram"
    ],
    "cameraFit": {
      "padding": {
        "top": 90,
        "bottom": 130,
        "left": 110,
        "right": 450
      },
      "pitch": 35
    }
  },
  {
    "id": "historic",
    "name": "Historic Places",
    "shortTitle": "Historic",
    "description": "Magnificent archaeological monuments, ancient empires, rock-cut architecture, and royal capitals reflecting three millennia of Indian civilization.",
    "iconName": "Castle",
    "accentColor": "#D97706",
    "badgeLabel": "Monuments & Eras",
    "tagMatches": [
      "heritage",
      "historic",
      "forts",
      "caves"
    ],
    "canonicalIds": [
      "tajmahal",
      "hampi",
      "konark",
      "khajuraho",
      "jaipur",
      "charminar",
      "ajanta-caves",
      "ellora-caves",
      "mahabalipuram",
      "sanchi",
      "lepakshi",
      "gandikota",
      "amaravati-buddha"
    ],
    "featuredIds": [
      "tajmahal",
      "hampi",
      "khajuraho",
      "konark",
      "jaipur"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 36
    }
  },
  {
    "id": "temples",
    "name": "Ancient Temples",
    "shortTitle": "Temples",
    "description": "Sacred stone mandirs celebrated for exquisite Nagara, Dravidian, Kalinga, and Vesara architectural styles, divine energy, and living spiritual traditions.",
    "iconName": "Landmark",
    "accentColor": "#F59E0B",
    "badgeLabel": "Sacred Kshetras",
    "tagMatches": [
      "temples",
      "jyotirlingas",
      "char dhams",
      "pilgrimage"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "forts",
    "name": "Forts & Palaces",
    "shortTitle": "Forts",
    "description": "Imposing hill citadels, massive basalt fortifications, and royal palaces built by Rajput, Maratha, Kakatiya, and Deccan rulers.",
    "iconName": "Shield",
    "accentColor": "#FB923C",
    "badgeLabel": "Citadels & Palaces",
    "tagMatches": [
      "forts",
      "palaces"
    ],
    "canonicalIds": [
      "jaipur",
      "gandikota",
      "bhongir-fort",
      "warangal",
      "medak-fort-cathedral",
      "hyderabad",
      "ranthambore"
    ],
    "featuredIds": [
      "jaipur",
      "gandikota",
      "warangal",
      "bhongir-fort"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 40
    }
  },
  {
    "id": "waterfalls",
    "name": "Waterfalls",
    "shortTitle": "Waterfalls",
    "description": "Spectacular natural cataracts, plunge waterfalls, and multi-tiered cascades tumbling through lush Western Ghats and Deccan rainforests.",
    "iconName": "Waves",
    "accentColor": "#38BDF8",
    "badgeLabel": "Natural Cascades",
    "tagMatches": [
      "waterfalls",
      "falls"
    ],
    "canonicalIds": [
      "jogfalls",
      "dudhsagar",
      "athirappilly",
      "chitrakote",
      "kuntala-falls",
      "bogatha-falls",
      "mallelatheertham",
      "nohkalikai",
      "araku-valley"
    ],
    "featuredIds": [
      "jogfalls",
      "dudhsagar",
      "athirappilly",
      "chitrakote"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 42
    }
  },
  {
    "id": "beaches",
    "name": "Beaches",
    "shortTitle": "Beaches",
    "description": "Sun-drenched golden sands, Blue Flag certified shores, coconut lagoons, and historic light-house capes along the Indian Ocean coastline.",
    "iconName": "Palmtree",
    "accentColor": "#10B981",
    "badgeLabel": "Coastal Paradises",
    "tagMatches": [
      "beaches",
      "beach",
      "coastal"
    ],
    "canonicalIds": [
      "goa",
      "rushikonda",
      "radhanagar",
      "puri",
      "rameshwaram"
    ],
    "featuredIds": [
      "goa",
      "rushikonda",
      "radhanagar"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 36
    }
  },
  {
    "id": "mountains",
    "name": "Mountains & Hill Stations",
    "shortTitle": "Mountains",
    "description": "Misty pine valleys, tea plantation slopes, and high-altitude Himalayan mountain passes with authentic elevation relief.",
    "iconName": "Mountain",
    "accentColor": "#A855F7",
    "badgeLabel": "High Altitudes",
    "tagMatches": [
      "hill stations",
      "mountains",
      "himalayan shrine"
    ],
    "canonicalIds": [
      "manali",
      "shimla",
      "darjeeling",
      "munnar",
      "ooty",
      "araku-valley",
      "horsley-hills",
      "gulmarg",
      "kedarnath",
      "badrinath"
    ],
    "featuredIds": [
      "manali",
      "darjeeling",
      "munnar",
      "araku-valley"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 48
    }
  },
  {
    "id": "wildlife",
    "name": "National Parks & Wildlife",
    "shortTitle": "Wildlife",
    "description": "Protected UNESCO biosphere reserves, prime tiger sanctuaries, and biodiversity hotspots harboring Asiatic lions and one-horned rhinos.",
    "iconName": "PawPrint",
    "accentColor": "#F43F5E",
    "badgeLabel": "Tiger & Safari Parks",
    "tagMatches": [
      "wildlife",
      "national park"
    ],
    "canonicalIds": [
      "corbett",
      "kaziranga",
      "gir",
      "ranthambore"
    ],
    "featuredIds": [
      "corbett",
      "kaziranga",
      "gir"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "buddhist",
    "name": "Buddhist Heritage",
    "shortTitle": "Buddhist Sites",
    "description": "Sacred sites of Lord Buddha's life, monastic rock-cut viharas, and ancient stupas at Bodh Gaya, Sarnath, and Amaravati.",
    "iconName": "Sparkles",
    "accentColor": "#F59E0B",
    "badgeLabel": "Dharma & Stupas",
    "tagMatches": [
      "buddhist",
      "buddha",
      "stupa"
    ],
    "canonicalIds": [
      "bodhgaya",
      "sarnath",
      "amaravati-buddha",
      "nagarjunasagar",
      "ajanta-caves",
      "sanchi"
    ],
    "featuredIds": [
      "bodhgaya",
      "sarnath",
      "amaravati-buddha",
      "sanchi"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "unesco",
    "name": "UNESCO World Heritage Sites",
    "shortTitle": "UNESCO Sites",
    "description": "Universally acclaimed cultural landmarks, medieval stone temples, and national biospheres recognized by UNESCO for humanity.",
    "iconName": "Award",
    "accentColor": "#3B82F6",
    "badgeLabel": "World Heritage",
    "tagMatches": [
      "unesco"
    ],
    "canonicalIds": [
      "tajmahal",
      "hampi",
      "konark",
      "khajuraho",
      "ramappa",
      "kaziranga",
      "jaipur",
      "ajanta-caves",
      "ellora-caves",
      "mahabalipuram",
      "sanchi",
      "ranthambore"
    ],
    "featuredIds": [
      "tajmahal",
      "hampi",
      "ramappa",
      "khajuraho"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "caves",
    "name": "Caves & Rock-Cut Architecture",
    "shortTitle": "Caves",
    "description": "Ancient subterranean marvels: million-year-old limestone karst caverns and centuries-old monolithic rock-cut cave temples.",
    "iconName": "Layers",
    "accentColor": "#64748B",
    "badgeLabel": "Underground Marvels",
    "tagMatches": [
      "caves"
    ],
    "canonicalIds": [
      "borra-caves",
      "ajanta-caves",
      "ellora-caves"
    ],
    "featuredIds": [
      "borra-caves",
      "ajanta-caves",
      "ellora-caves"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 42
    }
  },
  {
    "id": "lakes-rivers",
    "name": "Lakes & Sacred Rivers",
    "shortTitle": "Lakes & Rivers",
    "description": "Holy river bathing ghats of the Ganga, hanging bridge suspension lakes, and serene tropical backwaters.",
    "iconName": "Ship",
    "accentColor": "#06B6D4",
    "badgeLabel": "Sacred Waters",
    "tagMatches": [
      "lakes",
      "rivers",
      "ghats"
    ],
    "canonicalIds": [
      "kashi",
      "alleppey",
      "laknavaram",
      "nagarjunasagar",
      "rishikesh"
    ],
    "featuredIds": [
      "kashi",
      "alleppey",
      "laknavaram"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "adventure",
    "name": "Adventure & Trekking",
    "shortTitle": "Adventure",
    "description": "High-altitude Himalayan pilgrimage trails, river rapids, alpine skiing slopes, and deep canyon gorges.",
    "iconName": "Compass",
    "accentColor": "#EC4899",
    "badgeLabel": "Trails & Thrills",
    "tagMatches": [
      "adventure",
      "trekking"
    ],
    "canonicalIds": [
      "kedarnath",
      "gulmarg",
      "rishikesh",
      "manali",
      "gandikota"
    ],
    "featuredIds": [
      "kedarnath",
      "gulmarg",
      "rishikesh"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 46
    }
  },
  {
    "id": "pilgrimage",
    "name": "Pilgrimage Destinations",
    "shortTitle": "Pilgrimage",
    "description": "Sacred tirthas, Shakti Peethas, Kumbh Mela riverbanks, and sanctified divine journeys of faith across Bharat.",
    "iconName": "Footprints",
    "accentColor": "#F97316",
    "badgeLabel": "Sacred Yatra",
    "tagMatches": [
      "pilgrimage",
      "jyotirlingas",
      "char dhams",
      "temples"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "cultural-cities",
    "name": "Cultural Heritage Cities",
    "shortTitle": "Cultural Cities",
    "description": "Ancient continuous living cities where music, traditional crafts, sacred ghats, and festive heritage thrive.",
    "iconName": "Crown",
    "accentColor": "#8B5CF6",
    "badgeLabel": "Living Heritage",
    "tagMatches": [
      "cultural"
    ],
    "canonicalIds": [
      "kashi",
      "madurai",
      "amritsar",
      "jaipur",
      "hyderabad"
    ],
    "featuredIds": [
      "kashi",
      "madurai",
      "amritsar",
      "jaipur"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "food",
    "name": "Famous Food Destinations",
    "shortTitle": "Food Capitals",
    "description": "Iconic culinary capitals celebrated for authentic Andhra thalis, Hyderabadi biryani, Amritsari kulchas, and Kashi sweets.",
    "iconName": "Utensils",
    "accentColor": "#E11D48",
    "badgeLabel": "Culinary Capitals",
    "tagMatches": [
      "food"
    ],
    "canonicalIds": [
      "hyderabad",
      "kashi",
      "amritsar",
      "jaipur",
      "tirupati",
      "goa"
    ],
    "featuredIds": [
      "hyderabad",
      "kashi",
      "amritsar",
      "jaipur"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 38
    }
  },
  {
    "id": "road-trips",
    "name": "Scenic Road Trips",
    "shortTitle": "Scenic Routes",
    "description": "Breathtaking highway corridors through misty mountain hairpin bends, ocean cliffs, and red canyon bridges.",
    "iconName": "Car",
    "accentColor": "#14B8A6",
    "badgeLabel": "Scenic Corridors",
    "tagMatches": [
      "scenic",
      "road trip"
    ],
    "canonicalIds": [
      "araku-valley",
      "gandikota",
      "manali",
      "munnar",
      "dudhsagar"
    ],
    "featuredIds": [
      "araku-valley",
      "gandikota",
      "manali"
    ],
    "cameraFit": {
      "padding": {
        "top": 80,
        "bottom": 130,
        "left": 100,
        "right": 440
      },
      "pitch": 42
    }
  }
];

export function getCategoryById(id: string): CategoryDefinition {
  const cat = CATEGORIES_REGISTRY.find(c => c.id.toLowerCase() === id.toLowerCase());
  return cat || CATEGORIES_REGISTRY[0]; // Fallback to All Destinations
}

export function matchesCategory(destination: any, categoryId: string): boolean {
  if (!categoryId || categoryId === "all") return true;
  const def = getCategoryById(categoryId);
  if (!def) return true;

  // 1. Check canonical destination IDs (highest priority)
  if (def.canonicalIds && def.canonicalIds.includes(destination.id)) {
    return true;
  }

  // 2. Check tag matches against primary category and categories array
  const destCategory = (destination.category || "").toLowerCase();
  const destTags = (destination.categories || []).map((t: string) => t.toLowerCase());
  
  return def.tagMatches.some(tag => {
    const tLower = tag.toLowerCase();
    return destCategory === tLower || destTags.includes(tLower);
  });
}

export function getDestinationsForCategory(allDestinations: any[], categoryId: string): any[] {
  if (!categoryId || categoryId === "all") return allDestinations;
  return allDestinations.filter(d => matchesCategory(d, categoryId));
}

export function computeDestinationsBoundingBox(destinations: any[]): [number, number, number, number] | null {
  if (!destinations || destinations.length === 0) return null;
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  destinations.forEach(d => {
    const lat = d.coordinates?.lat;
    const lng = d.coordinates?.lng;
    if (typeof lat === "number" && typeof lng === "number") {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  });
  if (minLng === Infinity) return null;
  return [minLng, minLat, maxLng, maxLat];
}
