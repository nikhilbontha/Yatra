'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { safeParseJson } from '@/lib/safe-json';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Edit2,
  HelpCircle,
  History,
  Laptop,
  LogOut,
  MessageSquare,
  MonitorSmartphone,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import {
  buildSessionAuthHeaders,
  detectClientDeviceInfo,
  formatRelativeActive,
  getOrCreateInstallationDeviceId,
  getSessionsApiUrl,
  syncDeviceToSupabaseMetadata,
} from '@/lib/device-sessions';
import {
  AppCurrency,
  AppSettings,
  DateFormatOption,
  DistanceUnit,
  getAppSettings,
  saveAppSettings,
  TemperatureUnit,
  ThemeOption,
  TimeFormatOption,
} from '@/lib/app-settings';
import {
  LANGUAGE_OPTIONS,
  SupportedLanguage,
  getSavedLanguage,
  setSavedLanguage,
} from '@/lib/i18n';
import { getSupabaseClient } from '@/lib/supabase';
import { isCapacitorNative } from '@/lib/capacitor-native';

/* ============================================================================
   A. CONNECTED DEVICES (BACKEND SESSION REGISTRY & SECURITY DASHBOARD)
   ============================================================================ */
interface DeviceSessionRow {
  deviceId: string;
  userId: string;
  deviceName: string;
  deviceCategory: string;
  browser: string;
  os: string;
  appVersion?: string;
  isTrusted: boolean;
  firstRegisteredAt: string;
  lastLoginAt: string;
  lastActiveAt: string;
  sessionStatus: 'active' | 'inactive';
  isCurrent?: boolean;
}

interface SecurityEventRow {
  id: string;
  deviceId: string;
  deviceName: string;
  eventType: string;
  eventTimestamp: string;
  status: 'success' | 'revoked' | 'alert';
}

interface DeviceSummary {
  totalDevices: number;
  activeSessions: number;
  trustedDevices: number;
  recentlyActive: number;
}

function renderDeviceIcon(category: string, os: string) {
  if (category.includes('Tablet') || category === 'iPad') {
    return <Tablet className="w-4 h-4 text-[#0F5B44] shrink-0" />;
  }
  if (category.includes('Phone') || category === 'iPhone' || os === 'Android' || os === 'iOS') {
    return <Smartphone className="w-4 h-4 text-[#0F5B44] shrink-0" />;
  }
  return <Laptop className="w-4 h-4 text-[#0F5B44] shrink-0" />;
}

function formatEventLabel(type: string): string {
  switch (type) {
    case 'device_registered':
      return 'New Device Registered';
    case 'login':
      return 'Signed In';
    case 'device_renamed':
      return 'Device Renamed';
    case 'trusted_updated':
      return 'Trusted Status Updated';
    case 'session_revoked':
      return 'Device Signed Out';
    case 'revoked_others':
      return 'Signed Out All Other Devices';
    case 'logout':
      return 'Signed Out';
    default:
      return type;
  }
}

function getLocalSessionStoreKeys(userId: string) {
  return {
    sessions: `nikdhara_local_device_sessions_${userId}`,
    events: `nikdhara_local_device_events_${userId}`,
  };
}

function readLocalSessionsState(userId: string): {
  sessions: DeviceSessionRow[];
  events: SecurityEventRow[];
} {
  try {
    const keys = getLocalSessionStoreKeys(userId);
    const rawS = localStorage.getItem(keys.sessions);
    const rawE = localStorage.getItem(keys.events);
    return {
      sessions: rawS ? (JSON.parse(rawS) as DeviceSessionRow[]) : [],
      events: rawE ? (JSON.parse(rawE) as SecurityEventRow[]) : [],
    };
  } catch {
    return { sessions: [], events: [] };
  }
}

function writeLocalSessionsState(
  userId: string,
  sessions: DeviceSessionRow[],
  events: SecurityEventRow[]
) {
  try {
    const keys = getLocalSessionStoreKeys(userId);
    localStorage.setItem(keys.sessions, JSON.stringify(sessions));
    localStorage.setItem(keys.events, JSON.stringify(events.slice(0, 25)));
  } catch {}
}

function buildLocalSummary(sessions: DeviceSessionRow[]): DeviceSummary {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return {
    totalDevices: sessions.length,
    activeSessions: sessions.filter((s) => s.sessionStatus === 'active').length,
    trustedDevices: sessions.filter((s) => s.isTrusted).length,
    recentlyActive: sessions.filter((s) => new Date(s.lastActiveAt).getTime() >= cutoff).length,
  };
}

export const ConnectedDevicesSubScreen: React.FC<{
  userId?: string;
  cloudUser?: any;
  onManageAccount: () => void;
  onRevokedCurrentSession?: () => void;
  showToast: (msg: string) => void;
}> = ({ userId, cloudUser, onManageAccount, onRevokedCurrentSession, showToast }) => {
  const effectiveUserId = cloudUser?.id || userId || 'local-user';
  const [sessions, setSessions] = useState<DeviceSessionRow[]>([]);
  const [events, setEvents] = useState<SecurityEventRow[]>([]);
  const [summary, setSummary] = useState<DeviceSummary>({
    totalDevices: 0,
    activeSessions: 0,
    trustedDevices: 0,
    recentlyActive: 0,
  });
  const [note, setNote] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newDeviceBanner, setNewDeviceBanner] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [pendingRevokeDevice, setPendingRevokeDevice] = useState<DeviceSessionRow | null>(null);
  const [showRevokeOthersConfirm, setShowRevokeOthersConfirm] = useState<boolean>(false);
  const [revoking, setRevoking] = useState<boolean>(false);
  const [showHistory, setShowHistory] = useState<boolean>(true);

  const [usingLocalFallback, setUsingLocalFallback] = useState<boolean>(false);

  const currentDeviceId =
    typeof window !== 'undefined' ? getOrCreateInstallationDeviceId() : 'server-ssr';

  const loadLocalFallbackSessions = useCallback(() => {
    const info = detectClientDeviceInfo();
    const now = new Date().toISOString();
    const state = readLocalSessionsState(effectiveUserId);
    let found = false;
    let isNew = false;
    const nextSessions: DeviceSessionRow[] = state.sessions.map((s) => {
      if (s.deviceId === currentDeviceId) {
        found = true;
        return {
          ...s,
          browser: info.browser,
          os: info.os,
          deviceCategory: info.deviceCategory,
          appVersion: info.appVersion,
          lastActiveAt: now,
          sessionStatus: 'active' as const,
          isCurrent: true,
        };
      }
      return { ...s, isCurrent: false };
    });
    let nextEvents = [...state.events];
    if (!found) {
      isNew = true;
      const newRow: DeviceSessionRow = {
        deviceId: currentDeviceId,
        userId: effectiveUserId,
        deviceName: info.deviceName,
        deviceCategory: info.deviceCategory,
        browser: info.browser,
        os: info.os,
        appVersion: info.appVersion,
        isTrusted: true,
        firstRegisteredAt: now,
        lastLoginAt: now,
        lastActiveAt: now,
        sessionStatus: 'active',
        isCurrent: true,
      };
      nextSessions.unshift(newRow);
      nextEvents.unshift({
        id: `evt-${Date.now()}`,
        deviceId: currentDeviceId,
        deviceName: info.deviceName,
        eventType: 'device_registered',
        eventTimestamp: now,
        status: 'success',
      });
    }
    writeLocalSessionsState(effectiveUserId, nextSessions, nextEvents);
    setUsingLocalFallback(true);
    setSessions(nextSessions);
    setEvents(nextEvents);
    setSummary(buildLocalSummary(nextSessions));
    setNote(
      isCapacitorNative()
        ? 'Showing on-device session registry. Connect to your NIKDHARA sync server to view remote browsers.'
        : 'Offline device registry active (session server unreachable).'
    );
    if (isNew) setNewDeviceBanner(true);
  }, [effectiveUserId, currentDeviceId]);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const info = detectClientDeviceInfo();
    const metaPromise = cloudUser
      ? syncDeviceToSupabaseMetadata(info, { force: true }).catch(() => null)
      : Promise.resolve(null);

    try {
      const authHeaders = await buildSessionAuthHeaders();
      const postRes = await fetch(getSessionsApiUrl(), {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          userId: effectiveUserId,
          ...info,
        }),
      });
      if (postRes.status === 401) {
        if (onRevokedCurrentSession) onRevokedCurrentSession();
        return;
      }
      if (postRes.ok) {
        const postData = await safeParseJson<any>(postRes);
        if (postData?.isNewDevice) {
          setNewDeviceBanner(true);
        }
      }

      const [res, metaDevices] = await Promise.all([
        fetch(
          getSessionsApiUrl(
            `?userId=${encodeURIComponent(effectiveUserId)}&currentDeviceId=${encodeURIComponent(currentDeviceId)}`
          ),
          { headers: authHeaders }
        ),
        metaPromise,
      ]);
      if (!res.ok) throw new Error('Could not load connected devices');
      const data = await safeParseJson<any>(res);
      if (!data) throw new Error('Session server unavailable offline');

      const serverList: DeviceSessionRow[] = Array.isArray(data.sessions) ? data.sessions : [];
      const mergedMap = new Map<string, DeviceSessionRow>();
      for (const s of serverList) {
        mergedMap.set(s.deviceId, s);
      }
      const nowMs = Date.now();
      let metaRevokedCurrent = false;
      if (Array.isArray(metaDevices)) {
        for (const m of metaDevices) {
          if (m.revokedAt) {
            if (m.deviceId === currentDeviceId) metaRevokedCurrent = true;
            mergedMap.delete(m.deviceId);
            continue;
          }
          if (!mergedMap.has(m.deviceId)) {
            const diffMs = nowMs - new Date(m.lastActiveAt).getTime();
            const isCurrent = m.deviceId === currentDeviceId;
            mergedMap.set(m.deviceId, {
              deviceId: m.deviceId,
              userId: m.userId,
              deviceName: m.deviceName,
              deviceCategory: m.deviceCategory,
              browser: m.browser,
              os: m.os,
              appVersion: m.appVersion,
              isTrusted: Boolean(m.isTrusted),
              firstRegisteredAt: m.firstRegisteredAt,
              lastLoginAt: m.lastLoginAt,
              lastActiveAt: m.lastActiveAt,
              sessionStatus: isCurrent || diffMs < 15 * 60 * 1000 ? 'active' : 'inactive',
              isCurrent,
            });
          }
        }
      }

      const mergedList = Array.from(mergedMap.values()).sort((a, b) =>
        b.lastActiveAt.localeCompare(a.lastActiveAt)
      );
      setUsingLocalFallback(false);
      setSessions(mergedList);
      setEvents(Array.isArray(data.events) ? data.events : []);
      setSummary(buildLocalSummary(mergedList));
      setNote(
        cloudUser
          ? data.remoteEnumerationNote || ''
          : 'Local profile mode — sign in with your NIKDHARA Cloud Account (Email & Password) on your devices to view all connected devices together here.'
      );
      if ((data.currentRevoked || metaRevokedCurrent) && onRevokedCurrentSession) {
        onRevokedCurrentSession();
      }
    } catch {
      const metaDevices = await metaPromise;
      if (Array.isArray(metaDevices) && metaDevices.length > 0) {
        const nowMs = Date.now();
        const activeMeta: DeviceSessionRow[] = metaDevices
          .filter((m) => !m.revokedAt)
          .map((m) => {
            const diffMs = nowMs - new Date(m.lastActiveAt).getTime();
            const isCurrent = m.deviceId === currentDeviceId;
            return {
              deviceId: m.deviceId,
              userId: m.userId,
              deviceName: m.deviceName,
              deviceCategory: m.deviceCategory,
              browser: m.browser,
              os: m.os,
              appVersion: m.appVersion,
              isTrusted: Boolean(m.isTrusted),
              firstRegisteredAt: m.firstRegisteredAt,
              lastLoginAt: m.lastLoginAt,
              lastActiveAt: m.lastActiveAt,
              sessionStatus: isCurrent || diffMs < 15 * 60 * 1000 ? 'active' : 'inactive',
              isCurrent,
            };
          });
        setUsingLocalFallback(false);
        setSessions(activeMeta);
        setSummary(buildLocalSummary(activeMeta));
        setNote('Synced via NIKDHARA Cloud Account.');
      } else {
        loadLocalFallbackSessions();
      }
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId, currentDeviceId, cloudUser, onRevokedCurrentSession, loadLocalFallbackSessions]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleRenameSubmit = async (deviceId: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed.length > 48) {
      showToast('Device name must be 1–48 characters');
      return;
    }
    if (usingLocalFallback) {
      const state = readLocalSessionsState(effectiveUserId);
      const nextSessions = state.sessions.map((s) =>
        s.deviceId === deviceId ? { ...s, deviceName: trimmed } : s
      );
      const nextEvents: SecurityEventRow[] = [
        {
          id: `evt-${Date.now()}`,
          deviceId,
          deviceName: trimmed,
          eventType: 'device_renamed',
          eventTimestamp: new Date().toISOString(),
          status: 'success',
        },
        ...state.events,
      ];
      writeLocalSessionsState(effectiveUserId, nextSessions, nextEvents);
      setEditingId(null);
      showToast('Device renamed');
      loadLocalFallbackSessions();
      return;
    }
    try {
      if (cloudUser) {
        await syncDeviceToSupabaseMetadata(detectClientDeviceInfo(), {
          patch: { deviceId, deviceName: trimmed },
        });
      }
      const authHeaders = await buildSessionAuthHeaders();
      const res = await fetch(getSessionsApiUrl(), {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ userId: effectiveUserId, deviceId, deviceName: trimmed }),
      });
      const json = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !json?.ok) throw new Error(json?.error || 'Rename failed');
      setEditingId(null);
      showToast('Device renamed');
      await loadSessions();
    } catch (err: any) {
      showToast(err?.message || 'Could not rename device');
    }
  };

  const handleToggleTrusted = async (device: DeviceSessionRow) => {
    if (usingLocalFallback) {
      const state = readLocalSessionsState(effectiveUserId);
      const nextSessions = state.sessions.map((s) =>
        s.deviceId === device.deviceId ? { ...s, isTrusted: !device.isTrusted } : s
      );
      const nextEvents: SecurityEventRow[] = [
        {
          id: `evt-${Date.now()}`,
          deviceId: device.deviceId,
          deviceName: device.deviceName,
          eventType: 'trusted_updated',
          eventTimestamp: new Date().toISOString(),
          status: 'success',
        },
        ...state.events,
      ];
      writeLocalSessionsState(effectiveUserId, nextSessions, nextEvents);
      showToast(!device.isTrusted ? 'Marked as trusted device' : 'Removed trusted status');
      loadLocalFallbackSessions();
      return;
    }
    try {
      if (cloudUser) {
        await syncDeviceToSupabaseMetadata(detectClientDeviceInfo(), {
          patch: { deviceId: device.deviceId, isTrusted: !device.isTrusted },
        });
      }
      const authHeaders = await buildSessionAuthHeaders();
      const res = await fetch(getSessionsApiUrl(), {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          userId: effectiveUserId,
          deviceId: device.deviceId,
          isTrusted: !device.isTrusted,
        }),
      });
      const json = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !json?.ok) throw new Error(json?.error || 'Update failed');
      showToast(!device.isTrusted ? 'Marked as trusted device' : 'Removed trusted status');
      await loadSessions();
    } catch (err: any) {
      showToast(err?.message || 'Could not update trusted status');
    }
  };

  const handleConfirmRevokeDevice = async () => {
    if (!pendingRevokeDevice) return;
    setRevoking(true);
    if (usingLocalFallback) {
      const state = readLocalSessionsState(effectiveUserId);
      const nextSessions = state.sessions.filter(
        (s) => s.deviceId !== pendingRevokeDevice.deviceId
      );
      const nextEvents: SecurityEventRow[] = [
        {
          id: `evt-${Date.now()}`,
          deviceId: pendingRevokeDevice.deviceId,
          deviceName: pendingRevokeDevice.deviceName,
          eventType: 'session_revoked',
          eventTimestamp: new Date().toISOString(),
          status: 'revoked',
        },
        ...state.events,
      ];
      writeLocalSessionsState(effectiveUserId, nextSessions, nextEvents);
      showToast(`Signed out "${pendingRevokeDevice.deviceName}"`);
      setPendingRevokeDevice(null);
      setRevoking(false);
      loadLocalFallbackSessions();
      return;
    }
    try {
      if (cloudUser) {
        await syncDeviceToSupabaseMetadata(detectClientDeviceInfo(), {
          patch: { deviceId: pendingRevokeDevice.deviceId, revokedAt: new Date().toISOString() },
        });
      }
      const authHeaders = await buildSessionAuthHeaders();
      const res = await fetch(getSessionsApiUrl(), {
        method: 'DELETE',
        headers: authHeaders,
        body: JSON.stringify({
          userId: effectiveUserId,
          deviceId: pendingRevokeDevice.deviceId,
          scope: 'single',
        }),
      });
      const json = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (res.ok && json?.ok) {
        showToast(`Signed out "${pendingRevokeDevice.deviceName}"`);
        setPendingRevokeDevice(null);
        await loadSessions();
      } else {
        showToast(json?.error || 'Could not sign out device');
      }
    } catch {
      showToast('Could not sign out device');
    } finally {
      setRevoking(false);
    }
  };

  const handleConfirmRevokeOthers = async () => {
    setRevoking(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase && cloudUser) {
        await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
      }
      if (usingLocalFallback) {
        const state = readLocalSessionsState(effectiveUserId);
        const nextSessions = state.sessions.filter((s) => s.deviceId === currentDeviceId);
        const nextEvents: SecurityEventRow[] = [
          {
            id: `evt-${Date.now()}`,
            deviceId: currentDeviceId,
            deviceName: 'Other Devices',
            eventType: 'revoked_others',
            eventTimestamp: new Date().toISOString(),
            status: 'revoked',
          },
          ...state.events,
        ];
        writeLocalSessionsState(effectiveUserId, nextSessions, nextEvents);
        showToast('All other devices have been signed out');
        setShowRevokeOthersConfirm(false);
        loadLocalFallbackSessions();
        return;
      }
      if (cloudUser) {
        await syncDeviceToSupabaseMetadata(detectClientDeviceInfo(), {
          patch: { deviceId: currentDeviceId, revokeOthersExcept: currentDeviceId },
        });
      }
      const authHeaders = await buildSessionAuthHeaders();
      const res = await fetch(getSessionsApiUrl(), {
        method: 'DELETE',
        headers: authHeaders,
        body: JSON.stringify({
          userId: effectiveUserId,
          scope: 'others',
          currentDeviceId,
        }),
      });
      const json = await safeParseJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || 'Session server unavailable');
      }
      showToast('All other devices have been signed out');
      setShowRevokeOthersConfirm(false);
      await loadSessions();
    } catch {
      showToast('Could not revoke other sessions');
    } finally {
      setRevoking(false);
    }
  };

  const currentDevice = sessions.find((s) => s.isCurrent) || sessions[0];
  const otherDevices = sessions.filter((s) => !s.isCurrent && s.deviceId !== currentDevice?.deviceId);

  return (
    <div className="space-y-3 text-xs">
      {/* NIKDHARA Security Overview Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B3528] via-[#0F4C3A] to-[#14533C] border border-[#D4AF37]/40 text-white p-4 space-y-3 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase text-amber-200">
              <ShieldCheck className="w-3 h-3" />
              <span>Account Secure</span>
            </div>
            <h3 className="text-base font-black font-serif flex items-center gap-1.5">
              <MonitorSmartphone className="w-4 h-4 text-amber-300 shrink-0" />
              <span>Connected Devices</span>
            </h3>
            <p className="text-[11px] text-emerald-100 leading-snug">
              Monitor every browser and Android installation signed into your NIKDHARA account, manage trust, and revoke sessions instantly.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSessions}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white cursor-pointer shrink-0"
            aria-label="Refresh devices"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Overview KPI Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[10px] font-bold text-emerald-100">Total Devices</p>
            <p className="text-base font-black text-white">{summary.totalDevices}</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[10px] font-bold text-emerald-100">Active Now</p>
            <p className="text-base font-black text-amber-300">{summary.activeSessions}</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[10px] font-bold text-emerald-100">Trusted</p>
            <p className="text-base font-black text-white">{summary.trustedDevices}</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/10 border border-white/15">
            <p className="text-[10px] font-bold text-emerald-100">Active 24h</p>
            <p className="text-base font-black text-white">{summary.recentlyActive}</p>
          </div>
        </div>

        {/* Security & Sync Integration Summary */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-emerald-100 pt-0.5">
          <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 font-semibold">
            ✓ Per-User Session Isolation
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 font-semibold">
            ✓ Zero Passwords/Tokens Stored
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 font-semibold">
            ✓ Instant Sync Revocation
          </span>
        </div>
      </div>

      {newDeviceBanner && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 flex items-start justify-between gap-2 text-[11px] text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-black">New Device Registered</p>
              <p>This device was just registered to your account. Review your active sessions below.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNewDeviceBanner(false)}
            aria-label="Dismiss alert"
            className="text-amber-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-[11px] text-rose-800">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={loadSessions}
            className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && sessions.length === 0 && !errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] text-center text-[11px] font-bold text-[#556960]">
          Loading connected devices &amp; active sessions...
        </div>
      )}

      {/* Current Device Card */}
      {currentDevice && (
        <div className="bg-[#FFFDF9] rounded-2xl border-2 border-[#167946]/50 p-3.5 space-y-2 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#E2F5EA] flex items-center justify-center shrink-0">
                {renderDeviceIcon(currentDevice.deviceCategory, currentDevice.os)}
              </div>
              <div className="min-w-0">
                {editingId === currentDevice.deviceId ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      id="rename-current-device"
                      name="renameCurrentDevice"
                      aria-label="Device name"
                      type="text"
                      maxLength={48}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-[#dfd2ba] bg-white text-xs font-bold w-40"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameSubmit(currentDevice.deviceId)}
                      aria-label="Save device name"
                      className="p-1 rounded-lg bg-[#167946] text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="p-1 rounded-lg bg-gray-200 text-gray-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="font-black text-[#0B3528] truncate">{currentDevice.deviceName}</p>
                    <span className="px-2 py-0.5 rounded-full bg-[#167946] text-white text-[9.5px] font-bold">
                      CURRENT DEVICE
                    </span>
                    {currentDevice.isTrusted && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E2F5EA] text-[#0F5B44] text-[9.5px] font-bold">
                        Trusted
                      </span>
                    )}
                  </div>
                )}
                <p className="text-[10.5px] text-[#556960] mt-0.5">
                  {currentDevice.deviceCategory} • {currentDevice.os} • {currentDevice.browser} ({currentDevice.appVersion || 'Web v2.0'}) •{' '}
                  <span className="text-[#167946] font-bold">Active now</span>
                </p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 mt-1.5 text-[10px] text-[#556960] bg-[#FAF6ED] p-2 rounded-xl border border-[#e2d5bd]/60">
                  <span>Device ID: <strong className="text-[#0B3528] font-mono">{currentDevice.deviceId.slice(0, 12)}…</strong></span>
                  <span>Cloud Sync: <strong className="text-[#167946]">Authorized</strong></span>
                  <span>First registered: <strong className="text-[#0B3528]">{new Date(currentDevice.firstRegisteredAt).toLocaleDateString('en-IN')}</strong></span>
                  <span>Last login: <strong className="text-[#0B3528]">{new Date(currentDevice.lastLoginAt).toLocaleString('en-IN')}</strong></span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#e2d5bd]/60">
            <button
              type="button"
              onClick={() => {
                setEditingId(currentDevice.deviceId);
                setRenameDraft(currentDevice.deviceName);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit2 className="w-3 h-3" /> Rename
            </button>
            <button
              type="button"
              onClick={() => handleToggleTrusted(currentDevice)}
              className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
            >
              {currentDevice.isTrusted ? 'Untrust' : 'Trust Device'}
            </button>
            {onRevokedCurrentSession && (
              <button
                type="button"
                onClick={onRevokedCurrentSession}
                className="ml-auto px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10.5px] font-bold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" /> Sign Out
              </button>
            )}
          </div>
        </div>
      )}

      {/* Other Connected Devices */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="font-black text-[#0B3528]">
            Other Connected Devices ({otherDevices.length})
          </h4>
        </div>

        {otherDevices.length === 0 ? (
          <p className="text-[11px] text-[#556960]">
            No other devices are currently signed in. Sign in on another browser or Android phone to see it here.
          </p>
        ) : (
          <div className="space-y-2">
            {otherDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="p-3 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white border border-[#e2d5bd] flex items-center justify-center shrink-0">
                      {renderDeviceIcon(dev.deviceCategory, dev.os)}
                    </div>
                    <div className="min-w-0">
                      {editingId === dev.deviceId ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            id={`rename-${dev.deviceId}`}
                            name={`rename-${dev.deviceId}`}
                            aria-label="New device name"
                            type="text"
                            maxLength={48}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="px-2 py-1 rounded-lg border border-[#dfd2ba] bg-white text-xs font-bold w-36"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameSubmit(dev.deviceId)}
                            className="p-1 rounded-lg bg-[#167946] text-white cursor-pointer"
                            aria-label="Save rename"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 rounded-lg bg-gray-200 text-gray-700 cursor-pointer"
                            aria-label="Cancel rename"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-black text-[#0B3528] truncate">{dev.deviceName}</p>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              dev.sessionStatus === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-gray-200 text-gray-700'
                            }`}
                          >
                            {dev.sessionStatus}
                          </span>
                          {dev.isTrusted && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#E2F5EA] text-[#0F5B44] text-[9px] font-bold">
                              Trusted
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-[10.5px] text-[#556960]">
                        {dev.os} • {dev.browser} • {formatRelativeActive(dev.lastActiveAt)} (
                        {new Date(dev.lastActiveAt).toLocaleString('en-IN')})
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#e2d5bd]/60">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(dev.deviceId);
                      setRenameDraft(dev.deviceName);
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-[#e2d5bd] text-[10px] font-bold text-[#0B3528] cursor-pointer"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleTrusted(dev)}
                    className="px-2 py-1 rounded-lg bg-white border border-[#e2d5bd] text-[10px] font-bold text-[#0B3528] cursor-pointer"
                  >
                    {dev.isTrusted ? 'Untrust' : 'Trust'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRevokeDevice(dev)}
                    className="ml-auto px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700 cursor-pointer"
                  >
                    Sign Out Device
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={otherDevices.length === 0}
            onClick={() => setShowRevokeOthersConfirm(true)}
            className="flex-1 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold cursor-pointer disabled:opacity-50"
          >
            Sign Out All Other Devices
          </button>
          <button
            type="button"
            onClick={onManageAccount}
            className="px-3 py-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] font-bold cursor-pointer"
          >
            Account &amp; Login
          </button>
        </div>
      </div>

      {/* Login Activity / Security Events */}
      <div className="bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-3.5 space-y-2">
        <button
          type="button"
          onClick={() => setShowHistory((p) => !p)}
          className="w-full flex items-center justify-between font-black text-[#0B3528] cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#0F5B44]" />
            <span>Login Activity &amp; Security Events ({events.length})</span>
          </span>
          <span className="text-[10.5px] text-[#0F5B44]">{showHistory ? 'Hide' : 'Show'}</span>
        </button>

        {showHistory && (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {events.length === 0 ? (
              <p className="text-[11px] text-[#556960]">No security events recorded yet.</p>
            ) : (
              events.slice(0, 15).map((evt) => (
                <div
                  key={evt.id}
                  className="p-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]/70 flex items-center justify-between gap-2 text-[10.5px]"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#0B3528] truncate">
                      {formatEventLabel(evt.eventType)} — {evt.deviceName}
                    </p>
                    <p className="text-[10px] text-[#556960]">
                      {new Date(evt.eventTimestamp).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                      evt.status === 'revoked'
                        ? 'bg-rose-100 text-rose-700'
                        : evt.status === 'alert'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {evt.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {note && (
        <p className="text-[10.5px] text-[#556960] bg-[#FAF6ED] p-2.5 rounded-xl border border-[#e2d5bd]/60">
          {note}
        </p>
      )}

      <ConfirmModal
        isOpen={Boolean(pendingRevokeDevice)}
        title="Sign Out Device?"
        message={`Sign out "${pendingRevokeDevice?.deviceName || ''}"? That device will lose access to cloud sync and must sign in again.`}
        confirmLabel="Sign Out Device"
        variant="danger"
        iconType="logout"
        isProcessing={revoking}
        onConfirm={handleConfirmRevokeDevice}
        onCancel={() => setPendingRevokeDevice(null)}
      />

      <ConfirmModal
        isOpen={showRevokeOthersConfirm}
        title="Sign Out All Other Devices?"
        message="This will immediately revoke all other connected devices and sessions. Your current device will remain signed in."
        confirmLabel="Sign Out Other Devices"
        variant="warning"
        iconType="logout"
        isProcessing={revoking}
        onConfirm={handleConfirmRevokeOthers}
        onCancel={() => setShowRevokeOthersConfirm(false)}
      />
    </div>
  );
};

/* ============================================================================
   B. FUNCTIONAL APPLICATION SETTINGS SUB-SCREEN
   ============================================================================ */
export const AppSettingsSubScreen: React.FC<{
  userId?: string;
  onLanguageChanged?: (lang: SupportedLanguage) => void;
  onOfflineChanged?: (offline: boolean) => void;
  showToast: (msg: string) => void;
}> = ({ userId, onLanguageChanged, onOfflineChanged, showToast }) => {
  const [settings, setSettings] = useState<AppSettings>(() => getAppSettings(userId));
  const [lang, setLang] = useState<SupportedLanguage>(() => getSavedLanguage(userId));

  const updateField = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    await saveAppSettings(next, userId);
    if (key === 'offlineFirst' && onOfflineChanged) {
      onOfflineChanged(Boolean(value));
    }
    showToast('Application settings saved!');
  };

  return (
    <div className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs">
      <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
        <Settings className="w-4 h-4 text-[#0F5B44]" />
        <span>App Settings</span>
      </h3>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="setting-currency" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Currency
          </label>
          <select
            id="setting-currency"
            name="settingCurrency"
            value={settings.currency}
            onChange={(e) => updateField('currency', e.target.value as AppCurrency)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
          </select>
        </div>

        <div>
          <label htmlFor="setting-distance" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Distance Units
          </label>
          <select
            id="setting-distance"
            name="settingDistance"
            value={settings.distanceUnit}
            onChange={(e) => updateField('distanceUnit', e.target.value as DistanceUnit)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="km">Kilometres (km)</option>
            <option value="mi">Miles (mi)</option>
          </select>
        </div>

        <div>
          <label htmlFor="setting-temp" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Temperature
          </label>
          <select
            id="setting-temp"
            name="settingTemp"
            value={settings.temperatureUnit}
            onChange={(e) => updateField('temperatureUnit', e.target.value as TemperatureUnit)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="C">Celsius (°C)</option>
            <option value="F">Fahrenheit (°F)</option>
          </select>
        </div>

        <div>
          <label htmlFor="setting-date-format" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Date Format
          </label>
          <select
            id="setting-date-format"
            name="settingDateFormat"
            value={settings.dateFormat}
            onChange={(e) => updateField('dateFormat', e.target.value as DateFormatOption)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="DD/MM/YYYY">DD/MM/YYYY (India)</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
          </select>
        </div>

        <div>
          <label htmlFor="setting-time-format" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Time Format
          </label>
          <select
            id="setting-time-format"
            name="settingTimeFormat"
            value={settings.timeFormat}
            onChange={(e) => updateField('timeFormat', e.target.value as TimeFormatOption)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="12h">12-Hour (AM/PM)</option>
            <option value="24h">24-Hour</option>
          </select>
        </div>

        <div>
          <label htmlFor="setting-theme" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
            Theme
          </label>
          <select
            id="setting-theme"
            name="settingTheme"
            value={settings.theme}
            onChange={(e) => updateField('theme', e.target.value as ThemeOption)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
          >
            <option value="warm-cream">NIKDHARA Warm Cream</option>
            <option value="forest-contrast">High-Contrast Forest</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="setting-default-language" className="block text-[10px] font-bold text-[#4b6057] uppercase mb-1">
          Default Language
        </label>
        <select
          id="setting-default-language"
          name="settingDefaultLanguage"
          value={lang}
          onChange={(e) => {
            const next = e.target.value as SupportedLanguage;
            setLang(next);
            setSavedLanguage(next, userId);
            if (onLanguageChanged) onLanguageChanged(next);
            showToast('Default language updated!');
          }}
          className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-bold"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.englishName} ({opt.nativeName})
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-[#e2d5bd]/60">
        <span className="font-bold text-[#0B3528]">Offline-First Mode</span>
        <button
          type="button"
          role="switch"
          aria-checked={settings.offlineFirst}
          aria-label="Offline-First Mode"
          onClick={() => updateField('offlineFirst', !settings.offlineFirst)}
          className={`w-10 h-5.5 rounded-full transition-colors cursor-pointer ${
            settings.offlineFirst ? 'bg-[#167946]' : 'bg-gray-300'
          }`}
        >
          <span
            className={`block w-4.5 h-4.5 rounded-full bg-white shadow-sm transform transition-transform ${
              settings.offlineFirst ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   C. BACKEND SUPPORT TICKET WORKFLOW
   ============================================================================ */
interface SupportTicketItem {
  id: string;
  category: string;
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  createdAt: string;
  updatedAt: string;
  screenshotDataUrl?: string;
  replies: Array<{ id: string; sender: 'user' | 'support'; message: string; createdAt: string }>;
}

export const SupportWorkflowSection: React.FC<{
  userId?: string;
  userEmail: string;
  showToast: (msg: string) => void;
}> = ({ userId, userEmail, showToast }) => {
  const effectiveUserId = userId || 'local-user';
  const [category, setCategory] = useState('Bug Report');
  const [description, setDescription] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadTickets = useCallback(async () => {
    try {
      const res = await fetch(`/api/support?userId=${encodeURIComponent(effectiveUserId)}`);
      if (res.ok) {
        const data = await safeParseJson<any>(res);
        if (data) {
          setTickets(Array.isArray(data.tickets) ? data.tickets : []);
        }
      }
    } catch {}
  }, [effectiveUserId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleAttachScreenshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Screenshot must be under 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setScreenshotDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      showToast('Please enter a message first');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: effectiveUserId,
          userEmail,
          category,
          description: description.trim(),
          screenshotDataUrl,
        }),
      });
      if (!res.ok) {
        const err = (await safeParseJson<any>(res)) || {};
        throw new Error(err.error || 'Could not submit support ticket');
      }
      const data = await safeParseJson<any>(res);
      if (!data) throw new Error('Support server unavailable offline');
      setLastCreatedId(data.ticket?.id || null);
      setDescription('');
      setScreenshotDataUrl(undefined);
      showToast(`Support ticket ${data.ticket?.id} submitted!`);
      await loadTickets();
    } catch (err: any) {
      showToast(err?.message || 'Could not submit support ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (ticketId: string) => {
    const msg = (replyDrafts[ticketId] || '').trim();
    if (!msg) return;
    try {
      const res = await fetch('/api/support', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: effectiveUserId, ticketId, replyMessage: msg }),
      });
      if (res.ok) {
        setReplyDrafts((p) => ({ ...p, [ticketId]: '' }));
        showToast('Reply added to ticket');
        await loadTickets();
      }
    } catch {
      showToast('Could not send reply');
    }
  };

  const handleResolveTicket = async (ticketId: string) => {
    try {
      const res = await fetch('/api/support', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: effectiveUserId, ticketId, status: 'resolved' }),
      });
      if (res.ok) {
        showToast('Ticket marked as resolved');
        await loadTickets();
      }
    } catch {}
  };

  return (
    <div className="space-y-3 bg-[#FFFDF9] rounded-2xl border border-[#e2d5bd] p-4 text-xs text-[#4b6057]">
      <h3 className="text-sm font-black text-[#0B3528] font-serif flex items-center gap-1.5">
        <HelpCircle className="w-4 h-4 text-[#0F5B44]" />
        <span>Help &amp; Support</span>
      </h3>

      <div className="space-y-2">
        <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
          <p className="font-bold text-[#0B3528]">How is my data protected?</p>
          <p className="mt-0.5">
            All trips, expenses, and memories are isolated by your user ID with Supabase Row Level Security and stored offline-first in IndexedDB.
          </p>
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
          <p className="font-bold text-[#0B3528]">How do I move to a new phone?</p>
          <p className="mt-0.5">
            Sign in with the same email on your new device, or export a JSON/ZIP backup from Backups &amp; Restore.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmitTicket} className="space-y-2 pt-1 border-t border-[#e2d5bd]/60">
        <p className="font-bold text-[#0B3528]">Submit Support Ticket</p>
        <div>
          <label htmlFor="support-category" className="block text-[10px] font-bold uppercase mb-1">
            Issue Category
          </label>
          <select
            id="support-category"
            name="supportCategory"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-2.5 py-2 rounded-xl border border-[#dfd2ba] bg-white font-semibold"
          >
            <option value="Bug Report">Bug Report</option>
            <option value="Account & Login">Account &amp; Login</option>
            <option value="Sync & Cloud">Sync &amp; Cloud</option>
            <option value="Drive Vault">Drive Vault</option>
            <option value="Itinerary & Trips">Itinerary &amp; Trips</option>
            <option value="Feature Request">Feature Request</option>
          </select>
        </div>
        <textarea
          id="help-feedback-textarea"
          name="helpFeedback"
          aria-label="Describe your issue or support request"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe an issue or share feedback..."
          className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white"
        />
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="support-screenshot"
            className="px-2.5 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
          >
            {screenshotDataUrl ? 'Screenshot Attached ✓' : 'Attach Screenshot (Optional)'}
          </label>
          <input
            id="support-screenshot"
            name="supportScreenshot"
            type="file"
            accept="image/*"
            onChange={handleAttachScreenshot}
            className="hidden"
          />
          {screenshotDataUrl && (
            <button
              type="button"
              onClick={() => setScreenshotDataUrl(undefined)}
              className="text-[10.5px] text-rose-600 font-bold cursor-pointer inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Remove
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer disabled:opacity-50"
        >
          {submitting ? 'Submitting Ticket...' : 'Submit Support Request'}
        </button>
        {lastCreatedId && (
          <p className="text-[#167946] font-bold flex items-center gap-1 text-[11px]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Ticket created: {lastCreatedId} (Status: Open)</span>
          </p>
        )}
      </form>

      {tickets.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[#e2d5bd]/60">
          <p className="font-bold text-[#0B3528] flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[#0F5B44]" />
            <span>Previous Support Tickets ({tickets.length})</span>
          </p>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {tickets.map((tkt) => (
              <div key={tkt.id} className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-[#0B3528] text-[11px]">
                    {tkt.id} • {tkt.category}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase ${
                      tkt.status === 'resolved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {tkt.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#4b6057]">{tkt.description}</p>
                {tkt.replies.length > 1 && (
                  <div className="pl-2 border-l-2 border-[#0F5B44]/30 space-y-1">
                    {tkt.replies.slice(1).map((r) => (
                      <p key={r.id} className="text-[10px] text-[#0B3528]">
                        <strong>{r.sender === 'user' ? 'You' : 'Support'}:</strong> {r.message}
                      </p>
                    ))}
                  </div>
                )}
                {tkt.status !== 'resolved' && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      id={`reply-${tkt.id}`}
                      name={`reply-${tkt.id}`}
                      aria-label={`Reply to ticket ${tkt.id}`}
                      type="text"
                      value={replyDrafts[tkt.id] || ''}
                      onChange={(e) => setReplyDrafts((p) => ({ ...p, [tkt.id]: e.target.value }))}
                      placeholder="Add follow-up note..."
                      className="flex-1 px-2 py-1 rounded-lg border border-[#dfd2ba] bg-white text-[10.5px]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSendReply(tkt.id)}
                      aria-label={`Send reply to ${tkt.id}`}
                      className="p-1.5 rounded-lg bg-[#0B3528] text-white cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveTicket(tkt.id)}
                      className="px-2 py-1 rounded-lg bg-white border border-[#e2d5bd] text-[10px] font-bold text-[#0B3528] cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] flex items-center justify-between">
        <span className="font-bold text-[#0B3528]">Need direct assistance?</span>
        <a href="mailto:support@nikdhara.in" className="font-black text-[#0F5B44] underline">
          support@nikdhara.in
        </a>
      </div>
    </div>
  );
};
