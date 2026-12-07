import { db } from './db';
import { getSupabaseClient } from './supabase';
import { scopeStorageKey } from './user-isolation';

export type AppCurrency = 'INR' | 'USD' | 'EUR' | 'GBP';
export type DistanceUnit = 'km' | 'mi';
export type TemperatureUnit = 'C' | 'F';
export type DateFormatOption = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
export type TimeFormatOption = '12h' | '24h';
export type ThemeOption = 'warm-cream' | 'forest-contrast';

export interface AppSettings {
  currency: AppCurrency;
  distanceUnit: DistanceUnit;
  temperatureUnit: TemperatureUnit;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  theme: ThemeOption;
  offlineFirst: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  currency: 'INR',
  distanceUnit: 'km',
  temperatureUnit: 'C',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
  theme: 'warm-cream',
  offlineFirst: true,
};

export function getAppSettings(userId?: string): AppSettings {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_APP_SETTINGS };
  try {
    const key = scopeStorageKey('nikdhara_app_settings', userId);
    const raw = localStorage.getItem(key);
    const offlineRaw = localStorage.getItem('yatra_offline_access');
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {};
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      offlineFirst:
        offlineRaw !== null
          ? offlineRaw === 'true'
          : typeof parsed.offlineFirst === 'boolean'
            ? parsed.offlineFirst
            : DEFAULT_APP_SETTINGS.offlineFirst,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveAppSettings(next: AppSettings, userId?: string): Promise<void> {
  const key = scopeStorageKey('nikdhara_app_settings', userId);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      localStorage.setItem('yatra_offline_access', String(next.offlineFirst));
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.nikdharaTheme = next.theme;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('yatra_app_settings_updated'));
      }
    } catch {}
  }
  try {
    await db.meta.put({ key, value: next, updatedAt: new Date().toISOString() });
  } catch {}
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        supabase.auth.updateUser({ data: { app_settings: next } }).catch(() => {});
      }
    }
  } catch {}
}
