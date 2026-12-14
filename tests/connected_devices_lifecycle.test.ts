import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '@/app/api/sessions/route';
import { getOrCreateInstallationDeviceId } from '@/lib/device-sessions';

const SESSIONS_FILE = path.join(os.tmpdir(), 'yatra-local-sync', 'sessions.json');

function makeReq(method: string, url: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe('NIKDHARA Connected Devices — One Permanent Record Per Installation', () => {
  const userA = 'user-device-test-a';
  const userB = 'user-device-test-b';
  const laptopId = '11111111-1111-4111-8111-111111111111';
  const androidId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    if (fs.existsSync(SESSIONS_FILE)) {
      fs.unlinkSync(SESSIONS_FILE);
    }
  });

  it('1–4. First laptop login creates 1 record, logout marks inactive, and 5x login/logout keeps 1 record', async () => {
    // First login
    const r1 = await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: laptopId,
        deviceName: 'Windows Laptop (Chrome)',
        deviceCategory: 'Windows Laptop',
        browser: 'Chrome',
        os: 'Windows',
        action: 'login',
      })
    );
    const d1 = await r1.json();
    expect(d1.ok).toBe(true);
    expect(d1.isNewDevice).toBe(true);

    // Repeat login/logout 5 times
    for (let i = 0; i < 5; i++) {
      const outRes = await POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          action: 'logout',
        })
      );
      const outJson = await outRes.json();
      expect(outJson.currentStatus).toBe('inactive');
      expect(outJson.lastLogoutAt).toBeTruthy();

      const inRes = await POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          deviceName: 'Windows Laptop (Chrome)',
          deviceCategory: 'Windows Laptop',
          browser: 'Chrome',
          os: 'Windows',
          action: 'login',
        })
      );
      const inJson = await inRes.json();
      expect(inJson.isNewDevice).toBe(false);
      expect(inJson.currentStatus).toBe('active');
    }

    const listRes = await GET(
      makeReq('GET', `http://localhost:3000/api/sessions?userId=${userA}&currentDeviceId=${laptopId}`)
    );
    const listJson = await listRes.json();
    expect(listJson.sessions).toHaveLength(1);
    expect(listJson.sessions[0].deviceId).toBe(laptopId);
    expect(listJson.sessions[0].lastLogoutAt).toBeTruthy();

    // 9 & 10. Login and logout history preserved
    const loginEvts = listJson.events.filter((e: any) => e.eventType === 'login_success');
    const logoutEvts = listJson.events.filter((e: any) => e.eventType === 'logout_success');
    expect(loginEvts.length).toBeGreaterThanOrEqual(6);
    expect(logoutEvts.length).toBe(5);
  });

  it('5–8. Android + Laptop appear as 2 distinct entries and both devices see the same list', async () => {
    await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: laptopId,
        deviceName: 'Windows Laptop (Chrome)',
        deviceCategory: 'Windows Laptop',
        browser: 'Chrome',
        os: 'Windows',
        action: 'login',
      })
    );
    for (let i = 0; i < 5; i++) {
      await POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: androidId,
          deviceName: 'NIKDHARA Android (Android)',
          deviceCategory: 'Android Phone',
          browser: 'NIKDHARA Android App',
          os: 'Android',
          action: 'login',
        })
      );
      if (i < 4) {
        await POST(
          makeReq('POST', 'http://localhost:3000/api/sessions', {
            userId: userA,
            deviceId: androidId,
            action: 'logout',
          })
        );
      }
    }

    const fromLaptop = await (
      await GET(makeReq('GET', `http://localhost:3000/api/sessions?userId=${userA}&currentDeviceId=${laptopId}`))
    ).json();
    const fromAndroid = await (
      await GET(makeReq('GET', `http://localhost:3000/api/sessions?userId=${userA}&currentDeviceId=${androidId}`))
    ).json();

    expect(fromLaptop.sessions).toHaveLength(2);
    expect(fromAndroid.sessions).toHaveLength(2);
  });

  it('11 & 12. Handles session expiry and multiple active sessions on one installation', async () => {
    // Two simultaneous sessions on same laptop installation
    await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: laptopId,
        deviceName: 'Windows Laptop (Chrome)',
        action: 'login',
      })
    );
    await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: laptopId,
        deviceName: 'Windows Laptop (Chrome)',
        action: 'login',
      })
    );

    // First session expires: 1 active session still remains
    const exp1 = await (
      await POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          action: 'session_expired',
        })
      )
    ).json();
    expect(exp1.currentStatus).toBe('active');

    // Second session expires: now inactive
    const exp2 = await (
      await POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          action: 'session_expired',
        })
      )
    ).json();
    expect(exp2.currentStatus).toBe('inactive');
  });

  it('13. Preserves installation identity across restarts', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
    });
    const first = getOrCreateInstallationDeviceId();
    const second = getOrCreateInstallationDeviceId();
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('14 & 17. Account switching isolates device lists between User A and User B', async () => {
    await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: laptopId,
        deviceName: 'User A Laptop',
        action: 'login',
      })
    );
    const resB = await (
      await GET(makeReq('GET', `http://localhost:3000/api/sessions?userId=${userB}&currentDeviceId=${laptopId}`))
    ).json();
    expect(resB.sessions).toHaveLength(0);
    expect(resB.events).toHaveLength(0);
  });

  it('15. Simultaneous login requests do not create duplicate device rows', async () => {
    await Promise.all([
      POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          deviceName: 'Windows Laptop',
          action: 'login',
        })
      ),
      POST(
        makeReq('POST', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: laptopId,
          deviceName: 'Windows Laptop',
          action: 'login',
        })
      ),
    ]);

    const res = await (
      await GET(makeReq('GET', `http://localhost:3000/api/sessions?userId=${userA}&currentDeviceId=${laptopId}`))
    ).json();
    expect(res.sessions).toHaveLength(1);
  });

  it('16. Remove Device revokes its session and removes it from active list', async () => {
    await POST(
      makeReq('POST', 'http://localhost:3000/api/sessions', {
        userId: userA,
        deviceId: androidId,
        deviceName: 'Samsung Android',
        action: 'login',
      })
    );
    const delRes = await (
      await DELETE(
        makeReq('DELETE', 'http://localhost:3000/api/sessions', {
          userId: userA,
          deviceId: androidId,
          scope: 'single',
        })
      )
    ).json();
    expect(delRes.ok).toBe(true);
    expect(delRes.revokedCount).toBe(1);

    const listRes = await (
      await GET(makeReq('GET', `http://localhost:3000/api/sessions?userId=${userA}`))
    ).json();
    expect(listRes.sessions).toHaveLength(0);
  });
});
