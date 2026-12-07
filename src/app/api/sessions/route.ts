import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';

export const dynamic = 'force-dynamic';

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
  const userId = req.nextUrl.searchParams.get('userId')?.trim();
  const currentDeviceId = req.nextUrl.searchParams.get('currentDeviceId')?.trim() || '';
  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 });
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
    const userId = body.userId?.trim();
    const deviceId = body.deviceId?.trim();
    if (!userId || !deviceId) {
      return NextResponse.json({ error: 'userId and deviceId are required' }, { status: 400 });
    }

    const store = readStore();
    const now = new Date().toISOString();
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
    const userId = body.userId?.trim();
    const deviceId = body.deviceId?.trim();
    if (!userId || !deviceId) {
      return NextResponse.json({ error: 'userId and deviceId are required' }, { status: 400 });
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
    const userId = body.userId?.trim();
    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 });
    }

    const store = readStore();
    const now = new Date().toISOString();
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
