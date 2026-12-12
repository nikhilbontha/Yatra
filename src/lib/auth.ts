/**
 * NIKDHARA 2.0 — Unified Supabase + End-to-End Encrypted User Authentication
 * Uses Supabase Auth as the shared Web + Android APK backend when configured,
 * with local PBKDF2-SHA256 + AES-256-GCM fallback for offline/unit-test use.
 */
import { db } from './db';
import {
  deriveEncryptionKey,
  encryptJson,
  decryptJson,
  EncryptedPayload,
  generateSaltBase64,
  hashPasswordForAuth,
} from './crypto';
import { DEFAULT_USER_ID, migrateLegacyLocalStorageForUser, scopeStorageKey, setActiveUserId } from './user-isolation';
import { generateUUID } from './uuid';
import { getSupabaseClient } from './supabase';
import { isCapacitorNative } from './capacitor-native';

export type IndiaRegionInterest =
  | 'temples'
  | 'mountains'
  | 'beaches'
  | 'deserts'
  | 'wildlife'
  | 'heritage'
  | 'cities'
  | 'adventure';

export interface UserQuestionnaire {
  interests: IndiaRegionInterest[];
  primaryRegion: IndiaRegionInterest;
  preferredStates?: string[];
  travelStyle: 'Solo' | 'Family' | 'Friends' | 'Pilgrimage';
  budgetTier: 'Budget' | 'Balanced' | 'Comfort';
  pace: 'Relaxed' | 'Balanced' | 'Fast-Paced';
  preferredTransport?: ('Train' | 'Flight' | 'Bus' | 'Car' | 'Bike')[];
  preferredStay?: 'Hotel' | 'Dharamshala' | 'Homestay' | 'Resort' | 'Camp';
  preferredDuration?: 'Weekend (2-3 Days)' | 'Short (4-7 Days)' | 'Extended (8-15 Days)' | 'Grand (15+ Days)';
  accessibilityNeeds?: string;
  isPublicProfile?: boolean;
  profileAnswers?: Record<string, string | string[]>;
  completedSteps?: number[];
  completedAt: string;
}

export interface StoredAuthAccount {
  userId: string;
  email: string;
  name: string;
  salt: string;
  passwordHash: string;
  vaultGmail?: string;
  encryptedProfile?: EncryptedPayload;
  questionnaire: UserQuestionnaire;
  requiresEmailVerification?: boolean;
  createdAt: string;
  updatedAt: string;
}

const ACCOUNTS_META_KEY = 'nikdhara_v2_accounts';
const SESSION_USER_KEY = 'nikdhara_v2_session_user';
const REMEMBER_ME_KEY = 'nikdhara_remember_me';

export function getAuthRedirectUrl(): string | undefined {
  if (isCapacitorNative()) {
    return 'com.nikdhara.app://auth-callback';
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return undefined;
}

export function getRememberMePreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(REMEMBER_ME_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setRememberMePreference(remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(REMEMBER_ME_KEY, remember ? 'true' : 'false');
  } catch {}
}

export function syncSessionFromSupabaseUser(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, any>;
} | null): void {
  if (!user) return;
  setActiveUserId(user.id);
  migrateLegacyLocalStorageForUser(user.id);
  const cleanEmail = (user.email || '').trim().toLowerCase();
  const displayName =
    (user.user_metadata?.full_name as string) ||
    (user.user_metadata?.name as string) ||
    (cleanEmail ? cleanEmail.split('@')[0] : 'Pilgrim');
  const avatarUrl = (user.user_metadata?.avatar_url as string) || (user.user_metadata?.picture as string);

  if (typeof window !== 'undefined') {
    try {
      const sessionPayload = { userId: user.id, name: displayName, email: cleanEmail };
      localStorage.setItem(SESSION_USER_KEY, JSON.stringify(sessionPayload));
      if (displayName) localStorage.setItem('yatra_user_name', displayName);
      if (cleanEmail) localStorage.setItem('yatra_user_email', cleanEmail);
      if (avatarUrl && !localStorage.getItem('yatra_user_avatar')) {
        localStorage.setItem('yatra_user_avatar', avatarUrl);
      }
      window.dispatchEvent(new Event('yatra_profile_updated'));
    } catch {}
  }

  const vaultGmail = (user.user_metadata?.vault_gmail as string)?.trim().toLowerCase();
  if (vaultGmail) {
    const supabase = getSupabaseClient();
    if (supabase) {
      Promise.resolve(
        supabase
          .from('user_preferences')
          .upsert(
            {
              user_id: user.id,
              full_name: displayName,
              vault_gmail: vaultGmail,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          )
      ).catch(() => {});
    }
  }
}

let activeCryptoKey: CryptoKey | null = null;

export function getActiveEncryptionKey(): CryptoKey | null {
  return activeCryptoKey;
}

export function suggestNikdharaGmail(name: string): string {
  const clean = (name || 'traveler').toLowerCase().replace(/[^a-z0-9]/g, '') || 'traveler';
  let used = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(ACCOUNTS_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredAuthAccount[];
        used = new Set(
          parsed
            .map((a) => (a.vaultGmail || '').trim().toLowerCase())
            .filter(Boolean)
        );
      }
    } catch {}
  }
  for (let i = 0; i < 20; i++) {
    const num = Math.floor(100 + Math.random() * 900);
    const candidate = `${clean}${num}nikdhara@gmail.com`;
    if (!used.has(candidate)) return candidate;
  }
  return `${clean}${Date.now().toString().slice(-4)}nikdhara@gmail.com`;
}

export async function isVaultGmailInUse(
  vaultGmail: string,
  excludeEmail?: string
): Promise<boolean> {
  const cleanVault = (vaultGmail || '').trim().toLowerCase();
  if (!cleanVault) return false;
  const cleanExclude = (excludeEmail || '').trim().toLowerCase();
  const accounts = await loadAccountsRegistry();
  const localMatch = accounts.some(
    (a) =>
      a.email.trim().toLowerCase() !== cleanExclude &&
      (a.vaultGmail || '').trim().toLowerCase() === cleanVault
  );
  if (localMatch) return true;

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase.rpc('is_vault_gmail_taken', {
        candidate_email: cleanVault,
      });
      if (!error && data === true) {
        return true;
      }
    } catch {}
  }

  return false;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email || '').trim());
}

async function loadAccountsRegistry(): Promise<StoredAuthAccount[]> {
  try {
    const row = await db.meta.get(ACCOUNTS_META_KEY);
    if (Array.isArray(row?.value)) return row.value as StoredAuthAccount[];
  } catch {}
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(ACCOUNTS_META_KEY);
      if (raw) return JSON.parse(raw) as StoredAuthAccount[];
    } catch {}
  }
  return [];
}

async function withTimeout<T>(promise: Promise<T>, ms = 1500): Promise<T | undefined> {
  return Promise.race([
    promise,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms)),
  ]);
}

async function saveAccountsRegistry(accounts: StoredAuthAccount[]): Promise<void> {
  const now = new Date().toISOString();
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ACCOUNTS_META_KEY, JSON.stringify(accounts));
    } catch {}
  }
  try {
    await withTimeout(db.meta.put({ key: ACCOUNTS_META_KEY, value: accounts, updatedAt: now }), 1200);
  } catch {}
}

export async function signUpUser(params: {
  name: string;
  email: string;
  password: string;
  confirmPassword?: string;
  vaultGmail?: string;
  questionnaire: UserQuestionnaire;
}): Promise<StoredAuthAccount> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const cleanVaultGmail = (params.vaultGmail || '').trim().toLowerCase();
  if (!cleanName) throw new Error('Please enter your full name');
  if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address');
  if (cleanVaultGmail && !isValidEmail(cleanVaultGmail)) {
    throw new Error('Please enter a valid Personal Vault Gmail address');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }
  if (params.confirmPassword !== undefined && params.password !== params.confirmPassword) {
    throw new Error('Passwords do not match');
  }

  const accounts = await loadAccountsRegistry();
  if (cleanVaultGmail && (await isVaultGmailInUse(cleanVaultGmail, cleanEmail))) {
    throw new Error(
      'This Personal Vault Gmail is already used by another account. Please create or enter a different Gmail.'
    );
  }

  const supabase = getSupabaseClient();
  let remoteUserId: string | null = null;
  let requiresEmailVerification = false;

  if (supabase) {
    const redirectTo = getAuthRedirectUrl();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        ...(redirectTo ? { emailRedirectTo: redirectTo } : {}),
        data: {
          full_name: cleanName,
          vault_gmail: cleanVaultGmail,
          questionnaire: params.questionnaire,
        },
      },
    });
    if (error) {
      throw new Error(error.message || 'Sign up failed');
    }
    // Supabase returns empty identities when email already exists with confirmation enabled
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists. Please Sign In.');
    }
    remoteUserId = data.user?.id || null;
    requiresEmailVerification = Boolean(
      !data.session && data.user && !data.user.email_confirmed_at && !data.user.confirmed_at
    );
    if (data.session && data.user && cleanVaultGmail) {
      Promise.resolve(
        supabase
          .from('user_preferences')
          .upsert(
            {
              user_id: data.user.id,
              full_name: cleanName,
              vault_gmail: cleanVaultGmail,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          )
      ).catch(() => {});
    }
  }

  if (!supabase && accounts.some((a) => a.email === cleanEmail)) {
    throw new Error('An account with this email already exists. Please Sign In.');
  }

  const userId = remoteUserId || `u_${generateUUID().slice(0, 12)}`;
  const salt = generateSaltBase64();
  const passwordHash = await hashPasswordForAuth(params.password, salt);
  const encKey = await deriveEncryptionKey(params.password, salt);
  const encryptedProfile = await encryptJson(
    {
      name: cleanName,
      email: cleanEmail,
      vaultGmail: cleanVaultGmail,
      questionnaire: params.questionnaire,
    },
    encKey
  );

  const now = new Date().toISOString();
  const account: StoredAuthAccount = {
    userId,
    email: cleanEmail,
    name: cleanName,
    salt,
    passwordHash,
    vaultGmail: cleanVaultGmail || undefined,
    encryptedProfile,
    questionnaire: params.questionnaire,
    requiresEmailVerification,
    createdAt: now,
    updatedAt: now,
  };

  const filtered = accounts.filter((a) => a.email !== cleanEmail);
  await saveAccountsRegistry([...filtered, account]);

  if (!requiresEmailVerification) {
    activeCryptoKey = encKey;
    setActiveUserId(userId);
    await saveActiveQuestionnaire(params.questionnaire, userId);

    persistSessionUser({ userId, name: cleanName, email: cleanEmail });
  }

  return account;
}

export async function signInUser(params: {
  email: string;
  password: string;
}): Promise<StoredAuthAccount> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) throw new Error('Please enter a valid email address');
  if (!params.password) throw new Error('Please enter your password');

  const supabase = getSupabaseClient();
  const accounts = await loadAccountsRegistry();
  let localMatch = accounts.find((a) => a.email === cleanEmail);

  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: params.password,
    });
    if (error) {
      throw new Error(error.message || 'Invalid email or password');
    }
    const supaUser = data.user;
    if (supaUser) {
      const salt = localMatch?.salt || generateSaltBase64();
      const encKey = await deriveEncryptionKey(params.password, salt);
      const qFromMeta = supaUser.user_metadata?.questionnaire as UserQuestionnaire | undefined;
      const questionnaire: UserQuestionnaire = qFromMeta ||
        localMatch?.questionnaire || {
          interests: ['temples'],
          primaryRegion: 'temples',
          travelStyle: 'Family',
          budgetTier: 'Balanced',
          pace: 'Balanced',
          completedAt: new Date().toISOString(),
        };
      const nameFromMeta =
        (supaUser.user_metadata?.full_name as string) ||
        localMatch?.name ||
        cleanEmail.split('@')[0];

      const account: StoredAuthAccount = {
        userId: supaUser.id,
        email: cleanEmail,
        name: nameFromMeta,
        salt,
        passwordHash: await hashPasswordForAuth(params.password, salt),
        vaultGmail:
          (supaUser.user_metadata?.vault_gmail as string) || localMatch?.vaultGmail,
        questionnaire,
        createdAt: supaUser.created_at || localMatch?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const filtered = accounts.filter((a) => a.email !== cleanEmail);
      await saveAccountsRegistry([...filtered, account]);

      activeCryptoKey = encKey;
      setActiveUserId(supaUser.id);
      persistSessionUser({ userId: supaUser.id, name: nameFromMeta, email: cleanEmail });
      await withTimeout(saveActiveQuestionnaire(questionnaire, supaUser.id), 1200);
      return account;
    }
  }

  // Offline / Local-only fallback
  if (!localMatch) {
    throw new Error('Account not found. Please check your email or Sign Up.');
  }

  const candidateHash = await hashPasswordForAuth(params.password, localMatch.salt);
  if (candidateHash !== localMatch.passwordHash) {
    throw new Error('Incorrect password. Please try again.');
  }

  const encKey = await deriveEncryptionKey(params.password, localMatch.salt);
  if (localMatch.encryptedProfile) {
    await decryptJson(localMatch.encryptedProfile, encKey);
  }

  activeCryptoKey = encKey;
  setActiveUserId(localMatch.userId);
  await saveActiveQuestionnaire(localMatch.questionnaire, localMatch.userId);

  persistSessionUser({ userId: localMatch.userId, name: localMatch.name, email: localMatch.email });

  return localMatch;
}

export async function signInWithGoogle(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Google Sign-In requires an active cloud Supabase connection.');
  }
  const redirectTo = getAuthRedirectUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      ...(redirectTo ? { redirectTo } : {}),
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });
  if (error) {
    throw new Error(error.message || 'Could not start Google sign-in');
  }
  if (isCapacitorNative() && data?.url && typeof window !== 'undefined') {
    window.open(data.url, '_system');
  }
}

export async function resendVerificationEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address first');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Email verification requires an active internet & cloud connection.');
  }
  const redirectTo = getAuthRedirectUrl();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) {
    throw new Error(error.message || 'Could not resend verification email');
  }
}

export async function checkVerifiedSession(
  email?: string,
  password?: string
): Promise<StoredAuthAccount | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  let user = sessionData?.session?.user ?? null;

  if (user && (user.email_confirmed_at || user.confirmed_at)) {
    syncSessionFromSupabaseUser(user);
    const cleanEmail = (user.email || '').trim().toLowerCase();
    const nameFromMeta =
      (user.user_metadata?.full_name as string) || cleanEmail.split('@')[0] || 'Pilgrim';
    return {
      userId: user.id,
      email: cleanEmail,
      name: nameFromMeta,
      salt: '',
      passwordHash: '',
      vaultGmail: (user.user_metadata?.vault_gmail as string) || undefined,
      questionnaire: (user.user_metadata?.questionnaire as UserQuestionnaire) || {
        interests: ['temples'],
        primaryRegion: 'temples',
        travelStyle: 'Family',
        budgetTier: 'Balanced',
        pace: 'Balanced',
        completedAt: new Date().toISOString(),
      },
      createdAt: user.created_at || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  // If user verified their email in another tab/device, sign in using the credentials they just registered with
  if (email && password) {
    try {
      return await signInUser({ email, password });
    } catch (err: any) {
      const msg = (err?.message || '').toLowerCase();
      if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
        return null;
      }
      throw err;
    }
  }

  return null;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address first');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Password reset requires an active internet & cloud connection.');
  }
  const redirectTo = getAuthRedirectUrl();
  const { error } = await supabase.auth.resetPasswordForEmail(
    cleanEmail,
    redirectTo ? { redirectTo } : undefined
  );
  if (error) {
    throw new Error(error.message || 'Could not send password reset email');
  }
}

export async function updateUserPassword(newPassword: string, confirmPassword?: string): Promise<void> {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters');
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new Error('Passwords do not match');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Password update requires an active cloud connection.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message || 'Could not update password');
  }
}

export async function signOutUser(): Promise<void> {
  activeCryptoKey = null;
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {}
  }
  setActiveUserId(DEFAULT_USER_ID);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(SESSION_USER_KEY);
      localStorage.removeItem('yatra_user_name');
      localStorage.removeItem('yatra_user_bio');
      localStorage.removeItem('yatra_user_email');
      localStorage.removeItem('yatra_user_avatar');
      localStorage.removeItem('yatra_profile_updated_at');
      sessionStorage?.removeItem(SESSION_USER_KEY);
    } catch {}
  }
}

function persistSessionUser(payload: { userId: string; name: string; email: string }): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(payload);
    if (getRememberMePreference()) {
      localStorage.setItem(SESSION_USER_KEY, serialized);
      sessionStorage?.removeItem(SESSION_USER_KEY);
    } else if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SESSION_USER_KEY, serialized);
      localStorage.removeItem(SESSION_USER_KEY);
    } else {
      localStorage.setItem(SESSION_USER_KEY, serialized);
    }
    localStorage.setItem('yatra_user_name', payload.name);
    localStorage.setItem('yatra_user_email', payload.email);
  } catch {}
}

export function getCurrentSessionUser(): { userId: string; name: string; email: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem(SESSION_USER_KEY) ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSION_USER_KEY) : null);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function deriveQuestionnaireFromProfileAnswers(
  answers: Record<string, string | string[]>,
  prev?: UserQuestionnaire | null
): UserQuestionnaire {
  const dests = Array.isArray(answers.q16_destinations) ? answers.q16_destinations : [];
  const cultural = Array.isArray(answers.q17_cultural) ? answers.q17_cultural : [];
  const activities = Array.isArray(answers.q19_activities) ? answers.q19_activities : [];
  const derivedInterests: IndiaRegionInterest[] = [];
  if (cultural.some((c) => c.includes('Temples')) || typeof answers.q18_spiritual === 'string') {
    derivedInterests.push('temples');
  }
  if (dests.some((d) => d.includes('Mountains'))) derivedInterests.push('mountains');
  if (dests.some((d) => d.includes('Beaches'))) derivedInterests.push('beaches');
  if (dests.some((d) => d.includes('Deserts'))) derivedInterests.push('deserts');
  if (dests.some((d) => d.includes('Forests') || d.includes('Lakes'))) derivedInterests.push('wildlife');
  if (cultural.some((c) => c.includes('Forts') || c.includes('Heritage') || c.includes('Historical'))) {
    derivedInterests.push('heritage');
  }
  if (dests.some((d) => d.includes('Cities'))) derivedInterests.push('cities');
  if (activities.length > 0) derivedInterests.push('adventure');

  const interests: IndiaRegionInterest[] =
    derivedInterests.length > 0 ? derivedInterests : prev?.interests || ['temples'];

  const companions = Array.isArray(answers.q9_companion) ? answers.q9_companion : [];
  let travelStyle: UserQuestionnaire['travelStyle'] = prev?.travelStyle || 'Family';
  if (companions.includes('Solo')) travelStyle = 'Solo';
  else if (companions.includes('With friends')) travelStyle = 'Friends';
  else if (cultural.some((c) => c.includes('Temples'))) travelStyle = 'Pilgrimage';
  else if (companions.includes('With family')) travelStyle = 'Family';

  const expenseStyle = typeof answers.q27_expense_style === 'string' ? answers.q27_expense_style : '';
  let budgetTier: UserQuestionnaire['budgetTier'] = prev?.budgetTier || 'Balanced';
  if (expenseStyle.includes('Strict')) budgetTier = 'Budget';
  else if (expenseStyle.includes('Comfortable') || expenseStyle.includes('Luxury')) budgetTier = 'Comfort';
  else if (expenseStyle.includes('Flexible')) budgetTier = 'Balanced';

  const spots = typeof answers.q44_spots_per_day === 'string' ? answers.q44_spots_per_day : '';
  let pace: UserQuestionnaire['pace'] = prev?.pace || 'Balanced';
  if (spots.includes('1–2')) pace = 'Relaxed';
  else if (spots.includes('5+')) pace = 'Fast-Paced';
  else if (spots.includes('3–4')) pace = 'Balanced';

  const wishlistStates = Array.isArray(answers.q52_wishlist_states)
    ? answers.q52_wishlist_states
    : prev?.preferredStates;

  return {
    ...(prev || {}),
    interests,
    primaryRegion: interests[0] || 'temples',
    preferredStates: wishlistStates,
    travelStyle,
    budgetTier,
    pace,
    profileAnswers: answers,
    completedAt: new Date().toISOString(),
  };
}

export async function saveActiveQuestionnaire(
  q: UserQuestionnaire,
  userId?: string
): Promise<void> {
  const key = scopeStorageKey('nikdhara_questionnaire', userId);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(q));
    } catch {}
  }
  try {
    await withTimeout(db.meta.put({ key, value: q, updatedAt: new Date().toISOString() }), 1200);
  } catch {}
  try {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        supabase.auth.updateUser({ data: { questionnaire: q } }).catch(() => {});
      }
    }
  } catch {}
}

export function getActiveQuestionnaireSync(userId?: string): UserQuestionnaire | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_questionnaire', userId));
    if (!raw) return null;
    return JSON.parse(raw) as UserQuestionnaire;
  } catch {
    return null;
  }
}

export async function enrollMfaTotp(): Promise<{ qrCode?: string; secret?: string; factorId?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Multi-Factor Authentication requires an active cloud connection.');
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) throw new Error(error.message || 'Could not enroll MFA');
  return {
    factorId: data?.id,
    qrCode: data?.totp?.qr_code,
    secret: data?.totp?.secret,
  };
}

export async function verifyMfaTotp(factorId: string, code: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Multi-Factor Authentication requires an active cloud connection.');
  }
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error('Enter a valid 6-digit verification code');
  }
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code: cleanCode,
  });
  if (error) throw new Error(error.message || 'Invalid verification code');
  return true;
}

export async function unenrollMfaFactor(factorId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Multi-Factor Authentication requires an active cloud connection.');
  }
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw new Error(error.message || 'Could not disable MFA');
}

export async function getMfaStatus(): Promise<{ enabled: boolean; factorCount: number; factorId?: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { enabled: false, factorCount: 0 };
  try {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error || !data) return { enabled: false, factorCount: 0 };
    const verified = (data.totp || []).filter((f) => f.status === 'verified');
    return { enabled: verified.length > 0, factorCount: verified.length, factorId: verified[0]?.id };
  } catch {
    return { enabled: false, factorCount: 0 };
  }
}
