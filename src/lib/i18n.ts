/**
 * NIKDHARA V2.0 — Multilingual India (i18n)
 * Supports English, Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati.
 */
import { getSupabaseClient } from './supabase';
import { getActiveUserId, scopeStorageKey } from './user-isolation';

export type SupportedLanguage =
  | 'en'
  | 'te'
  | 'hi'
  | 'ta'
  | 'kn'
  | 'ml'
  | 'bn'
  | 'mr'
  | 'gu';

export const LANGUAGE_OPTIONS: { code: SupportedLanguage; nativeName: string; englishName: string }[] = [
  { code: 'en', nativeName: 'English', englishName: 'English' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati' },
];

export type TranslationKey =
  | 'myTrips'
  | 'signIn'
  | 'signUp'
  | 'exploreIndia'
  | 'map3d'
  | 'memories'
  | 'groups'
  | 'aiAssistant'
  | 'community'
  | 'safetySos'
  | 'travelLife'
  | 'language'
  | 'home'
  | 'myTripHistory'
  | 'pilgrimage'
  | 'planTrip'
  | 'travelResources'
  | 'travelTools'
  | 'savedBookmarks'
  | 'offlineDownloads'
  | 'profileSettings'
  | 'myTravelProfile'
  | 'personalInfo'
  | 'questionnaire'
  | 'travelPreferences'
  | 'accountSecurity'
  | 'accountLogin'
  | 'privacySecurity'
  | 'connectedDevices'
  | 'cloudDataManagement'
  | 'driveVault'
  | 'backupsRestore'
  | 'exportData'
  | 'syncSettings'
  | 'offlineAccess'
  | 'appPreferences'
  | 'settings'
  | 'notificationPrefs'
  | 'languageRegion'
  | 'storageSyncStatus'
  | 'helpSupport'
  | 'aboutNikdhara'
  | 'signOut'
  | 'backToProfile'
  | 'saveChanges'
  | 'cancel'
  | 'reset'
  | 'verifiedAccount'
  | 'syncNow'
  | 'live';

const EN_DICT: Record<TranslationKey, string> = {
  myTrips: 'My Trips',
  signIn: 'Sign In',
  signUp: 'Sign Up',
  exploreIndia: 'Explore India',
  map3d: 'India 3D Map',
  memories: 'Memories',
  groups: 'Travel Groups',
  aiAssistant: 'AI Travel Assistant',
  community: 'Community',
  safetySos: 'Safety & SOS',
  travelLife: 'My Travel Life',
  language: 'Language',
  home: 'Home',
  myTripHistory: 'My Trip History',
  pilgrimage: 'Pilgrimage & Spiritual Journeys',
  planTrip: 'Plan a Trip',
  travelResources: 'Travel Resources',
  travelTools: 'Travel Tools',
  savedBookmarks: 'Saved & Bookmarks',
  offlineDownloads: 'Downloads & Offline Places',
  profileSettings: 'Profile & Settings',
  myTravelProfile: 'MY TRAVEL PROFILE',
  personalInfo: 'Personal Information',
  questionnaire: 'Travel Profile Questionnaire',
  travelPreferences: 'My Travel Preferences',
  accountSecurity: 'ACCOUNT & SECURITY',
  accountLogin: 'Account & Login',
  privacySecurity: 'Privacy & Security',
  connectedDevices: 'Connected Devices',
  cloudDataManagement: 'CLOUD & DATA MANAGEMENT',
  driveVault: 'Drive Vault & Cloud Storage',
  backupsRestore: 'Backups & Restore',
  exportData: 'Export My Data (PDF, CSV, ZIP)',
  syncSettings: 'Sync Settings',
  offlineAccess: 'Offline Access',
  appPreferences: 'APP PREFERENCES',
  settings: 'Settings',
  notificationPrefs: 'Notification Preferences',
  languageRegion: 'Language & Region',
  storageSyncStatus: 'Storage & Sync Status',
  helpSupport: 'Help & Support',
  aboutNikdhara: 'About NIKDHARA',
  signOut: 'Sign Out',
  backToProfile: 'Back to Profile Home',
  saveChanges: 'Save Changes',
  cancel: 'Cancel',
  reset: 'Reset',
  verifiedAccount: 'Verified Account',
  syncNow: 'Sync Now',
  live: 'Live',
};

const TRANSLATIONS: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en: EN_DICT,
  te: {
    ...EN_DICT,
    myTrips: 'నా యాత్రలు',
    signIn: 'సైన్ ఇన్',
    signUp: 'సైన్ అప్',
    exploreIndia: 'భారత్ అన్వేషణ',
    map3d: 'భారత్ 3D మ్యాప్',
    memories: 'జ్ఞాపకాలు',
    groups: 'ప్రయాణ గ్రూపులు',
    aiAssistant: 'AI ప్రయాణ సహాయకుడు',
    community: 'కమ్యూనిటీ',
    safetySos: 'భద్రత & SOS',
    travelLife: 'నా ప్రయాణ చరిత్ర',
    language: 'భాష',
    home: 'హోమ్',
    myTripHistory: 'నా యాత్రల చరిత్ర',
    pilgrimage: 'పుణ్యక్షేత్ర యాత్రలు',
    planTrip: 'యాత్ర ప్లాన్ చేయండి',
    travelResources: 'ప్రయాణ వనరులు',
    travelTools: 'ప్రయాణ సాధనాలు',
    savedBookmarks: 'సేవ్ చేసినవి & బుక్‌మార్క్‌లు',
    offlineDownloads: 'డౌన్‌లోడ్‌లు & ఆఫ్‌లైన్',
    profileSettings: 'ప్రొఫైల్ & సెట్టింగ్‌లు',
    myTravelProfile: 'నా ప్రయాణ ప్రొఫైల్',
    personalInfo: 'వ్యక్తిగత సమాచారం',
    questionnaire: 'ప్రయాణ ప్రొఫైల్ ప్రశ్నావళి',
    travelPreferences: 'నా ప్రయాణ ప్రాధాన్యతలు',
    accountSecurity: 'ఖాతా & భద్రత',
    accountLogin: 'ఖాతా & లాగిన్',
    privacySecurity: 'గోప్యత & భద్రత',
    connectedDevices: 'కనెక్ట్ అయిన పరికరాలు',
    cloudDataManagement: 'క్లౌడ్ & డేటా నిర్వహణ',
    driveVault: 'డ్రైవ్ వాల్ట్ & క్లౌడ్ స్టోరేజ్',
    backupsRestore: 'బ్యాకప్‌లు & పునరుద్ధరణ',
    exportData: 'నా డేటా ఎగుమతి (PDF, CSV, ZIP)',
    syncSettings: 'సింక్ సెట్టింగ్‌లు',
    offlineAccess: 'ఆఫ్‌లైన్ యాక్సెస్',
    appPreferences: 'యాప్ ప్రాధాన్యతలు',
    settings: 'సెట్టింగ్‌లు',
    notificationPrefs: 'నోటిఫికేషన్ ప్రాధాన్యతలు',
    languageRegion: 'భాష & ప్రాంతం',
    storageSyncStatus: 'స్టోరేజ్ & సింక్ స్థితి',
    helpSupport: 'సహాయం & మద్దతు',
    aboutNikdhara: 'నిక్‌ధార గురించి',
    signOut: 'సైన్ అవుట్',
    backToProfile: 'ప్రొఫైల్ హోమ్‌కు వెళ్ళండి',
    saveChanges: 'మార్పులు సేవ్ చేయండి',
    cancel: 'రద్దు చేయండి',
    reset: 'రీసెట్',
    verifiedAccount: 'ధృవీకరించబడిన ఖాతా',
    syncNow: 'ఇప్పుడే సింక్ చేయండి',
    live: 'లైవ్',
  },
  hi: {
    ...EN_DICT,
    myTrips: 'मेरी यात्राएँ',
    signIn: 'साइन इन',
    signUp: 'साइन अप',
    exploreIndia: 'भारत खोजें',
    map3d: 'भारत 3D मानचित्र',
    memories: 'यादें',
    groups: 'यात्रा समूह',
    aiAssistant: 'AI यात्रा सहायक',
    community: 'समुदाय',
    safetySos: 'सुरक्षा और SOS',
    travelLife: 'मेरी यात्रा जीवन',
    language: 'भाषा',
    home: 'होम',
    myTripHistory: 'मेरा यात्रा इतिहास',
    pilgrimage: 'तीर्थ और आध्यात्मिक यात्राएँ',
    planTrip: 'यात्रा की योजना बनाएं',
    travelResources: 'यात्रा संसाधन',
    travelTools: 'यात्रा उपकरण',
    savedBookmarks: 'सहेजे गए और बुकमार्क',
    offlineDownloads: 'डाउनलोड और ऑफ़लाइन स्थान',
    profileSettings: 'प्रोफ़ाइल और सेटिंग्स',
    myTravelProfile: 'मेरी यात्रा प्रोफ़ाइल',
    personalInfo: 'व्यक्तिगत जानकारी',
    questionnaire: 'यात्रा प्रोफ़ाइल प्रश्नावली',
    travelPreferences: 'मेरी यात्रा प्राथमिकताएँ',
    accountSecurity: 'खाता और सुरक्षा',
    accountLogin: 'खाता और लॉगिन',
    privacySecurity: 'गोपनीयता और सुरक्षा',
    connectedDevices: 'कनेक्टेड डिवाइस',
    cloudDataManagement: 'क्लाउड और डेटा प्रबंधन',
    driveVault: 'ड्राइव वॉल्ट और क्लाउड स्टोरेज',
    backupsRestore: 'बैकअप और रीस्टोर',
    exportData: 'मेरा डेटा निर्यात (PDF, CSV, ZIP)',
    syncSettings: 'सिंक सेटिंग्स',
    offlineAccess: 'ऑफ़लाइन एक्सेस',
    appPreferences: 'ऐप प्राथमिकताएँ',
    settings: 'सेटिंग्स',
    notificationPrefs: 'सूचना प्राथमिकताएँ',
    languageRegion: 'भाषा और क्षेत्र',
    storageSyncStatus: 'स्टोरेज और सिंक स्थिति',
    helpSupport: 'सहायता और समर्थन',
    aboutNikdhara: 'NIKDHARA के बारे में',
    signOut: 'साइन आउट',
    backToProfile: 'प्रोफ़ाइल होम पर वापस जाएं',
    saveChanges: 'बदलाव सहेजें',
    cancel: 'रद्द करें',
    reset: 'रीसेट',
    verifiedAccount: 'सत्यापित खाता',
    syncNow: 'अभी सिंक करें',
    live: 'लाइव',
  },
  ta: {
    ...EN_DICT,
    myTrips: 'என் பயணங்கள்',
    signIn: 'உள்நுழைக',
    signUp: 'பதிவு செய்க',
    exploreIndia: 'இந்தியாவை ஆராயுங்கள்',
    map3d: 'இந்தியா 3D வரைபடம்',
    memories: 'நினைவுகள்',
    groups: 'பயண குழுக்கள்',
    aiAssistant: 'AI பயண உதவியாளர்',
    community: 'சமூகம்',
    safetySos: 'பாதுகாப்பு & SOS',
    travelLife: 'என் பயண வாழ்க்கை',
    language: 'மொழி',
    home: 'முகப்பு',
    myTripHistory: 'என் பயண வரலாறு',
    pilgrimage: 'ஆன்மீகப் பயணங்கள்',
    planTrip: 'பயணம் திட்டமிடு',
    travelResources: 'பயண வளங்கள்',
    travelTools: 'பயணக் கருவிகள்',
    savedBookmarks: 'சேமித்தவை & புக்மார்க்',
    offlineDownloads: 'பதிவிறக்கங்கள் & ஆஃப்லைன்',
    profileSettings: 'சுயவிவரம் & அமைப்புகள்',
    myTravelProfile: 'என் பயண சுயவிவரம்',
    personalInfo: 'தனிப்பட்ட தகவல்',
    questionnaire: 'பயண வினாத்தாள்',
    travelPreferences: 'பயண விருப்பங்கள்',
    accountSecurity: 'கணக்கு & பாதுகாப்பு',
    accountLogin: 'கணக்கு & உள்நுழைவு',
    privacySecurity: 'தனியுரிமை & பாதுகாப்பு',
    connectedDevices: 'இணைக்கப்பட்ட சாதனங்கள்',
    cloudDataManagement: 'கிளவுட் & தரவு மேலாண்மை',
    driveVault: 'டிரைவ் வால்ட் & கிளவுட்',
    backupsRestore: 'காப்புப்பிரதி & மீட்டமை',
    exportData: 'தரவு ஏற்றுமதி (PDF, CSV, ZIP)',
    syncSettings: 'ஒத்திசைவு அமைப்புகள்',
    offlineAccess: 'ஆஃப்லைன் அணுகல்',
    appPreferences: 'ஆப் விருப்பங்கள்',
    settings: 'அமைப்புகள்',
    notificationPrefs: 'அறிவிப்பு விருப்பங்கள்',
    languageRegion: 'மொழி & பகுதி',
    storageSyncStatus: 'சேமிப்பகம் & ஒத்திசைவு',
    helpSupport: 'உதவி & ஆதரவு',
    aboutNikdhara: 'NIKDHARA பற்றி',
    signOut: 'வெளியேறு',
    backToProfile: 'முகப்புக்குத் திரும்பு',
    saveChanges: 'மாற்றங்களைச் சேமி',
    cancel: 'ரத்து செய்',
    reset: 'மீட்டமை',
    verifiedAccount: 'சரிபார்க்கப்பட்ட கணக்கு',
    syncNow: 'இப்போது ஒத்திசை',
    live: 'நேரலை',
  },
  kn: {
    ...EN_DICT,
    myTrips: 'ನನ್ನ ಪ್ರವಾಸಗಳು',
    signIn: 'ಸೈನ್ ಇನ್',
    signUp: 'ಸೈನ್ ಅಪ್',
    exploreIndia: 'ಭಾರತ ಅನ್ವೇಷಿಸಿ',
    map3d: 'ಭಾರತ 3D ನಕ್ಷೆ',
    memories: 'ನೆನಪುಗಳು',
    groups: 'ಪ್ರವಾಸ ಗುಂಪುಗಳು',
    aiAssistant: 'AI ಪ್ರವಾಸ ಸಹಾಯಕ',
    community: 'ಸಮುದಾಯ',
    safetySos: 'ಸುರಕ್ಷತೆ & SOS',
    travelLife: 'ನನ್ನ ಪ್ರವಾಸ ಜೀವನ',
    language: 'ಭಾಷೆ',
    home: 'ಮುಖಪುಟ',
    myTripHistory: 'ಪ್ರವಾಸ ಇತಿಹಾಸ',
    planTrip: 'ಪ್ರವಾಸ ಯೋಜಿಸಿ',
    profileSettings: 'ಪ್ರೊಫೈಲ್ & ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    personalInfo: 'ವೈಯಕ್ತಿಕ ಮಾಹಿತಿ',
    settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    languageRegion: 'ಭಾಷೆ & ಪ್ರದೇಶ',
    helpSupport: 'ಸಹಾಯ & ಬೆಂಬಲ',
    aboutNikdhara: 'NIKDHARA ಬಗ್ಗೆ',
    signOut: 'ಸೈನ್ ಔಟ್',
    saveChanges: 'ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ',
    cancel: 'ರದ್ದುಮಾಡಿ',
    reset: 'ಮರುಹೊಂದಿಸಿ',
  },
  ml: {
    ...EN_DICT,
    myTrips: 'എന്റെ യാത്രകൾ',
    signIn: 'സൈൻ ഇൻ',
    signUp: 'സൈൻ അപ്പ്',
    exploreIndia: 'ഇന്ത്യ പര്യവേക്ഷണം',
    map3d: 'ഇന്ത്യ 3D മാപ്പ്',
    memories: 'ഓർമ്മകൾ',
    groups: 'യാത്രാ ഗ്രൂപ്പുകൾ',
    aiAssistant: 'AI യാത്രാ സഹായി',
    community: 'കമ്മ്യൂണിറ്റി',
    safetySos: 'സുരക്ഷ & SOS',
    travelLife: 'എന്റെ യാത്രാ ജീവിതം',
    language: 'ഭാഷ',
    home: 'ഹോം',
    myTripHistory: 'യാത്രാ ചരിത്രം',
    planTrip: 'യാത്ര പ്ലാൻ ചെയ്യുക',
    profileSettings: 'പ്രൊഫൈലും ക്രമീകരണങ്ങളും',
    personalInfo: 'വ്യക്തിഗത വിവരങ്ങൾ',
    settings: 'ക്രമീകരണങ്ങൾ',
    languageRegion: 'ഭാഷയും പ്രദേശവും',
    helpSupport: 'സഹായവും പിന്തുണയും',
    aboutNikdhara: 'NIKDHARA-യെ കുറിച്ച്',
    signOut: 'സൈൻ ഔട്ട്',
    saveChanges: 'മാറ്റങ്ങൾ സേവ് ചെയ്യുക',
    cancel: 'റദ്ദാക്കുക',
    reset: 'പുനഃസജ്ജമാക്കുക',
  },
  bn: {
    ...EN_DICT,
    myTrips: 'আমার ভ্রমণ',
    signIn: 'সাইন ইন',
    signUp: 'সাইন আপ',
    exploreIndia: 'ভারত অন্বেষণ',
    map3d: 'ভারত 3D মানচিত্র',
    memories: 'স্মৃতি',
    groups: 'ভ্রমণ গ্রুপ',
    aiAssistant: 'AI ভ্রমণ সহায়ক',
    community: 'কমিউনিটি',
    safetySos: 'নিরাপত্তা ও SOS',
    travelLife: 'আমার ভ্রমণ জীবন',
    language: 'ভাষা',
    home: 'হোম',
    myTripHistory: 'আমার ভ্রমণ ইতিহাস',
    planTrip: 'ভ্রমণ পরিকল্পনা করুন',
    profileSettings: 'প্রোফাইল ও সেটিংস',
    personalInfo: 'ব্যক্তিগত তথ্য',
    settings: 'সেটিংস',
    languageRegion: 'ভাষা ও অঞ্চল',
    helpSupport: 'সাহায্য ও সহায়তা',
    aboutNikdhara: 'NIKDHARA সম্পর্কে',
    signOut: 'সাইন আউট',
    saveChanges: 'পরিবর্তন সংরক্ষণ করুন',
    cancel: 'বাতিল করুন',
    reset: 'রিসেট',
  },
  mr: {
    ...EN_DICT,
    myTrips: 'माझ्या सहली',
    signIn: 'साइन इन',
    signUp: 'साइन अप',
    exploreIndia: 'भारत एक्सप्लोर करा',
    map3d: 'भारत 3D नकाशा',
    memories: 'आठवणी',
    groups: 'प्रवास गट',
    aiAssistant: 'AI प्रवास सहाय्यक',
    community: 'समुदाय',
    safetySos: 'सुरक्षा आणि SOS',
    travelLife: 'माझे प्रवास जीवन',
    language: 'भाषा',
    home: 'होम',
    myTripHistory: 'माझा प्रवास इतिहास',
    planTrip: 'सहलीचे नियोजन करा',
    profileSettings: 'प्रोफाइल आणि सेटिंग्ज',
    personalInfo: 'वैयक्तिक माहिती',
    settings: 'सेटिंग्ज',
    languageRegion: 'भाषा आणि प्रदेश',
    helpSupport: 'मदत आणि सहाय्य',
    aboutNikdhara: 'NIKDHARA बद्दल',
    signOut: 'साइन आउट',
    saveChanges: 'बदल जतन करा',
    cancel: 'रद्द करा',
    reset: 'रीसेट',
  },
  gu: {
    ...EN_DICT,
    myTrips: 'મારી મુસાફરી',
    signIn: 'સાઇન ઇન',
    signUp: 'સાઇન અપ',
    exploreIndia: 'ભારત અન્વેષણ',
    map3d: 'ભારત 3D નકશો',
    memories: 'યાદો',
    groups: 'મુસાફરી જૂથો',
    aiAssistant: 'AI મુસાફરી સહાયક',
    community: 'સમુદાય',
    safetySos: 'સુરક્ષા અને SOS',
    travelLife: 'મારું મુસાફરી જીવન',
    language: 'ભાષા',
    home: 'હોમ',
    myTripHistory: 'મારો મુસાફરી ઇતિહાસ',
    planTrip: 'મુસાફરીનું આયોજન કરો',
    profileSettings: 'પ્રોફાઇલ અને સેટિંગ્સ',
    personalInfo: 'વ્યક્તિગત માહિતી',
    settings: 'સેટિંગ્સ',
    languageRegion: 'ભાષા અને પ્રદેશ',
    helpSupport: 'મદદ અને સપોર્ટ',
    aboutNikdhara: 'NIKDHARA વિશે',
    signOut: 'સાઇન આઉટ',
    saveChanges: 'ફેરફારો સાચવો',
    cancel: 'રદ કરો',
    reset: 'રીસેટ',
  },
};

export function getSavedLanguage(userId?: string): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const uid = userId || getActiveUserId();
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_lang', uid)) as SupportedLanguage | null;
    if (raw && TRANSLATIONS[raw]) return raw;
  } catch {}
  return 'en';
}

export function setSavedLanguage(lang: SupportedLanguage, userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const uid = userId || getActiveUserId();
    localStorage.setItem(scopeStorageKey('nikdhara_lang', uid), lang);
    document.documentElement.lang = lang;
    window.dispatchEvent(new Event('yatra_language_updated'));
    const supabase = getSupabaseClient();
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        if (data?.session?.user) {
          supabase.auth.updateUser({ data: { language: lang } }).catch(() => {});
        }
      }).catch(() => {});
    }
  } catch {}
}

export function t(key: TranslationKey, lang?: SupportedLanguage): string {
  const active = lang || getSavedLanguage();
  return TRANSLATIONS[active]?.[key] || TRANSLATIONS.en[key] || key;
}
