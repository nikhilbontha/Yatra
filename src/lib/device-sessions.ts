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

export interface CloudDeviceMetadataEntry {
  deviceId: string;
  userId: string;
  deviceName: string;
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
  appVersion: string;
  isTrusted: boolean;
  firstRegisteredAt: string;
  firstLoginAt?: string;
  lastLoginAt: string;
  lastLogoutAt?: string;
  lastActiveAt: string;
  currentStatus?: 'active' | 'inactive' | 'revoked';
  revokedAt?: string;
}

export async function syncDeviceToSupabaseMetadata(
  info: ClientDeviceInfo,
  options?: {
    isLoginEvent?: boolean;
    isLogoutEvent?: boolean;
    force?: boolean;
    patch?: {
      deviceId: string;
      deviceName?: string;
      isTrusted?: boolean;
      revokedAt?: string;
      revokeOthersExcept?: string;
    };
  }
): Promise<CloudDeviceMetadataEntry[] | null> {
  if (typeof window === 'undefined') return null;
  try {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data: userData, error } = await sb.auth.getUser();
    const user = userData?.user;
    if (error || !user) return null;

    const existingList: CloudDeviceMetadataEntry[] = Array.isArray(
      user.user_metadata?.nikdhara_devices
    )
      ? (user.user_metadata.nikdhara_devices as CloudDeviceMetadataEntry[])
      : [];

    const now = new Date().toISOString();
    let changed = false;
    let nextList = existingList.map((d) => ({ ...d }));

    if (options?.patch) {
      const p = options.patch;
      if (p.revokeOthersExcept) {
        nextList = nextList.map((d) =>
          d.deviceId !== p.revokeOthersExcept && !d.revokedAt
            ? { ...d, revokedAt: now, currentStatus: 'revoked' as const }
            : d
        );
        changed = true;
      } else {
        nextList = nextList.map((d) => {
          if (d.deviceId !== p.deviceId) return d;
          changed = true;
          return {
            ...d,
            ...(typeof p.deviceName === 'string' ? { deviceName: p.deviceName } : {}),
            ...(typeof p.isTrusted === 'boolean' ? { isTrusted: p.isTrusted } : {}),
            ...(p.revokedAt ? { revokedAt: p.revokedAt, currentStatus: 'revoked' as const } : {}),
            lastActiveAt: now,
          };
        });
      }
    } else {
      const idx = nextList.findIndex((d) => d.deviceId === info.deviceId);
      if (idx >= 0) {
        const cur = nextList[idx];
        const ageMs = Date.now() - new Date(cur.lastActiveAt || 0).getTime();
        if (options?.isLogoutEvent) {
          nextList[idx] = {
            ...cur,
            lastLogoutAt: now,
            lastActiveAt: now,
            currentStatus: 'inactive',
          };
          changed = true;
        } else if (options?.force || options?.isLoginEvent || ageMs > 5 * 60 * 1000) {
          nextList[idx] = {
            ...cur,
            deviceCategory: info.deviceCategory,
            browser: info.browser,
            os: info.os,
            appVersion: info.appVersion,
            lastActiveAt: now,
            firstLoginAt: cur.firstLoginAt || cur.lastLoginAt || now,
            lastLoginAt: options?.isLoginEvent ? now : cur.lastLoginAt || now,
            currentStatus: 'active',
            revokedAt: options?.isLoginEvent ? undefined : cur.revokedAt,
          };
          changed = true;
        }
      } else if (!options?.isLogoutEvent) {
        nextList.unshift({
          deviceId: info.deviceId,
          userId: user.id,
          deviceName: info.deviceName,
          deviceCategory: info.deviceCategory,
          browser: info.browser,
          os: info.os,
          appVersion: info.appVersion,
          isTrusted: false,
          firstRegisteredAt: now,
          firstLoginAt: now,
          lastLoginAt: now,
          lastActiveAt: now,
          currentStatus: 'active',
        });
        changed = true;
      }
    }

    if (nextList.length > 20) {
      nextList = nextList.slice(0, 20);
    }

    if (changed) {
      await sb.auth.updateUser({ data: { nikdhara_devices: nextList } });
    }
    return nextList;
  } catch {
    return null;
  }
}

let lastHeartbeatKey = '';
let lastHeartbeatAt = 0;

export async function registerDeviceHeartbeat(
  userId: string,
  isLoginEvent = false,
  sessionReference?: string
): Promise<void> {
  if (typeof window === 'undefined' || !userId) return;
  const now = Date.now();
  if (!isLoginEvent && lastHeartbeatKey === userId && now - lastHeartbeatAt < 180_000) {
    return;
  }
  lastHeartbeatKey = userId;
  lastHeartbeatAt = now;
  const info = detectClientDeviceInfo();
  await Promise.allSettled([
    (async () => {
      const headers = await buildSessionAuthHeaders();
      await fetch(getSessionsApiUrl(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId,
          action: isLoginEvent ? 'login' : 'heartbeat',
          isLoginEvent,
          sessionReference,
          ...info,
        }),
      });
    })(),
    syncDeviceToSupabaseMetadata(info, { isLoginEvent }),
  ]);
}

export async function recordDeviceLogin(
  userId: string,
  sessionReference?: string
): Promise<void> {
  return registerDeviceHeartbeat(userId, true, sessionReference);
}

export async function recordDeviceLogout(
  userId: string,
  sessionReference?: string
): Promise<void> {
  if (typeof window === 'undefined' || !userId) return;
  lastHeartbeatKey = '';
  lastHeartbeatAt = 0;
  const info = detectClientDeviceInfo();
  await Promise.allSettled([
    (async () => {
      const headers = await buildSessionAuthHeaders();
      await fetch(getSessionsApiUrl(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId,
          action: 'logout',
          sessionReference,
          ...info,
        }),
      });
    })(),
    syncDeviceToSupabaseMetadata(info, { isLogoutEvent: true }),
  ]);
}

export async function recordDeviceSessionExpired(
  userId: string,
  sessionReference?: string
): Promise<void> {
  if (typeof window === 'undefined' || !userId) return;
  const info = detectClientDeviceInfo();
  try {
    const headers = await buildSessionAuthHeaders();
    await fetch(getSessionsApiUrl(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        userId,
        action: 'session_expired',
        sessionReference,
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
  const key = 'nikdhara_device_id';
  if (typeof window !== 'undefined') {
    try {
      const nativeBridge = (window as any).NikdharaNativeDownloader;
      if (nativeBridge && typeof nativeBridge.getInstallationId === 'function') {
        const nativeId = String(nativeBridge.getInstallationId() || '').trim();
        if (nativeId) {
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, nativeId);
          } catch {}
          return nativeId;
        }
      }
    } catch {}
  }
  if (typeof localStorage === 'undefined') return 'server-ssr';
  let id = localStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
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
