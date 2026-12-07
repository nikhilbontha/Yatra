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
  appVersion?: string;
  isTrusted: boolean;
  firstRegisteredAt: string;
  lastLoginAt: string;
  lastActiveAt: string;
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
            .limit(25);

          const currentRow = rows.find((r) => r.device_id === currentDeviceId);
          const currentRevoked = Boolean(currentRow?.revoked_at);
          const nowMs = Date.now();
          const activeSessions = rows
            .filter((r) => !r.revoked_at)
            .map((r) => {
              const diffMs = nowMs - new Date(r.last_active_at).getTime();
              const isCurrent = Boolean(currentDeviceId && r.device_id === currentDeviceId);
              const sessionStatus = isCurrent || diffMs < 15 * 60 * 1000 ? 'active' : 'inactive';
              return {
                deviceId: r.device_id,
                userId: r.user_id,
                deviceName: r.device_name,
                deviceCategory: r.device_category || 'Web Browser',
                browser: r.browser,
                os: r.os,
                appVersion: r.app_version || 'Web 2.0',
                isTrusted: Boolean(r.is_trusted),
                firstRegisteredAt: r.first_registered_at,
                lastLoginAt: r.last_login_at,
                lastActiveAt: r.last_active_at,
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
      const sessionStatus = isCurrent || diffMs < 15 * 60 * 1000 ? 'active' : 'inactive';
      return {
        deviceId: s.deviceId,
        userId: s.userId,
        deviceName: s.deviceName,
        deviceCategory: s.deviceCategory || 'Web Browser',
        browser: s.browser,
        os: s.os,
        appVersion: s.appVersion || 'Web 2.0',
        isTrusted: Boolean(s.isTrusted),
        firstRegisteredAt: s.firstRegisteredAt || s.createdAt,
        lastLoginAt: s.lastLoginAt || s.createdAt,
        lastActiveAt: s.lastActiveAt,
        sessionStatus,
        isCurrent,
      };
    });

  const userEvents = store.events
    .filter((e) => e.userId === userId)
    .slice(0, 25);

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
    const body = (await req.json()) as Partial<DeviceSessionRecord> & { isLoginEvent?: boolean };
    const auth = await resolveAuthenticatedRequestUser(req);
    const userId = auth?.isVerifiedSupabase ? auth.userId : body.userId?.trim();
    const deviceId = body.deviceId?.trim();
    if (!userId || !deviceId) {
      return NextResponse.json({ error: 'userId and deviceId are required' }, { status: 400 });
    }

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
            if (existing?.revoked_at) {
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

            const { error: upErr } = await sb.from('user_device_sessions').upsert(
              {
                user_id: auth.userId,
                device_id: deviceId,
                device_name: cleanName,
                device_category: body.deviceCategory || existing?.device_category || 'Web Browser',
                browser: body.browser || existing?.browser || 'Browser',
                os: body.os || existing?.os || 'Unknown OS',
                app_version: body.appVersion || existing?.app_version || 'Web 2.0',
                is_trusted: existing ? Boolean(existing.is_trusted) : false,
                first_registered_at: existing?.first_registered_at || now,
                last_login_at: body.isLoginEvent || !existing ? now : existing.last_login_at || now,
                last_active_at: now,
                updated_at: now,
              },
              { onConflict: 'user_id,device_id' }
            );
            if (!upErr) {
              if (isNewDevice || body.isLoginEvent) {
                await sb.from('user_security_events').insert({
                  id: `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  user_id: auth.userId,
                  device_id: deviceId,
                  device_name: cleanName,
                  event_type: isNewDevice ? 'device_registered' : 'login',
                  event_timestamp: now,
                  status: isNewDevice ? 'alert' : 'success',
                });
              }
              return NextResponse.json({ ok: true, isNewDevice, lastActiveAt: now });
            }
          }
        } catch {}
      }
    }

    const store = readStore();
    const idx = store.sessions.findIndex((s) => s.userId === userId && s.deviceId === deviceId);
    let isNewDevice = false;

    if (idx >= 0) {
      if (store.sessions[idx].revokedAt) {
        return NextResponse.json(
          { revoked: true, error: 'This device session has been revoked. Please sign in again.' },
          { status: 401 }
        );
      }
      store.sessions[idx] = {
        ...store.sessions[idx],
        deviceCategory: body.deviceCategory || store.sessions[idx].deviceCategory || 'Web Browser',
        browser: body.browser || store.sessions[idx].browser,
        os: body.os || store.sessions[idx].os,
        appVersion: body.appVersion || store.sessions[idx].appVersion,
        lastActiveAt: now,
        lastLoginAt: body.isLoginEvent ? now : store.sessions[idx].lastLoginAt || now,
      };
      if (body.isLoginEvent) {
        appendEvent(store, {
          userId,
          deviceId,
          deviceName: store.sessions[idx].deviceName,
          eventType: 'login',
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
        appVersion: body.appVersion || 'Web 2.0',
        isTrusted: false,
        firstRegisteredAt: now,
        lastLoginAt: now,
        lastActiveAt: now,
        createdAt: now,
      });
      appendEvent(store, {
        userId,
        deviceId,
        deviceName: cleanName,
        eventType: 'device_registered',
        status: 'alert',
      });
    }

    writeStore(store);
    return NextResponse.json({ ok: true, isNewDevice, lastActiveAt: now });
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
