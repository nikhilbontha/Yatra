import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  signUpUser,
  signInUser,
  signOutUser,
  sendPasswordReset,
  suggestNikdharaGmail,
  getActiveEncryptionKey,
  getRememberMePreference,
  setRememberMePreference,
  signInWithGoogle,
  isVaultGmailInUse,
  deriveQuestionnaireFromProfileAnswers,
  checkVerifiedSession,
} from '@/lib/auth';
import { AuthView } from '@/components/views/AuthView';
import { TravelQuestionnaireView } from '@/components/views/TravelQuestionnaireView';
import { TRAVEL_QUESTIONNAIRE_SECTIONS } from '@/data/travel-questionnaire';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import { TAMIL_NADU_2026_TRIP } from '@/lib/tamil-nadu-2026-seed';
import { DEFAULT_USER_ID, getActiveUserId, setActiveUserId } from '@/lib/user-isolation';

describe('NIKDHARA 2.0 — Phase 2: Encrypted Auth & Onboarding Questionnaire', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as any).window = globalThis;
    signOutUser();
    setActiveUserId(DEFAULT_USER_ID);
  });

  it('1. Sign Up derives AES-256-GCM key, hashes password, and saves region questionnaire', async () => {
    const gmail = suggestNikdharaGmail('Aarav Sharma');
    expect(gmail).toMatch(/^aaravsharma\d{3}nikdhara@gmail\.com$/);

    const acc = await signUpUser({
      name: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'SecretPass!2026',
      confirmPassword: 'SecretPass!2026',
      vaultGmail: gmail,
      questionnaire: {
        interests: ['mountains', 'beaches'],
        primaryRegion: 'mountains',
        travelStyle: 'Friends',
        budgetTier: 'Balanced',
        pace: 'Fast-Paced',
        completedAt: '2026-12-04T10:30:00Z',
      },
    });

    await expect(
      signUpUser({
        name: 'Aarav Sharma',
        email: 'aarav2@example.com',
        password: 'SecretPass!2026',
        confirmPassword: 'DifferentPass!999',
        questionnaire: acc.questionnaire,
      })
    ).rejects.toThrow('Passwords do not match');

    await expect(sendPasswordReset('invalid-email')).rejects.toThrow();

    expect(acc.userId).toMatch(/^u_/);
    expect(acc.passwordHash).not.toContain('SecretPass');
    expect(acc.encryptedProfile?.ciphertext).toBeTruthy();
    expect(getActiveUserId()).toBe(acc.userId);
    expect(getActiveEncryptionKey()).not.toBeNull();

    // Sign out & Sign back in
    signOutUser();
    expect(getActiveUserId()).toBe(DEFAULT_USER_ID);
    expect(getActiveEncryptionKey()).toBeNull();

    await expect(signInUser({ email: 'aarav@example.com', password: 'WrongPassword' })).rejects.toThrow();

    const signedIn = await signInUser({ email: 'aarav@example.com', password: 'SecretPass!2026' });
    expect(signedIn.userId).toBe(acc.userId);
    expect(signedIn.questionnaire.primaryRegion).toBe('mountains');
    expect(getActiveUserId()).toBe(acc.userId);
  });

  it('2. AuthView renders Sign In, Sign Up, and v1.0 Personal Data option', () => {
    const html = renderToStaticMarkup(
      <AuthView onAuthenticated={() => {}} onContinuePersonalV1={() => {}} />
    );
    expect(html).toContain('NIKDHARA 2.0');
    expect(html).toContain('Sign In Securely');
    expect(html).toContain('Forgot Password?');
    expect(html).toContain('Continue with Existing v1.0 Personal Data');
  });

  it('3. MyTripsLandingView renders top-right Profile Icon to open Sign In / Sign Up', () => {
    const html = renderToStaticMarkup(
      <MyTripsLandingView
        trips={[TAMIL_NADU_2026_TRIP]}
        activeTripId={TAMIL_NADU_2026_TRIP.id}
        onSelectTrip={() => {}}
        onOpenCreateTrip={() => {}}
        onOpenTripHistory={() => {}}
        onOpenTripOverview={() => {}}
      />
    );
    expect(html).toContain('aria-label="Profile Sign In or Sign Up"');
  });

  it('4. Page 01 AuthView renders Google Sign-In, Remember me, Sign Up, Verify, and Recovery modes', async () => {
    setRememberMePreference(false);
    expect(getRememberMePreference()).toBe(false);
    setRememberMePreference(true);
    expect(getRememberMePreference()).toBe(true);

    const loginHtml = renderToStaticMarkup(
      <AuthView initialMode="signin" onAuthenticated={() => {}} />
    );
    expect(loginHtml).toContain('Continue with Google');
    expect(loginHtml).toContain('Remember me');
    expect(loginHtml).toContain('THE JOURNEY THROUGH EVERY LANDSCAPE OF BHARAT');

    const signupHtml = renderToStaticMarkup(
      <AuthView initialMode="signup" onAuthenticated={() => {}} />
    );
    expect(signupHtml).toContain('Create Your Account');
    expect(signupHtml).toContain('Terms of Service');
    expect(signupHtml).toContain('Privacy Policy');

    const verifyHtml = renderToStaticMarkup(
      <AuthView initialMode="verify" onAuthenticated={() => {}} />
    );
    expect(verifyHtml).toContain('Verify Your Email');
    expect(verifyHtml).toContain('Resend Verification Email');

    const recoveryHtml = renderToStaticMarkup(
      <AuthView initialMode="recovery" onAuthenticated={() => {}} />
    );
    expect(recoveryHtml).toContain('Set New Password');

    await expect(signInWithGoogle()).rejects.toThrow(/cloud Supabase connection/i);
  });

  it('5. Enforces unique Personal Vault Gmail per user and rejects duplicates', async () => {
    const q = {
      interests: ['temples'] as const,
      primaryRegion: 'temples' as const,
      travelStyle: 'Family' as const,
      budgetTier: 'Balanced' as const,
      pace: 'Balanced' as const,
      completedAt: '2026-12-04T10:30:00Z',
    };

    await signUpUser({
      name: 'User One',
      email: 'user1@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      vaultGmail: 'shared101nikdhara@gmail.com',
      questionnaire: { ...q, interests: ['temples'] },
    });

    expect(await isVaultGmailInUse('SHARED101nikdhara@gmail.com', 'user2@example.com')).toBe(true);
    expect(await isVaultGmailInUse('fresh202nikdhara@gmail.com', 'user2@example.com')).toBe(false);

    await expect(
      signUpUser({
        name: 'User Two',
        email: 'user2@example.com',
        password: 'Password123',
        confirmPassword: 'Password123',
        vaultGmail: '  SHARED101nikdhara@gmail.com ',
        questionnaire: { ...q, interests: ['temples'] },
      })
    ).rejects.toThrow(/already used by another account/i);
  });

  it('6. 8-step TravelQuestionnaireView renders 58 questions across 8 sections with multi-select and skip', () => {
    expect(TRAVEL_QUESTIONNAIRE_SECTIONS).toHaveLength(8);
    const totalQuestions = TRAVEL_QUESTIONNAIRE_SECTIONS.reduce(
      (sum, sec) => sum + sec.questions.length,
      0
    );
    expect(totalQuestions).toBe(58);

    const html = renderToStaticMarkup(
      <TravelQuestionnaireView userName="Nikhil Bontha" onComplete={() => {}} onSkip={() => {}} />
    );
    expect(html).toContain('Step 1 of 8');
    expect(html).toContain('Travel Identity');
    expect(html).toContain('Select all that apply');
    expect(html).toContain('Prefer not to say');
    expect(html).toContain('Skip');

    const derived = deriveQuestionnaireFromProfileAnswers({
      q9_companion: ['Solo', 'With friends'],
      q16_destinations: ['Mountains and hill stations', 'Beaches and islands'],
      q27_expense_style: 'Strict budget',
      q44_spots_per_day: '5+ places (packed)',
      q52_wishlist_states: ['Ladakh', 'Uttarakhand'],
    });
    expect(derived.interests).toContain('mountains');
    expect(derived.interests).toContain('beaches');
    expect(derived.travelStyle).toBe('Solo');
    expect(derived.budgetTier).toBe('Budget');
    expect(derived.pace).toBe('Fast-Paced');
    expect(derived.preferredStates).toEqual(['Ladakh', 'Uttarakhand']);
  });

  it('7. checkVerifiedSession returns null when unconfirmed and signs in once email is verified', async () => {
    const fakeClient: any = {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        signInWithPassword: async ({ email }: { email: string }) => {
          if (email === 'pending@example.com') {
            return { data: { user: null, session: null }, error: { message: 'Email not confirmed' } };
          }
          return {
            data: {
              user: {
                id: 'supa-user-123',
                email,
                email_confirmed_at: '2026-12-04T12:00:00Z',
                user_metadata: { full_name: 'Verified Pilgrim' },
              },
              session: { access_token: 'tok' },
            },
            error: null,
          };
        },
        signOut: async () => ({ error: null }),
      },
      from: () => ({ upsert: async () => ({ error: null }) }),
    };

    (globalThis as any).__yatra_supabase_client__ = fakeClient;
    (globalThis as any).__yatra_supabase_url__ = 'https://example.supabase.co';
    (globalThis as any).__yatra_supabase_key__ = 'public-anon-key-1234567890';
    (globalThis as any).localStorage.setItem('yatra_supabase_url', 'https://example.supabase.co');
    (globalThis as any).localStorage.setItem('yatra_supabase_key', 'public-anon-key-1234567890');

    const unconfirmed = await checkVerifiedSession('pending@example.com', 'Pass1234');
    expect(unconfirmed).toBeNull();

    const confirmed = await checkVerifiedSession('verified@example.com', 'Pass1234');
    expect(confirmed).not.toBeNull();
    expect(confirmed?.userId).toBe('supa-user-123');
    expect(confirmed?.name).toBe('Verified Pilgrim');

    (globalThis as any).__yatra_supabase_client__ = null;
  });
});
