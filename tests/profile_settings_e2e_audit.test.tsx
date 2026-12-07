import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { describe, it, expect, beforeEach } from 'vitest';
import { buildZipArchive, crc32 } from '@/lib/zip-export';
import { buildProfileTravelPdfBlob, DEFAULT_PDF_SECTIONS } from '@/lib/profile-pdf-export';
import { DEFAULT_APP_SETTINGS, getAppSettings, saveAppSettings } from '@/lib/app-settings';
import { LANGUAGE_OPTIONS, SupportedLanguage, t } from '@/lib/i18n';
import { encryptJson, decryptJson, deriveEncryptionKey } from '@/lib/crypto';
import { scopeStorageKey } from '@/lib/user-isolation';
import { isValidEmail } from '@/lib/auth';
import {
  GET as getSessions,
  POST as postSession,
  PATCH as patchSession,
  DELETE as deleteSession,
} from '@/app/api/sessions/route';
import { detectClientDeviceInfo, formatRelativeActive } from '@/lib/device-sessions';
import { GET as getSupport, POST as postSupport, PATCH as patchSupport } from '@/app/api/support/route';
import {
  AccountSecuritySubScreen,
  ExportDataSubScreen,
  PersonalInfoSubScreen,
  PrivacyConsentSubScreen,
  TravelPreferencesSubScreen,
} from '@/components/modals/ProfileSubScreens';
import {
  AppSettingsSubScreen,
  ConnectedDevicesSubScreen,
  SupportWorkflowSection,
} from '@/components/modals/ProfileExtendedSubScreens';
import { ProfileModal } from '@/components/modals/ProfileModal';
import { Trip } from '@/types/trip';

const SAMPLE_TRIP: Trip = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'user-audit-1',
  title: 'Kashi Yatra',
  origin: 'Hyderabad',
  destination: 'Varanasi',
  startDate: '2026-12-10',
  endDate: '2026-12-14',
  totalBudget: 25000,
  emergencyReserve: 3000,
  openingCash: 5000,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('NIKDHARA Phase 14 — Profile, Settings, Security, PDF, i18n & Backend E2E Suite', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: () => null,
      length: 0,
    };
  });

  it('1. ZIP Export builder creates a valid PKZIP archive with CRC-32 checksums and expected entries', () => {
    const zipBytes = buildZipArchive([
      { name: 'trip-backup.json', content: JSON.stringify({ trip: SAMPLE_TRIP }) },
      { name: 'expenses.csv', content: 'Date,Title,Category,Amount (INR),Payment\n' },
      { name: 'itinerary.txt', content: 'Day 1: Varanasi Arrival' },
      { name: 'README.txt', content: 'NIKDHARA Travel Data Archive' },
    ]);
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    const eocdOffset = zipBytes.length - 22;
    expect(zipBytes[eocdOffset]).toBe(0x50);
    expect(zipBytes[eocdOffset + 1]).toBe(0x4b);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('2. Real PDF Export generates a valid %PDF-1.4 document with selectable sections and private-media opt-in guard', async () => {
    const blob = buildProfileTravelPdfBlob({
      userName: 'Karthik Raman',
      userEmail: 'karthik@nikdhara.in',
      userBio: 'Pilgrim Explorer',
      trips: [SAMPLE_TRIP],
      activeTrip: SAMPLE_TRIP,
      days: [],
      transportLegs: [],
      stays: [],
      expenses: [],
      places: [],
      notes: [
        {
          id: 'n-private',
          tripId: SAMPLE_TRIP.id,
          date: '2026-12-10',
          category: 'General',
          title: 'Private Vault Photo',
          content: 'Secret private memory text',
          mediaDataUrl: 'data:image/jpeg;base64,ABC',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        },
      ],
      savedDestinations: ['Varanasi'],
      sections: { ...DEFAULT_PDF_SECTIONS, memories: true, includePrivateMediaMeta: false },
    });

    expect(blob.type).toBe('application/pdf');
    const text = await blob.text();
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.endsWith('%%EOF')).toBe(true);
    expect(text).toContain('Kashi Yatra');
    expect(text).not.toContain('Secret private memory text');
  });

  it('3. App Settings persist per userId with Indian defaults, and all 9 languages translate shared keys', async () => {
    expect(DEFAULT_APP_SETTINGS.currency).toBe('INR');
    expect(DEFAULT_APP_SETTINGS.distanceUnit).toBe('km');
    expect(DEFAULT_APP_SETTINGS.temperatureUnit).toBe('C');
    expect(DEFAULT_APP_SETTINGS.dateFormat).toBe('DD/MM/YYYY');

    await saveAppSettings(
      { ...DEFAULT_APP_SETTINGS, currency: 'USD', distanceUnit: 'mi', temperatureUnit: 'F' },
      'user-settings-1'
    );
    expect(getAppSettings('user-settings-1').currency).toBe('USD');
    expect(getAppSettings('user-settings-2').currency).toBe('INR');

    expect(LANGUAGE_OPTIONS.length).toBe(9);
    for (const opt of LANGUAGE_OPTIONS) {
      const label = t('profileSettings', opt.code as SupportedLanguage);
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it('4. Backend /api/sessions and /api/support persist records, isolate by userId, and support revocation & replies', async () => {
    const uid = `audit-user-${Date.now()}`;
    const postSessReq = new NextRequest('http://localhost:3000/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ userId: uid, deviceId: 'dev-1', deviceName: 'Chrome on Windows', browser: 'Chrome', os: 'Windows' }),
    });
    const postSessRes = await postSession(postSessReq);
    expect(postSessRes.status).toBe(200);

    const getSessRes = await getSessions(
      new NextRequest(`http://localhost:3000/api/sessions?userId=${uid}&currentDeviceId=dev-1`)
    );
    const sessData = await getSessRes.json();
    expect(sessData.sessions.length).toBe(1);
    expect(sessData.sessions[0].isCurrent).toBe(true);

    const delSessRes = await deleteSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'DELETE',
        body: JSON.stringify({ userId: uid, deviceId: 'dev-1', scope: 'single' }),
      })
    );
    expect(delSessRes.status).toBe(200);

    const postTicketRes = await postSupport(
      new NextRequest('http://localhost:3000/api/support', {
        method: 'POST',
        body: JSON.stringify({ userId: uid, userEmail: 'audit@nikdhara.in', category: 'Sync & Cloud', description: 'Test ticket persistence' }),
      })
    );
    expect(postTicketRes.status).toBe(201);
    const createdTicket = (await postTicketRes.json()).ticket;
    expect(createdTicket.id.startsWith('TKT-')).toBe(true);

    const patchTicketRes = await patchSupport(
      new NextRequest('http://localhost:3000/api/support', {
        method: 'PATCH',
        body: JSON.stringify({ userId: uid, ticketId: createdTicket.id, replyMessage: 'Follow-up note', status: 'resolved' }),
      })
    );
    expect(patchTicketRes.status).toBe(200);

    const getTicketRes = await getSupport(new NextRequest(`http://localhost:3000/api/support?userId=${uid}`));
    const listData = await getTicketRes.json();
    expect(listData.tickets[0].status).toBe('resolved');
    expect(listData.tickets[0].replies.length).toBe(2);
  });

  it('5. ProfileModal & all sub-screens render Phase 14 controls cleanly with accessible attributes', () => {
    const modalHtml = renderToStaticMarkup(<ProfileModal isOpen={true} onClose={() => {}} trip={SAMPLE_TRIP} />);
    expect(modalHtml).toContain('id="profile-language-select"');
    expect(modalHtml).toContain('role="switch"');

    const accountHtml = renderToStaticMarkup(
      <AccountSecuritySubScreen userId="u1" userEmail="a@b.com" onEmailUpdated={() => {}} onSignOutCurrent={() => {}} showToast={() => {}} />
    );
    expect(accountHtml).toContain('Sign Out Current Device');

    const privacyHtml = renderToStaticMarkup(<PrivacyConsentSubScreen userId="u1" showToast={() => {}} />);
    expect(privacyHtml).toContain('Blocked Accounts');
    expect(privacyHtml).toContain('Analytics &amp; Data-Processing Consent');

    const devicesHtml = renderToStaticMarkup(
      <ConnectedDevicesSubScreen userId="u1" onManageAccount={() => {}} showToast={() => {}} />
    );
    expect(devicesHtml).toContain('Sign Out All Other Devices');
    expect(devicesHtml).toContain('Account Secure');

    const settingsHtml = renderToStaticMarkup(<AppSettingsSubScreen userId="u1" showToast={() => {}} />);
    expect(settingsHtml).toContain('id="setting-currency"');
    expect(settingsHtml).toContain('id="setting-temp"');

    const exportHtml = renderToStaticMarkup(<ExportDataSubScreen trip={SAMPLE_TRIP} showToast={() => {}} />);
    expect(exportHtml).toContain('Download Travel Report (PDF)');
    expect(exportHtml).toContain('Export Complete Archive (ZIP)');

    const supportHtml = renderToStaticMarkup(
      <SupportWorkflowSection userId="u1" userEmail="a@b.com" showToast={() => {}} />
    );
    expect(supportHtml).toContain('id="support-category"');
    expect(supportHtml).toContain('Submit Support Request');

    const personalHtml = renderToStaticMarkup(
      <PersonalInfoSubScreen userId="u1" initialName="Test" initialBio="Bio" hasCustomAvatar={false} onChangeAvatar={() => {}} onRemoveAvatar={() => {}} onSaved={() => {}} onCancel={() => {}} showToast={() => {}} />
    );
    expect(personalHtml).toContain('>Cancel<');

    const prefsHtml = renderToStaticMarkup(
      <TravelPreferencesSubScreen userId="u1" onOpenQuestionnaire={() => {}} showToast={() => {}} />
    );
    expect(prefsHtml).toContain('>Reset<');
  });

  it('6. Multi-account isolation & AES-256-GCM encryption reject wrong keys', async () => {
    const userIds = ['acct-1', 'acct-2', 'acct-3', 'acct-4', 'acct-5'];
    expect(new Set(userIds.map((id) => scopeStorageKey('nikdhara_app_settings', id))).size).toBe(5);
    const keyA = await deriveEncryptionKey('passphrase-A', 'acct-1');
    const keyB = await deriveEncryptionKey('passphrase-B', 'acct-2');
    const encrypted = await encryptJson({ secret: 'Private Kashi Document' }, keyA);
    await expect(decryptJson(encrypted, keyB)).rejects.toThrow();
    expect(isValidEmail('valid@nikdhara.in')).toBe(true);
    expect(isValidEmail('bad')).toBe(false);
  });

  it('7. Connected Devices supports multi-device registration, rename, trust, revocation (401), revoke-others, and 3-account isolation', async () => {
    const uidA = `dev-user-a-${Date.now()}`;
    const uidB = `dev-user-b-${Date.now()}`;
    const uidC = `dev-user-c-${Date.now()}`;

    // Register 3 devices for User A (Android Phone, Windows Laptop, Android Tablet)
    const r1 = await postSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          userId: uidA,
          deviceId: 'dev-android',
          deviceName: 'Samsung Galaxy',
          deviceCategory: 'Android Phone',
          browser: 'NIKDHARA Android App',
          os: 'Android',
          appVersion: 'Android APK v2.0',
        }),
      })
    );
    expect((await r1.json()).isNewDevice).toBe(true);

    await postSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          userId: uidA,
          deviceId: 'dev-laptop',
          deviceName: 'HP Laptop',
          deviceCategory: 'Windows Laptop',
          browser: 'Chrome',
          os: 'Windows',
        }),
      })
    );
    await postSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          userId: uidA,
          deviceId: 'dev-tablet',
          deviceName: 'Android Tablet',
          deviceCategory: 'Android Tablet',
          browser: 'Chrome',
          os: 'Android',
        }),
      })
    );

    // Register 1 device for User B
    await postSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          userId: uidB,
          deviceId: 'dev-b1',
          deviceName: 'User B Phone',
          deviceCategory: 'iPhone',
          browser: 'Safari',
          os: 'iOS',
        }),
      })
    );

    // Rename & Trust HP Laptop
    const renameRes = await patchSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'PATCH',
        body: JSON.stringify({ userId: uidA, deviceId: 'dev-laptop', deviceName: 'My Personal Laptop', isTrusted: true }),
      })
    );
    expect(renameRes.status).toBe(200);

    // Invalid empty rename rejected (400)
    const badRename = await patchSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'PATCH',
        body: JSON.stringify({ userId: uidA, deviceId: 'dev-laptop', deviceName: '   ' }),
      })
    );
    expect(badRename.status).toBe(400);

    // Cross-account isolation: User B cannot rename or revoke User A's device, User C sees 0
    const crossRename = await patchSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'PATCH',
        body: JSON.stringify({ userId: uidB, deviceId: 'dev-laptop', deviceName: 'Hacked' }),
      })
    );
    expect(crossRename.status).toBe(404);

    const userCList = await (
      await getSessions(new NextRequest(`http://localhost:3000/api/sessions?userId=${uidC}`))
    ).json();
    expect(userCList.sessions.length).toBe(0);

    // Individual revocation of dev-tablet -> subsequent POST returns 401 revoked
    const singleDel = await deleteSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'DELETE',
        body: JSON.stringify({ userId: uidA, deviceId: 'dev-tablet', scope: 'single' }),
      })
    );
    expect(singleDel.status).toBe(200);

    const revokedAttempt = await postSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'POST',
        body: JSON.stringify({ userId: uidA, deviceId: 'dev-tablet' }),
      })
    );
    expect(revokedAttempt.status).toBe(401);

    // Revoke all other devices keeping dev-laptop active
    const othersDel = await deleteSession(
      new NextRequest('http://localhost:3000/api/sessions', {
        method: 'DELETE',
        body: JSON.stringify({ userId: uidA, scope: 'others', currentDeviceId: 'dev-laptop' }),
      })
    );
    expect((await othersDel.json()).revokedCount).toBe(1);

    const finalList = await (
      await getSessions(
        new NextRequest(`http://localhost:3000/api/sessions?userId=${uidA}&currentDeviceId=dev-laptop`)
      )
    ).json();
    expect(finalList.sessions.length).toBe(1);
    expect(finalList.sessions[0].deviceName).toBe('My Personal Laptop');
    expect(finalList.sessions[0].isTrusted).toBe(true);
    expect(finalList.events.length).toBeGreaterThanOrEqual(4);

    // Client helper sanity
    const clientInfo = detectClientDeviceInfo();
    expect(clientInfo.deviceId.length).toBeGreaterThan(0);
    expect(formatRelativeActive(new Date().toISOString())).toBe('Active now');
  });
});
