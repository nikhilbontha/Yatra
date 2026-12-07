import { IndiaRegionInterest, UserQuestionnaire, getActiveQuestionnaireSync } from './auth';

export interface IndiaRegionTheme {
  id: IndiaRegionInterest;
  label: string;
  tagline: string;
  heroCover: string;
  accentBg: string;
  topDestinations: { name: string; state: string; highlight: string }[];
  starterTripTitle: string;
  starterDestination: string;
}

export const INDIA_REGION_THEMES: Record<IndiaRegionInterest, IndiaRegionTheme> = {
  temples: {
    id: 'temples',
    label: 'Temples & Spiritual Bharat',
    tagline: 'Jyotirlingas, Shakti Peethas, sacred rivers & ancient gopurams',
    heroCover: '/images/covers/india-temples.jpg',
    accentBg: 'from-[#0B3528] to-[#146B51]',
    topDestinations: [
      { name: 'Rameswaram', state: 'Tamil Nadu', highlight: '22 Theerthams & Ramanathaswamy' },
      { name: 'Varanasi Ghats', state: 'Uttar Pradesh', highlight: 'Kashi Vishwanath & Ganga Aarti' },
      { name: 'Kedarnath', state: 'Uttarakhand', highlight: 'Himalayan Jyotirlinga Trek' },
      { name: 'Madurai', state: 'Tamil Nadu', highlight: 'Meenakshi Amman Temple' },
    ],
    starterTripTitle: 'Sacred Bharat Temple Yatra',
    starterDestination: 'Varanasi • Madurai • Rameswaram',
  },
  mountains: {
    id: 'mountains',
    label: 'Mountains & Cool Climate',
    tagline: 'Snow-capped Himalayas, misty tea hills & alpine valleys',
    heroCover: '/images/covers/india-himalayas.jpg',
    accentBg: 'from-[#0F3D3E] to-[#1E6F5C]',
    topDestinations: [
      { name: 'Manali & Solang', state: 'Himachal Pradesh', highlight: 'Snow passes & pine valleys' },
      { name: 'Leh–Ladakh', state: 'Ladakh', highlight: 'Pangong Lake & Khardung La' },
      { name: 'Munnar', state: 'Kerala', highlight: 'Tea estates & Eravikulam' },
      { name: 'Darjeeling', state: 'West Bengal', highlight: 'Tiger Hill sunrise & toy train' },
    ],
    starterTripTitle: 'Himalayan Cool Climate Escape',
    starterDestination: 'Shimla • Manali • Kasol',
  },
  beaches: {
    id: 'beaches',
    label: 'Beaches & Coastal India',
    tagline: 'Golden coastlines, coral islands, backwaters & ocean sunsets',
    heroCover: '/images/covers/india-beaches.jpg',
    accentBg: 'from-[#0B4F6C] to-[#148F77]',
    topDestinations: [
      { name: 'Havelock Island', state: 'Andaman & Nicobar', highlight: 'Radhanagar Beach & coral reefs' },
      { name: 'Varkala', state: 'Kerala', highlight: 'Red cliffs & Arabian Sea' },
      { name: 'Palolem & Agonda', state: 'Goa', highlight: 'Palm coves & sunset shacks' },
      { name: 'Gokarna', state: 'Karnataka', highlight: 'Om Beach & coastal trail' },
    ],
    starterTripTitle: 'Coastal & Island Retreat',
    starterDestination: 'Goa • Gokarna • Varkala',
  },
  deserts: {
    id: 'deserts',
    label: 'Deserts & Royal Forts',
    tagline: 'Golden sand dunes, Rajputana palaces & White Rann under the stars',
    heroCover: '/images/covers/india-heritage.jpg',
    accentBg: 'from-[#7C3F00] to-[#B45309]',
    topDestinations: [
      { name: 'Jaisalmer', state: 'Rajasthan', highlight: 'Sam Sand Dunes & Sonar Quila' },
      { name: 'Rann of Kutch', state: 'Gujarat', highlight: 'White Salt Desert & full moon' },
      { name: 'Udaipur', state: 'Rajasthan', highlight: 'City Palace & Lake Pichola' },
      { name: 'Jaipur', state: 'Rajasthan', highlight: 'Amber Fort & Hawa Mahal' },
    ],
    starterTripTitle: 'Royal Desert & Forts Circuit',
    starterDestination: 'Jaipur • Jodhpur • Jaisalmer',
  },
  wildlife: {
    id: 'wildlife',
    label: 'Wildlife & Nature Trails',
    tagline: 'Tiger reserves, roaring waterfalls & lush Western Ghats',
    heroCover: '/images/covers/india-nature.jpg',
    accentBg: 'from-[#14532D] to-[#166534]',
    topDestinations: [
      { name: 'Jim Corbett', state: 'Uttarakhand', highlight: 'Bengal tiger safari & Ramganga' },
      { name: 'Kaziranga', state: 'Assam', highlight: 'One-horned rhino grasslands' },
      { name: 'Coorg & Kabini', state: 'Karnataka', highlight: 'Coffee mist & elephant herds' },
      { name: 'Cherrapunji', state: 'Meghalaya', highlight: 'Living root bridges & falls' },
    ],
    starterTripTitle: 'Wild India Nature Safari',
    starterDestination: 'Coorg • Kabini • Wayanad',
  },
  heritage: {
    id: 'heritage',
    label: 'Heritage & Architecture',
    tagline: 'UNESCO stone marvels, ancient caves & timeless monuments',
    heroCover: '/images/covers/india-heritage.jpg',
    accentBg: 'from-[#4A2C2A] to-[#8C4A27]',
    topDestinations: [
      { name: 'Hampi', state: 'Karnataka', highlight: 'Vijayanagara boulders & Vittala' },
      { name: 'Ajanta & Ellora', state: 'Maharashtra', highlight: 'Kailasa rock-cut cave temple' },
      { name: 'Khajuraho', state: 'Madhya Pradesh', highlight: 'Chandela sandstone artistry' },
      { name: 'Konark', state: 'Odisha', highlight: 'Sun Temple chariot wheels' },
    ],
    starterTripTitle: 'Timeless Heritage Trail',
    starterDestination: 'Hampi • Badami • Pattadakal',
  },
  cities: {
    id: 'cities',
    label: 'Sightseeing & Cultural Cities',
    tagline: 'Vibrant bazaars, riverfronts, street food & historic quarters',
    heroCover: '/images/covers/india-ghats.jpg',
    accentBg: 'from-[#1E3A5F] to-[#0F5B44]',
    topDestinations: [
      { name: 'Varanasi', state: 'Uttar Pradesh', highlight: 'Dashashwamedh Ghat & alleys' },
      { name: 'Mysuru', state: 'Karnataka', highlight: 'Mysore Palace & Chamundi Hill' },
      { name: 'Hyderabad', state: 'Telangana', highlight: 'Charminar & Golconda Fort' },
      { name: 'Kolkata', state: 'West Bengal', highlight: 'Victoria Memorial & Howrah' },
    ],
    starterTripTitle: 'Grand Indian Cities Tour',
    starterDestination: 'Delhi • Agra • Jaipur',
  },
  adventure: {
    id: 'adventure',
    label: 'Adventure & Trekking',
    tagline: 'River rafting, high-altitude treks & thrilling expeditions',
    heroCover: '/images/covers/india-himalayas.jpg',
    accentBg: 'from-[#0B3528] to-[#0E7490]',
    topDestinations: [
      { name: 'Rishikesh', state: 'Uttarakhand', highlight: 'Ganga white-water rafting' },
      { name: 'Spiti Valley', state: 'Himachal Pradesh', highlight: 'Key Monastery & high passes' },
      { name: 'Zanskar', state: 'Ladakh', highlight: 'Chadar & alpine expeditions' },
      { name: 'Andaman', state: 'Andaman & Nicobar', highlight: 'Scuba diving & sea kayaking' },
    ],
    starterTripTitle: 'Himalayan Adventure Expedition',
    starterDestination: 'Rishikesh • Auli • Chopta',
  },
};

export function getPersonalizedTheme(
  questionnaire?: UserQuestionnaire | null
): IndiaRegionTheme {
  const q = questionnaire ?? getActiveQuestionnaireSync();
  const primary = q?.primaryRegion || q?.interests?.[0] || 'temples';
  return INDIA_REGION_THEMES[primary] || INDIA_REGION_THEMES.temples;
}

export function getPersonalizedCoverForTrip(
  tripCover?: string,
  questionnaire?: UserQuestionnaire | null
): string {
  if (tripCover && tripCover.trim() && !tripCover.startsWith('blob:')) {
    return tripCover;
  }
  return getPersonalizedTheme(questionnaire).heroCover;
}
