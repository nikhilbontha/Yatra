import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { safeParseJson } from '@/lib/safe-json';
import { GET, POST, PATCH, DELETE } from '@/app/api/sessions/route';

describe('Phase 3 — Connected Devices & HTML-Safe JSON Verification', () => {
  it('1. safeParseJson returns null for HTML responses instead of throwing Unexpected token <', async () => {
    const htmlRes = new Response('<!DOCTYPE html><html><body>404</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
    const parsed = await safeParseJson(htmlRes);
    expect(parsed).toBeNull();

    const jsonRes = new Response(JSON.stringify({ ok: true, count: 2 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
    const parsedJson = await safeParseJson<{ ok: boolean; count: number }>(jsonRes);
    expect(parsedJson).toEqual({ ok: true, count: 2 });
  });

  it('2. /api/sessions returns proper JSON and status codes for unauthenticated/invalid requests', async () => {
    const missingUserRes = await GET(new NextRequest('http://localhost:3000/api/sessions'));
    expect(missingUserRes.status).toBe(400);
    const errJson = await missingUserRes.json();
    expect(errJson.error).toBe('userId is required');
  });

  it('3. /api/sessions registers, renames, trusts, and revokes real device sessions', async () => {
    const uid = `phase3-user-${Date.now()}`;
    const reg = await POST(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          userId: uid,
          deviceId: 'dev-chrome-1',
          deviceName: 'Chrome on Windows',
          browser: 'Chrome',
          os: 'Windows 11',
        }),
      })
    );
    expect(reg.status).toBe(200);

    const rename = await PATCH(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'PATCH',
        body: JSON.stringify({
          userId: uid,
          deviceId: 'dev-chrome-1',
          deviceName: 'Work Laptop',
          isTrusted: true,
        }),
      })
    );
    expect(rename.status).toBe(200);
    const renameData = await rename.json();
    expect(renameData.device.deviceName).toBe('Work Laptop');
    expect(renameData.device.isTrusted).toBe(true);

    const del = await DELETE(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'DELETE',
        body: JSON.stringify({
          userId: uid,
          deviceId: 'dev-chrome-1',
          scope: 'single',
        }),
      })
    );
    expect(del.status).toBe(200);

    const afterRevoke = await POST(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ userId: uid, deviceId: 'dev-chrome-1' }),
      })
    );
    expect(afterRevoke.status).toBe(401);
  });
});
