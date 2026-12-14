import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  createSupabaseUserClient,
  resolveAuthenticatedRequestUser,
} from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

const SESSIONS_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Nikdhara-Local-User',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: SESSIONS_CORS_HEADERS });
}

const SESSIONS_DIR = path.join(os.tmpdir(), 'yatra-local-sync');
const SESSIONS_FILE = path.join(SESSIONS_DIR, 'sessions.json');

export type DeviceCategory =
  | 'Android Phone'
  | 'iPhone'
  | 'Windows Laptop'
  | 'Mac'
  | 'Linux Computer'
  | 'Android Tablet'
  | 'iPad'
  | 'Web Browser';

export type SecurityEventType =
  | 'login'
  | 'login_success'
  | 'logout_success'
  | 'session_expired'
  | 'device_registered'
  | 'device_renamed'
  | 'trusted_updated'
  | 'session_revoked'
  | 'revoked_others'
  | 'logout';

export interface DeviceSessionRecord {
  deviceId: string;
  userId: string;
  deviceName: string;
  deviceCategory: DeviceCategory;
  browser: string;
  os: string;
  platform?: string;
  appVersion?: string;
  isTrusted: boolean;
  firstRegisteredAt: string;
  firstLoginAt?: string;
  lastLoginAt: string;
  lastLogoutAt?: string;
  lastActiveAt: string;
  currentStatus?: 'active' | 'inactive' | 'revoked';
  activeSessionCount?: number;
  createdAt: string;
  revokedAt?: string;
}

export interface SecurityEventRecord {
  id: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  eventType: SecurityEventType;
  eventTimestamp: string;
  sessionReference?: string;
  status: 'success' | 'revoked' | 'alert';
}

interface SessionStore {
  sessions: DeviceSessionRecord[];
  events: SecurityEventRecord[];
}

function readStore(): SessionStore {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return { sessions: [], events: [] };
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SessionStore>;
    return {
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      events: Array.isArray(parsed?.events) ? parsed.events : [],
    };
  } catch {
    return { sessions: [], events: [] };
  }
}

function writeStore(store: SessionStore): void {
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(store, null, 2), 'utf8');
}

function appendEvent(
  store: SessionStore,
  event: Omit<SecurityEventRecord, 'id' | 'eventTimestamp'>
): void {
  store.events.unshift({
    id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    eventTimestamp: new Date().toISOString(),
    ...event,
  });
  // Keep latest 250 events globally to keep file compact
  if (store.events.length > 250) {
    store.events = store.events.slice(0, 250);
  }
}

export async function GET(req: NextRequest) {
  const requestedUserId = req.nextUrl.searchParams.get('userId')?.trim();
  const currentDeviceId = req.nextUrl.searchParams.get('currentDeviceId')?.trim() || '';
  const auth = await resolveAuthenticatedRequestUser(req);
  const userId = auth?.isVerifiedSupabase ? auth.userId : requestedUserId;
  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 });
  }

  // Try shared Supabase device session registry first when verified JWT is present
  if (auth?.isVerifiedSupabase && auth.accessToken) {
    const sb = createSupabaseUserClient(auth.accessToken);
    if (sb) {
      try {
        const { data: rows, error } = await sb
          .from('user_device_sessions')
          .select('*')
          .eq('user_id', auth.userId)
          .order('last_active_at', { ascending: false });
        if (!error && Array.isArray(rows)) {
          const { data: evRows } = await sb
            .from('user_security_events')
            .select('*')
            .eq('user_id', auth.userId)
            .order('event_timestamp', { ascending: false })
            .limit(50);

          const currentRow = rows.find((r) => r.device_id === currentDeviceId);
          const currentRevoked = Boolean(currentRow?.revoked_at);
          const nowMs = Date.now();
          const activeSessions = rows
            .filter((r) => !r.revoked_at)
            .map((r) => {
              const diffMs = nowMs - new Date(r.last_active_at).getTime();
              const isCurrent = Boolean(currentDeviceId && r.device_id === currentDeviceId);
              const explicitStatus = r.current_status as 'active' | 'inactive' | 'revoked' | undefined;
              const sessionStatus =
                explicitStatus === 'inactive' && !isCurrent
                  ? 'inactive'
                  : isCurrent || explicitStatus === 'active' || diffMs < 15 * 60 * 1000
                    ? 'active'
                    : 'inactive';
              return {
                deviceId: r.device_id,
                userId: r.user_id,
                deviceName: r.device_name,
                deviceCategory: r.device_category || 'Web Browser',
                browser: r.browser,
                os: r.os,
                platform: r.platform || r.device_category || 'Web Browser',
                appVersion: r.app_version || 'Web 2.0',
                isTrusted: Boolean(r.is_trusted),
                firstRegisteredAt: r.first_registered_at,
                firstLoginAt: r.first_login_at || r.last_login_at || r.first_registered_at,
                lastLoginAt: r.last_login_at,
                lastLogoutAt: r.last_logout_at || undefined,
                lastActiveAt: r.last_active_at,
                currentStatus: sessionStatus,
                activeSessionCount: typeof r.active_session_count === 'number' ? r.active_session_count : sessionStatus === 'active' ? 1 : 0,
                sessionStatus,
                isCurrent,
              };
            });

          const mappedEvents = (evRows || []).map((e) => ({
            id: e.id,
            deviceId: e.device_id,
            deviceName: e.device_name,
            eventType: e.event_type,
            eventTimestamp: e.event_timestamp,
            status: e.status,
          }));

          return NextResponse.json({
            sessions: activeSessions,
            events: mappedEvents,
            summary: {
              totalDevices: activeSessions.length,
              activeSessions: activeSessions.filter((s) => s.sessionStatus === 'active').length,
              trustedDevices: activeSessions.filter((s) => s.isTrusted).length,
              recentlyActive: activeSessions.filter(
                (s) => nowMs - new Date(s.lastActiveAt).getTime() < 24 * 60 * 60 * 1000
              ).length,
            },
            currentRevoked,
            remoteEnumerationNote:
              'All devices signed into your NIKDHARA cloud account are synced across web and Android and can be managed here.',
          });
        }
      } catch {}
    }
  }

  const store = readStore();
  const userSessions = store.sessions.filter((s) => s.userId === userId);
  const currentRecord = userSessions.find((s) => s.deviceId === currentDeviceId);
  const currentRevoked = Boolean(currentRecord?.revokedAt);

  const nowMs = Date.now();
  const activeSessions = userSessions
    .filter((s) => !s.revokedAt)
    .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt))
    .map((s) => {
      const diffMs = nowMs - new Date(s.lastActiveAt).getTime();
      const isCurrent = Boolean(currentDeviceId && s.deviceId === currentDeviceId);
      const sessionStatus =
        s.currentStatus === 'inactive' && !isCurrent
          ? 'inactive'
          : isCurrent || s.currentStatus === 'active' || diffMs < 15 * 60 * 1000
            ? 'active'
            : 'inactive';
      return {
        deviceId: s.deviceId,
        userId: s.userId,
        deviceName: s.deviceName,
        deviceCategory: s.deviceCategory || 'Web Browser',
        browser: s.browser,
        os: s.os,
        platform: s.platform || s.deviceCategory || 'Web Browser',
        appVersion: s.appVersion || 'Web 2.0',
        isTrusted: Boolean(s.isTrusted),
        firstRegisteredAt: s.firstRegisteredAt || s.createdAt,
        firstLoginAt: s.firstLoginAt || s.lastLoginAt || s.createdAt,
        lastLoginAt: s.lastLoginAt || s.createdAt,
        lastLogoutAt: s.lastLogoutAt,
        lastActiveAt: s.lastActiveAt,
        currentStatus: sessionStatus,
        activeSessionCount: typeof s.activeSessionCount === 'number' ? s.activeSessionCount : sessionStatus === 'active' ? 1 : 0,
        sessionStatus,
        isCurrent,
      };
    });

  const userEvents = store.events
    .filter((e) => e.userId === userId)
    .slice(0, 50);

  const summary = {
    totalDevices: activeSessions.length,
    activeSessions: activeSessions.filter((s) => s.sessionStatus === 'active').length,
    trustedDevices: activeSessions.filter((s) => s.isTrusted).length,
    recentlyActive: activeSessions.filter(
      (s) => nowMs - new Date(s.lastActiveAt).getTime() < 24 * 60 * 60 * 1000
    ).length,
  };

  return NextResponse.json({
    sessions: activeSessions,
    events: userEvents,
    summary,
    currentRevoked,
    remoteEnumerationNote:
      'All devices signed into this NIKDHARA backend are tracked and revocable here. Third-party OAuth sessions outside this server are cleared via Sign Out All Other Devices.',
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<DeviceSessionRecord> & {
      isLoginEvent?: boolean;
      action?: 'heartbeat' | 'login' | 'logout' | 'session_expired';
      sessionReference?: string;
    };
    const auth = await resolveAuthenticatedRequestUser(req);
    const userId = auth?.isVerifiedSupabase ? auth.userId : body.userId?.trim();
    const deviceId = body.deviceId?.trim();
    if (!userId || !deviceId) {
      return NextResponse.json({ error: 'userId and deviceId are required' }, { status: 400 });
    }

    const action = body.action || (body.isLoginEvent ? 'login' : 'heartbeat');
    const now = new Date().toISOString();

    if (auth?.isVerifiedSupabase && auth.accessToken) {
      const sb = createSupabaseUserClient(auth.accessToken);
      if (sb) {
        try {
          const { data: existing, error: selErr } = await sb
            .from('user_device_sessions')
            .select('*')
            .eq('user_id', auth.userId)
            .eq('device_id', deviceId)
            .maybeSingle();

          if (!selErr) {
            if (action === 'logout' || action === 'session_expired') {
              if (existing) {
                const prevCount = typeof existing.active_session_count === 'number' ? existing.active_session_count : 1;
                const nextCount = Math.max(0, prevCount - 1);
                const nextStatus = nextCount > 0 ? 'active' : 'inactive';
                const { error: upErr } = await sb
                  .from('user_device_sessions')
                  .update({
                    last_logout_at: action === 'logout' ? now : existing.last_logout_at,
                    last_active_at: now,
                    current_status: nextStatus,
                    active_session_count: nextCount,
                    updated_at: now,
                  })
                  .eq('user_id', auth.userId)
                  .eq('device_id', deviceId);
                if (upErr) {
                  // Fallback if migration 012 columns not yet applied
                  await sb
                    .from('user_device_sessions')
                    .update({ last_active_at: now, updated_at: now })
                    .eq('user_id', auth.userId)
                    .eq('device_id', deviceId);
                }
                await sb.from('user_security_events').insert({
                  id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  user_id: auth.userId,
                  device_id: deviceId,
                  device_name: existing.device_name,
                  event_type: action === 'logout' ? 'logout_success' : 'session_expired',
                  event_timestamp: now,
                  status: action === 'logout' ? 'success' : 'alert',
                });
                return NextResponse.json({ ok: true, currentStatus: nextStatus, lastLogoutAt: now });
              }
              return NextResponse.json({ ok: true, currentStatus: 'inactive' });
            }

            if (existing?.revoked_at && action !== 'login') {
              return NextResponse.json(
                { revoked: true, error: 'This device session has been revoked. Please sign in again.' },
                { status: 401 }
              );
            }

            const isNewDevice = !existing;
            const cleanName = (
              existing?.device_name ||
              body.deviceName ||
              `${body.browser || 'Browser'} on ${body.os || 'Device'}`
            ).slice(0, 48);

            const nextSessionCount =
              action === 'login'
                ? existing && existing.current_status === 'active'
                  ? (existing.active_session_count || 1) + 1
                  : 1
                : existing?.active_session_count || 1;

            const basePayload = {
              user_id: auth.userId,
              device_id: deviceId,
              device_name: cleanName,
              device_category: body.deviceCategory || existing?.device_category || 'Web Browser',
              browser: body.browser || existing?.browser || 'Browser',
              os: body.os || existing?.os || 'Unknown OS',
              app_version: body.appVersion || existing?.app_version || 'Web 2.0',
              is_trusted: existing ? Boolean(existing.is_trusted) : false,
              first_registered_at: existing?.first_registered_at || now,
              last_login_at: action === 'login' || !existing ? now : existing.last_login_at || now,
              last_active_at: now,
              revoked_at: action === 'login' ? null : existing?.revoked_at || null,
              updated_at: now,
            };

            let { error: upErr } = await sb.from('user_device_sessions').upsert(
              {
                ...basePayload,
                first_login_at: existing?.first_login_at || existing?.last_login_at || now,
                current_status: 'active',
                active_session_count: nextSessionCount,
                platform: body.platform || body.deviceCategory || existing?.platform || 'Web Browser',
              },
              { onConflict: 'user_id,device_id' }
            );
            if (upErr) {
              // Fallback if migration 012 columns not yet applied
              const retry = await sb.from('user_device_sessions').upsert(basePayload, {
                onConflict: 'user_id,device_id',
              });
              upErr = retry.error;
            }
            if (!upErr) {
              if (isNewDevice) {
                await sb.from('user_security_events').insert({
                  id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  user_id: auth.userId,
                  device_id: deviceId,
                  device_name: cleanName,
                  event_type: 'device_registered',
                  event_timestamp: now,
                  status: 'alert',
                });
              }
              if (isNewDevice || action === 'login') {
                await sb.from('user_security_events').insert({
                  id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  user_id: auth.userId,
                  device_id: deviceId,
                  device_name: cleanName,
                  event_type: 'login_success',
                  event_timestamp: now,
                  status: 'success',
                });
              }
              return NextResponse.json({ ok: true, isNewDevice, lastActiveAt: now, currentStatus: 'active' });
            }
          }
        } catch {}
      }
    }

    const store = readStore();
    const idx = store.sessions.findIndex((s) => s.userId === userId && s.deviceId === deviceId);
    let isNewDevice = false;

    if (action === 'logout' || action === 'session_expired') {
      if (idx >= 0) {
        const cur = store.sessions[idx];
        const prevCount = typeof cur.activeSessionCount === 'number' ? cur.activeSessionCount : 1;
        const nextCount = Math.max(0, prevCount - 1);
        const nextStatus = nextCount > 0 ? 'active' : 'inactive';
        store.sessions[idx] = {
          ...cur,
          lastLogoutAt: action === 'logout' ? now : cur.lastLogoutAt,
          lastActiveAt: now,
          currentStatus: nextStatus,
          activeSessionCount: nextCount,
        };
        appendEvent(store, {
          userId,
          deviceId,
          deviceName: cur.deviceName,
          eventType: action === 'logout' ? 'logout_success' : 'session_expired',
          sessionReference: body.sessionReference,
          status: action === 'logout' ? 'success' : 'alert',
        });
        writeStore(store);
        return NextResponse.json({ ok: true, currentStatus: nextStatus, lastLogoutAt: now });
      }
      return NextResponse.json({ ok: true, currentStatus: 'inactive' });
    }

    if (idx >= 0) {
      if (store.sessions[idx].revokedAt && action !== 'login') {
        return NextResponse.json(
          { revoked: true, error: 'This device session has been revoked. Please sign in again.' },
          { status: 401 }
        );
      }
      const cur = store.sessions[idx];
      const nextCount =
        action === 'login'
          ? cur.currentStatus === 'active'
            ? (cur.activeSessionCount || 1) + 1
            : 1
          : cur.activeSessionCount || 1;
      store.sessions[idx] = {
        ...cur,
        deviceCategory: body.deviceCategory || cur.deviceCategory || 'Web Browser',
        browser: body.browser || cur.browser,
        os: body.os || cur.os,
        platform: body.platform || body.deviceCategory || cur.platform,
        appVersion: body.appVersion || cur.appVersion,
        firstLoginAt: cur.firstLoginAt || cur.lastLoginAt || now,
        lastActiveAt: now,
        lastLoginAt: action === 'login' ? now : cur.lastLoginAt || now,
        currentStatus: 'active',
        activeSessionCount: nextCount,
        revokedAt: action === 'login' ? undefined : cur.revokedAt,
      };
      if (action === 'login') {
        appendEvent(store, {
          userId,
          deviceId,
          deviceName: store.sessions[idx].deviceName,
          eventType: 'login_success',
          sessionReference: body.sessionReference,
          status: 'success',
        });
      }
    } else {
      isNewDevice = true;
      const cleanName = (body.deviceName || `${body.browser || 'Browser'} on ${body.os || 'Device'}`).slice(0, 48);
      store.sessions.push({
        userId,
        deviceId,
        deviceName: cleanName,
        deviceCategory: body.deviceCategory || 'Web Browser',
        browser: body.browser || 'Browser',
        os: body.os || 'Unknown OS',
        platform: body.platform || body.deviceCategory || 'Web Browser',
        appVersion: body.appVersion || 'Web 2.0',
        isTrusted: false,
        firstRegisteredAt: now,
        firstLoginAt: now,
        lastLoginAt: now,
        lastActiveAt: now,
        currentStatus: 'active',
        activeSessionCount: 1,
        createdAt: now,
      });
      appendEvent(store, {
        userId,
        deviceId,
        deviceName: cleanName,
        eventType: 'device_registered',
        sessionReference: body.sessionReference,
        status: 'alert',
      });
      appendEvent(store, {
        userId,
        deviceId,
        deviceName: cleanName,
        eventType: 'login_success',
        sessionReference: body.sessionReference,
        status: 'success',
      });
    }

    writeStore(store);
    return NextResponse.json({ ok: true, isNewDevice, lastActiveAt: now, currentStatus: 'active' });
  } catch {
    return NextResponse.json({ error: 'Invalid session payload' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      userId?: string;
      deviceId?: string;
      deviceName?: string;
      isTrusted?: boolean;
    };
    const auth = await resolveAuthenticatedRequestUser(req);
    const userId = auth?.isVerifiedSupabase ? auth.userId : body.userId?.trim();
    const deviceId = body.deviceId?.trim();
    if (!userId || !deviceId) {
      return NextResponse.json({ error: 'userId and deviceId are required' }, { status: 400 });
    }

    if (auth?.isVerifiedSupabase && auth.accessToken) {
      const sb = createSupabaseUserClient(auth.accessToken);
      if (sb) {
        try {
          const { data: existing, error: selErr } = await sb
            .from('user_device_sessions')
            .select('*')
            .eq('user_id', auth.userId)
            .eq('device_id', deviceId)
            .is('revoked_at', null)
            .maybeSingle();

          if (!selErr && existing) {
            const updates: Record<string, unknown> = {
              last_active_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            if (typeof body.deviceName === 'string') {
              const trimmed = body.deviceName.trim();
              if (!trimmed || trimmed.length > 48) {
                return NextResponse.json(
                  { error: 'Device name must be between 1 and 48 characters' },
                  { status: 400 }
                );
              }
              updates.device_name = trimmed;
              await sb.from('user_security_events').insert({
                id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                user_id: auth.userId,
                device_id: deviceId,
                device_name: trimmed,
                event_type: 'device_renamed',
                event_timestamp: new Date().toISOString(),
                status: 'success',
              });
            }
            if (typeof body.isTrusted === 'boolean') {
              updates.is_trusted = body.isTrusted;
              await sb.from('user_security_events').insert({
                id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                user_id: auth.userId,
                device_id: deviceId,
                device_name: (updates.device_name as string) || existing.device_name,
                event_type: 'trusted_updated',
                event_timestamp: new Date().toISOString(),
                status: 'success',
              });
            }
            const { data: updated, error: upErr } = await sb
              .from('user_device_sessions')
              .update(updates)
              .eq('user_id', auth.userId)
              .eq('device_id', deviceId)
              .select('*')
              .single();
            if (!upErr) {
              return NextResponse.json({ ok: true, device: updated });
            }
          }
        } catch {}
      }
    }

    const store = readStore();
    const idx = store.sessions.findIndex(
      (s) => s.userId === userId && s.deviceId === deviceId && !s.revokedAt
    );
    if (idx < 0) {
      return NextResponse.json({ error: 'Device session not found' }, { status: 404 });
    }

    if (typeof body.deviceName === 'string') {
      const trimmed = body.deviceName.trim();
      if (!trimmed || trimmed.length > 48) {
        return NextResponse.json(
          { error: 'Device name must be between 1 and 48 characters' },
          { status: 400 }
        );
      }
      store.sessions[idx].deviceName = trimmed;
      appendEvent(store, {
        userId,
        deviceId,
        deviceName: trimmed,
        eventType: 'device_renamed',
        status: 'success',
      });
    }

    if (typeof body.isTrusted === 'boolean') {
      store.sessions[idx].isTrusted = body.isTrusted;
      appendEvent(store, {
        userId,
        deviceId,
        deviceName: store.sessions[idx].deviceName,
        eventType: 'trusted_updated',
        status: 'success',
      });
    }

    store.sessions[idx].lastActiveAt = new Date().toISOString();
    writeStore(store);
    return NextResponse.json({ ok: true, device: store.sessions[idx] });
  } catch {
    return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      userId?: string;
      deviceId?: string;
      scope?: 'single' | 'others';
      currentDeviceId?: string;
    };
    const auth = await resolveAuthenticatedRequestUser(req);
    const userId = auth?.isVerifiedSupabase ? auth.userId : body.userId?.trim();
    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const now = new Date().toISOString();
    if (auth?.isVerifiedSupabase && auth.accessToken) {
      const sb = createSupabaseUserClient(auth.accessToken);
      if (sb) {
        try {
          if (body.scope === 'others') {
            let query = sb
              .from('user_device_sessions')
              .update({ revoked_at: now, updated_at: now })
              .eq('user_id', auth.userId)
              .is('revoked_at', null);
            if (body.currentDeviceId) {
              query = query.neq('device_id', body.currentDeviceId);
            }
            const { data: revokedRows, error: revErr } = await query.select('device_id');
            if (!revErr) {
              await sb.from('user_security_events').insert({
                id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                user_id: auth.userId,
                device_id: body.currentDeviceId || 'current',
                device_name: 'Other Devices',
                event_type: 'revoked_others',
                event_timestamp: now,
                status: 'revoked',
              });
              return NextResponse.json({ ok: true, revokedCount: revokedRows?.length || 0 });
            }
          } else if (body.deviceId) {
            const { data: revRow, error: revErr } = await sb
              .from('user_device_sessions')
              .update({ revoked_at: now, updated_at: now })
              .eq('user_id', auth.userId)
              .eq('device_id', body.deviceId)
              .is('revoked_at', null)
              .select('device_id, device_name')
              .maybeSingle();
            if (!revErr && revRow) {
              await sb.from('user_security_events').insert({
                id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                user_id: auth.userId,
                device_id: revRow.device_id,
                device_name: revRow.device_name,
                event_type: 'session_revoked',
                event_timestamp: now,
                status: 'revoked',
              });
              return NextResponse.json({ ok: true, revokedCount: 1 });
            }
          }
        } catch {}
      }
    }

    const store = readStore();
    let revokedCount = 0;

    if (body.scope === 'others') {
      store.sessions = store.sessions.map((s) => {
        if (s.userId === userId && !s.revokedAt && s.deviceId !== body.currentDeviceId) {
          revokedCount += 1;
          return { ...s, revokedAt: now };
        }
        return s;
      });
      const curDevice = store.sessions.find(
        (s) => s.userId === userId && s.deviceId === body.currentDeviceId
      );
      appendEvent(store, {
        userId,
        deviceId: body.currentDeviceId || 'current',
        deviceName: curDevice?.deviceName || 'Current Device',
        eventType: 'revoked_others',
        status: 'revoked',
      });
    } else {
      if (!body.deviceId) {
        return NextResponse.json({ error: 'deviceId is required' }, { status: 400 });
      }
      const target = store.sessions.find(
        (s) => s.userId === userId && s.deviceId === body.deviceId && !s.revokedAt
      );
      if (!target) {
        return NextResponse.json({ error: 'Device session not found' }, { status: 404 });
      }
      target.revokedAt = now;
      revokedCount = 1;
      appendEvent(store, {
        userId,
        deviceId: target.deviceId,
        deviceName: target.deviceName,
        eventType: 'session_revoked',
        status: 'revoked',
      });
    }

    writeStore(store);
    return NextResponse.json({ ok: true, revokedCount });
  } catch {
    return NextResponse.json({ error: 'Invalid revoke payload' }, { status: 400 });
  }
}
