import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import { ProfileModal } from '@/components/modals/ProfileModal';
import {
  AccountSecuritySubScreen,
  BackupsSubScreen,
  ExportDataSubScreen,
  HelpAndAboutSubScreen,
  PersonalInfoSubScreen,
  PrivacyConsentSubScreen,
  TravelPreferencesSubScreen,
} from '@/components/modals/ProfileSubScreens';
import { TAMIL_NADU_2026_TRIP } from '@/lib/tamil-nadu-2026-seed';

describe('NIKDHARA V2.0 — Complete Profile Page & Security Integration', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as any).window = globalThis;
  });

  it('1. Shows Verified badge ONLY when email is genuinely confirmed', () => {
    const unverifiedHtml = renderToStaticMarkup(
      <ProfileModal
        isOpen={true}
        onClose={() => {}}
        trip={TAMIL_NADU_2026_TRIP}
        cloudUser={{ id: 'u1', email: 'test@example.com' }}
      />
    );
    expect(unverifiedHtml).not.toContain('aria-label="Verified Account"');

    const verifiedHtml = renderToStaticMarkup(
      <ProfileModal
        isOpen={true}
        onClose={() => {}}
        trip={TAMIL_NADU_2026_TRIP}
        cloudUser={{
          id: 'u1',
          email: 'test@example.com',
          email_confirmed_at: '2026-12-04T10:00:00Z',
        }}
      />
    );
    expect(verifiedHtml).toContain('aria-label="Verified Account"');
  });

  it('2. Renders all Profile sections, Storage & Sync Status, Help, About, and Sign Out', () => {
    const html = renderToStaticMarkup(
      <ProfileModal
        isOpen={true}
        onClose={() => {}}
        trip={TAMIL_NADU_2026_TRIP}
        cloudUser={{ id: 'u1', email: 'test@example.com', email_confirmed_at: '2026-12-04T10:00:00Z' }}
        isCloudConnected={true}
      />
    );
    expect(html).toContain('MY TRAVEL PROFILE');
    expect(html).toContain('Personal Information');
    expect(html).toContain('Travel Profile Questionnaire');
    expect(html).toContain('My Travel Preferences');
    expect(html).toContain('ACCOUNT &amp; SECURITY');
    expect(html).toContain('Account &amp; Login');
    expect(html).toContain('Privacy &amp; Security');
    expect(html).toContain('Connected Devices');
    expect(html).toContain('CLOUD &amp; DATA MANAGEMENT');
    expect(html).toContain('Drive Vault &amp; Cloud Storage');
    expect(html).toContain('Backups &amp; Restore');
    expect(html).toContain('Export My Data (PDF, CSV, ZIP)');
    expect(html).toContain('Sync Settings');
    expect(html).toContain('Offline Access');
    expect(html).toContain('APP PREFERENCES');
    expect(html).toContain('Notification Preferences');
    expect(html).toContain('Language &amp; Region');
    expect(html).toContain('Storage &amp; Sync Status');
    expect(html).toContain('Local IndexedDB (Est.)');
    expect(html).toContain('Help &amp; Support');
    expect(html).toContain('About NIKDHARA');
    expect(html).toContain('Sign Out');
  });

  it('3. Renders all Profile sub-screens cleanly', () => {
    const noop = () => {};
    const pHtml = renderToStaticMarkup(
      <PersonalInfoSubScreen
        initialName="Test Pilgrim"
        initialBio="Explorer"
        hasCustomAvatar={true}
        onChangeAvatar={noop}
        onRemoveAvatar={noop}
        onSaved={noop}
        showToast={noop}
      />
    );
    expect(pHtml).toContain('Personal Information');
    expect(pHtml).toContain('Remove');

    const prefHtml = renderToStaticMarkup(
      <TravelPreferencesSubScreen onOpenQuestionnaire={noop} showToast={noop} />
    );
    expect(prefHtml).toContain('Save Travel Preferences');

    const secHtml = renderToStaticMarkup(
      <AccountSecuritySubScreen userEmail="test@example.com" onEmailUpdated={noop} showToast={noop} />
    );
    expect(secHtml).toContain('Request Account Deletion');
    expect(secHtml).toContain('Sign Out From All Other Devices');

    const privHtml = renderToStaticMarkup(<PrivacyConsentSubScreen showToast={noop} />);
    expect(privHtml).toContain('2FA / Authenticator App');

    const bkHtml = renderToStaticMarkup(
      <BackupsSubScreen trip={TAMIL_NADU_2026_TRIP} onTriggerRestoreFile={noop} showToast={noop} />
    );
    expect(bkHtml).toContain('Create Versioned Backup');

    const expHtml = renderToStaticMarkup(
      <ExportDataSubScreen trip={TAMIL_NADU_2026_TRIP} showToast={noop} />
    );
    expect(expHtml).toContain('Export Trip Expenses (CSV)');
    expect(expHtml).toContain('Download Travel Report (PDF)');

    const helpHtml = renderToStaticMarkup(<HelpAndAboutSubScreen mode="help" showToast={noop} />);
    expect(helpHtml).toContain('Report a Problem or Feedback');

    const aboutHtml = renderToStaticMarkup(<HelpAndAboutSubScreen mode="about" showToast={noop} />);
    expect(aboutHtml).toContain('The Journey Through Every Landscape of Bharat');
  });
});
