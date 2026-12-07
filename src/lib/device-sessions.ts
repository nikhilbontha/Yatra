'use client';

import { isCapacitorNative } from './capacitor-native';
import type { DeviceCategory } from '@/app/api/sessions/route';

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
