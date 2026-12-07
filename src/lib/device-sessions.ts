'use client';

import { isCapacitorNative } from './capacitor-native';
import { getLocalSyncBaseUrl } from './local-sync';
import { getSupabaseClient } from './supabase';
import type { DeviceCategory } from '@/app/api/sessions/route';

export function getSessionsApiUrl(query = ''): string {
  if (isCapacitorNative()) {
    const prodBase = (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const base = prodBase || getLocalSyncBaseUrl();
    return base ? `${base}/api/sessions${query}` : `/api/sessions${query}`;
  }
  return `/api/sessions${query}`;
}

export async function buildSessionAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (typeof window === 'undefined') return headers;
  try {
    const sb = getSupabaseClient();
    if (sb) {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {}
  return headers;
}

let lastHeartbeatKey = '';
let lastHeartbeatAt = 0;

export async function registerDeviceHeartbeat(
  userId: string,
  isLoginEvent = false
): Promise<void> {
  if (typeof window === 'undefined' || !userId) return;
  const now = Date.now();
  if (!isLoginEvent && lastHeartbeatKey === userId && now - lastHeartbeatAt < 180_000) {
    return;
  }
  lastHeartbeatKey = userId;
  lastHeartbeatAt = now;
  try {
    const headers = await buildSessionAuthHeaders();
    const info = detectClientDeviceInfo();
    await fetch(getSessionsApiUrl(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        userId,
        isLoginEvent,
        ...info,
      }),
    });
  } catch {}
}

export interface ClientDeviceInfo {
  deviceId: string;
  deviceName: string;
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
  appVersion: string;
}

export function getOrCreateInstallationDeviceId(): string {
  if (typeof localStorage === 'undefined') return 'server-ssr';
  const key = 'nikdhara_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function detectClientDeviceInfo(): ClientDeviceInfo {
  const deviceId = getOrCreateInstallationDeviceId();
  if (typeof navigator === 'undefined') {
    return {
      deviceId,
      deviceName: 'NIKDHARA Server',
      deviceCategory: 'Web Browser',
      browser: 'Server',
      os: 'Unknown',
      appVersion: '2.0',
    };
  }

  const ua = navigator.userAgent || '';
  const native = isCapacitorNative();

  const browser = native
    ? 'NIKDHARA Android App'
    : ua.includes('Edg/')
      ? 'Edge'
      : ua.includes('Chrome/')
        ? 'Chrome'
        : ua.includes('Firefox/')
          ? 'Firefox'
          : ua.includes('Safari/')
            ? 'Safari'
            : 'Web Browser';

  const isTablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua);
  let os = 'Unknown OS';
  let deviceCategory: DeviceCategory = 'Web Browser';

  if (native || ua.includes('Android')) {
    os = 'Android';
    deviceCategory = isTablet ? 'Android Tablet' : 'Android Phone';
  } else if (ua.includes('iPad')) {
    os = 'iPadOS';
    deviceCategory = 'iPad';
  } else if (ua.includes('iPhone')) {
    os = 'iOS';
    deviceCategory = 'iPhone';
  } else if (ua.includes('Windows')) {
    os = 'Windows';
    deviceCategory = 'Windows Laptop';
  } else if (ua.includes('Mac OS')) {
    os = 'macOS';
    deviceCategory = 'Mac';
  } else if (ua.includes('Linux')) {
    os = 'Linux';
    deviceCategory = 'Linux Computer';
  }

  const appVersion = native ? 'Android APK v2.0' : 'Web v2.0';
  const deviceName = native ? `NIKDHARA Android (${os})` : `${deviceCategory} (${browser})`;

  return { deviceId, deviceName, deviceCategory, browser, os, appVersion };
}

export function formatRelativeActive(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Active now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}
