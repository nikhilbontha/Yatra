import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { createSupabaseAdminClient, createSupabaseUserClient } from './server-auth';

export interface GoogleOAuthConfigStatus {
  configured: boolean;
  enabled: boolean;
  encryptionConfigured: boolean;
  missingKeys: string[];
  redirectUri: string;
}

export interface StoredGoogleDriveSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope: string;
  email: string;
  connectedAt: string;
  lastSyncAt?: string;
  userId: string;
}

interface EncryptedSessionEnvelope {
  v: 2;
  userId: string;
  email: string;
  connectedAt: string;
  lastSyncAt?: string;
  expiresAt: number;
  scope: string;
  iv: string;
  authTag: string;
  ciphertext: string; // JSON of { accessToken, refreshToken }
}

export interface DriveFileRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  md5Checksum?: string;
  sha256Checksum?: string;
  parents?: string[];
  webViewLink?: string;
  modifiedTime?: string;
  alreadyExists?: boolean;
  appProperties?: Record<string, string>;
}

export interface DriveQuotaInfo {
  limit: number;
  usage: number;
  usageInDrive: number;
}

export interface DriveFileBreakdown {
  photosBytes: number;
  photosCount: number;
  videosBytes: number;
  videosCount: number;
  archivesBytes: number;
  archivesCount: number;
  otherNikdharaBytes: number;
  otherNikdharaCount: number;
  totalNikdharaBytes: number;
}

export interface VaultMediaInventoryItem {
  filename: string;
  sizeBytes: number;
  mimeType: string;
  sha256: string;
  isDuplicate: boolean;
  duplicateOf?: string;
  modifiedAt: string;
}

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
];

const SESSIONS_DIR =
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join(os.tmpdir(), 'yatra-gdrive-sessions')
    : path.join(process.cwd(), '.yatra-gdrive-sessions');
const MEDIA_VAULT_DIR = path.join(process.cwd(), '.yatra-media-vault');
const DRIVE_FOLDER_CACHE = new Map<string, string>();
const DRIVE_FOLDER_INFLIGHT = new Map<string, Promise<string>>();

export function getGoogleOAuthConfig(requestOrigin?: string): GoogleOAuthConfigStatus {
  const enabled = process.env.GOOGLE_DRIVE_BACKUP_ENABLED !== 'false';
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const encKey = process.env.GOOGLE_OAUTH_ENCRYPTION_KEY?.trim() || '';
  const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim() || '';
  const envRedirect = process.env.GOOGLE_REDIRECT_URI?.trim() || '';
  const cleanOrigin =
    requestOrigin && !requestOrigin.includes('localhost') && !requestOrigin.includes('127.0.0.1')
      ? requestOrigin.replace(/\/+$/, '')
      : '';
  const isProdRuntime = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  const inferredRedirectUri = cleanOrigin
    ? `${cleanOrigin}/api/gdrive/callback`
    : vercelProdHost
      ? `https://${vercelProdHost.replace(/^https?:\/\//, '')}/api/gdrive/callback`
      : isProdRuntime
        ? 'https://nikdhara.vercel.app/api/gdrive/callback'
        : 'http://localhost:3000/api/gdrive/callback';
  const redirectUri =
    envRedirect && !(isProdRuntime && envRedirect.includes('localhost'))
      ? envRedirect
      : inferredRedirectUri;

  const missingKeys: string[] = [];
  if (!clientId) missingKeys.push('GOOGLE_CLIENT_ID');
  if (!clientSecret) missingKeys.push('GOOGLE_CLIENT_SECRET');
  if (isProdRuntime && !encKey) missingKeys.push('GOOGLE_OAUTH_ENCRYPTION_KEY');
  if (isProdRuntime && !(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())) {
    missingKeys.push('SUPABASE_SERVICE_ROLE_KEY');
  }

  return {
    configured: enabled && missingKeys.length === 0,
    enabled,
    encryptionConfigured: Boolean(encKey || clientSecret),
    missingKeys,
    redirectUri,
  };
}

function getServerTokenAesKey(): Buffer {
  const raw = process.env.GOOGLE_OAUTH_ENCRYPTION_KEY?.trim() || '';
  if (raw) {
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  const secretSeed = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  if (secretSeed) {
    return crypto
      .createHash('sha256')
      .update(`nikdhara-token-key:${secretSeed}`, 'utf8')
      .digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('GOOGLE_OAUTH_ENCRYPTION_KEY or GOOGLE_CLIENT_SECRET must be set in production.');
  }
  const devSeed = `nikdhara-dev:${process.cwd()}`;
  return crypto.createHash('sha256').update(devSeed, 'utf8').digest();
}

export function encryptServerTokens(tokens: {
  accessToken: string;
  refreshToken?: string;
}): { iv: string; authTag: string; ciphertext: string } {
  const key = getServerTokenAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = JSON.stringify(tokens);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptServerTokens(envelope: {
  iv: string;
  authTag: string;
  ciphertext: string;
}): { accessToken: string; refreshToken?: string } {
  const key = getServerTokenAesKey();
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(decrypted) as { accessToken: string; refreshToken?: string };
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export interface OAuthStateRecord {
  state: string;
  userId: string;
  codeVerifier: string;
  platform: 'web' | 'android';
  redirectUri: string;
  expiresAt: string;
  consumedAt?: string;
}

const DEV_OAUTH_STATES_FILE = path.join(SESSIONS_DIR, '_oauth_states.json');

export async function storeOAuthStateTransaction(params: {
  state: string;
  userId: string;
  codeVerifier: string;
  platform: 'web' | 'android';
  redirectUri: string;
  ttlMs?: number;
}): Promise<void> {
  const ttlMs = params.ttlMs ?? 10 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const sealedVerifier = encryptServerTokens({
    accessToken: params.codeVerifier,
    refreshToken: params.state,
  });

  const admin = createSupabaseAdminClient();
  if (admin) {
    const { error } = await admin.from('gdrive_oauth_states').insert({
      state: params.state,
      user_id: params.userId,
      encrypted_code_verifier: sealedVerifier.ciphertext,
      verifier_iv: sealedVerifier.iv,
      verifier_auth_tag: sealedVerifier.authTag,
      platform: params.platform,
      redirect_uri: params.redirectUri,
      expires_at: expiresAt,
    });
    if (error) {
      throw new Error(`Failed to persist OAuth state transaction: ${error.message}`);
    }
    return;
  }

  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error(
      'Persistent OAuth state storage unavailable: configure SUPABASE_SERVICE_ROLE_KEY and apply migration 006_gdrive_backup_system.sql.'
    );
  }

  // Non-production localhost/test store only
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true, mode: 0o700 });
  }
  let list: Array<{
    state: string;
    userId: string;
    iv: string;
    authTag: string;
    ciphertext: string;
    platform: 'web' | 'android';
    redirectUri: string;
    expiresAt: string;
    consumedAt?: string;
  }> = [];
  try {
    if (fs.existsSync(DEV_OAUTH_STATES_FILE)) {
      list = JSON.parse(fs.readFileSync(DEV_OAUTH_STATES_FILE, 'utf8')) || [];
    }
  } catch {}
  const nowMs = Date.now();
  list = list.filter((item) => new Date(item.expiresAt).getTime() > nowMs && !item.consumedAt);
  list.push({
    state: params.state,
    userId: params.userId,
    iv: sealedVerifier.iv,
    authTag: sealedVerifier.authTag,
    ciphertext: sealedVerifier.ciphertext,
    platform: params.platform,
    redirectUri: params.redirectUri,
    expiresAt,
  });
  fs.writeFileSync(DEV_OAUTH_STATES_FILE, JSON.stringify(list, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
}

export type OAuthConsumeFailureReason =
  | 'OAUTH_STATE_MISSING'
  | 'OAUTH_STATE_NOT_FOUND'
  | 'OAUTH_STATE_EXPIRED'
  | 'OAUTH_STATE_ALREADY_CONSUMED'
  | 'OAUTH_STATE_USER_MISMATCH';

export async function consumeOAuthStateAtomicallyWithDiagnostics(
  state: string | null | undefined,
  expectedUserId?: string
): Promise<{
  record: OAuthStateRecord | null;
  reason: OAuthConsumeFailureReason | 'CONSUMED';
}> {
  if (!state || !/^[a-f0-9]{32,64}$/.test(state)) {
    return { record: null, reason: 'OAUTH_STATE_MISSING' };
  }

  const nowIso = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  if (admin) {
    let query = admin
      .from('gdrive_oauth_states')
      .update({ consumed_at: nowIso })
      .eq('state', state)
      .is('consumed_at', null)
      .gt('expires_at', nowIso);
    if (expectedUserId) {
      query = query.eq('user_id', expectedUserId);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) {
      throw new Error(`Failed to consume OAuth state transaction: ${error.message}`);
    }
    if (!data) {
      // Safe redacted diagnostic lookup (never selects verifier or logs state)
      const { data: existing } = await admin
        .from('gdrive_oauth_states')
        .select('user_id, expires_at, consumed_at')
        .eq('state', state)
        .maybeSingle();
      if (!existing) {
        return { record: null, reason: 'OAUTH_STATE_NOT_FOUND' };
      }
      if (existing.consumed_at) {
        return { record: null, reason: 'OAUTH_STATE_ALREADY_CONSUMED' };
      }
      if (new Date(existing.expires_at).getTime() <= Date.now()) {
        return { record: null, reason: 'OAUTH_STATE_EXPIRED' };
      }
      if (expectedUserId && existing.user_id !== expectedUserId) {
        return { record: null, reason: 'OAUTH_STATE_USER_MISMATCH' };
      }
      return { record: null, reason: 'OAUTH_STATE_NOT_FOUND' };
    }
    const decrypted = decryptServerTokens({
      iv: data.verifier_iv,
      authTag: data.verifier_auth_tag,
      ciphertext: data.encrypted_code_verifier,
    });
    return {
      record: {
        state: data.state,
        userId: data.user_id,
        codeVerifier: decrypted.accessToken,
        platform: data.platform === 'android' ? 'android' : 'web',
        redirectUri: data.redirect_uri,
        expiresAt: data.expires_at,
        consumedAt: data.consumed_at,
      },
      reason: 'CONSUMED',
    };
  }

  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error(
      'Persistent OAuth state storage unavailable: configure SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  try {
    if (!fs.existsSync(DEV_OAUTH_STATES_FILE)) {
      return { record: null, reason: 'OAUTH_STATE_NOT_FOUND' };
    }
    const list = JSON.parse(fs.readFileSync(DEV_OAUTH_STATES_FILE, 'utf8')) as Array<{
      state: string;
      userId: string;
      iv: string;
      authTag: string;
      ciphertext: string;
      platform: 'web' | 'android';
      redirectUri: string;
      expiresAt: string;
      consumedAt?: string;
    }>;
    const idx = list.findIndex((item) => item.state === state);
    if (idx < 0) return { record: null, reason: 'OAUTH_STATE_NOT_FOUND' };
    const row = list[idx];
    if (row.consumedAt) return { record: null, reason: 'OAUTH_STATE_ALREADY_CONSUMED' };
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      return { record: null, reason: 'OAUTH_STATE_EXPIRED' };
    }
    if (expectedUserId && row.userId !== expectedUserId) {
      return { record: null, reason: 'OAUTH_STATE_USER_MISMATCH' };
    }

    row.consumedAt = nowIso;
    fs.writeFileSync(DEV_OAUTH_STATES_FILE, JSON.stringify(list, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    const decrypted = decryptServerTokens({
      iv: row.iv,
      authTag: row.authTag,
      ciphertext: row.ciphertext,
    });
    return {
      record: {
        state: row.state,
        userId: row.userId,
        codeVerifier: decrypted.accessToken,
        platform: row.platform,
        redirectUri: row.redirectUri,
        expiresAt: row.expiresAt,
        consumedAt: row.consumedAt,
      },
      reason: 'CONSUMED',
    };
  } catch {
    return { record: null, reason: 'OAUTH_STATE_NOT_FOUND' };
  }
}

export async function consumeOAuthStateAtomically(
  state: string | null | undefined,
  expectedUserId?: string
): Promise<OAuthStateRecord | null> {
  const { record } = await consumeOAuthStateAtomicallyWithDiagnostics(state, expectedUserId);
  return record;
}

export function verifyOAuthState(
  receivedState: string | null | undefined,
  expectedCookieState: string | null | undefined
): boolean {
  if (!receivedState || !expectedCookieState) return false;
  const a = Buffer.from(receivedState, 'utf8');
  const b = Buffer.from(expectedCookieState, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildGoogleOAuthUrl(
  state: string,
  codeChallenge?: string,
  switchAccount = false,
  requestOrigin?: string
): string {
  const cfg = getGoogleOAuthConfig(requestOrigin);
  if (!cfg.configured) {
    throw new Error(
      `Missing Google OAuth credentials: ${cfg.missingKeys.join(', ')}`
    );
  }
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: DRIVE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: switchAccount ? 'select_account consent' : 'consent',
    include_granted_scopes: 'true',
    state,
  });
  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function getUserSessionFilePath(userId: string): string {
  const hash = crypto.createHash('sha256').update(userId, 'utf8').digest('hex').slice(0, 32);
  return path.join(SESSIONS_DIR, `${hash}.json`);
}

export async function readDriveSessionForUser(
  userId: string,
  supabaseJwt?: string
): Promise<StoredGoogleDriveSession | null> {
  // 1. Prefer Supabase RLS-scoped or admin storage
  const sb = (supabaseJwt ? createSupabaseUserClient(supabaseJwt) : null) || createSupabaseAdminClient();
  if (sb) {
    const { data, error } = await sb
      .from('user_gdrive_connections')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data && data.encrypted_access_token) {
      try {
        const decrypted = decryptServerTokens({
          iv: data.token_iv,
          authTag: data.token_auth_tag,
          ciphertext: data.encrypted_access_token,
        });
        return {
          userId,
          email: data.google_email,
          accessToken: decrypted.accessToken,
          refreshToken: decrypted.refreshToken,
          expiresAt: Number(data.expires_at),
          scope: data.scope,
          connectedAt: data.connected_at,
          lastSyncAt: data.last_sync_at || undefined,
        };
      } catch {
        // Token encrypted with a different environment key (e.g. prod vs localhost);
        // in production treat as unlinked, in non-production fall through to local disk store.
        if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
          return null;
        }
      }
    }
    if (error && (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1')) {
      throw new Error(`Failed to read Google Drive connection from database: ${error.message}`);
    }
  } else if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error('Persistent Google Drive storage unavailable in production.');
  }

  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    return null;
  }

  // 2. Non-production encrypted disk store
  try {
    const file = getUserSessionFilePath(userId);
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8');
    const env = JSON.parse(raw) as EncryptedSessionEnvelope;
    if (!env || env.v !== 2 || env.userId !== userId) return null;
    const tokens = decryptServerTokens({
      iv: env.iv,
      authTag: env.authTag,
      ciphertext: env.ciphertext,
    });
    if (!tokens.accessToken || !env.email) return null;
    return {
      userId: env.userId,
      email: env.email,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: env.expiresAt,
      scope: env.scope,
      connectedAt: env.connectedAt,
      lastSyncAt: env.lastSyncAt,
    };
  } catch {
    return null;
  }
}

export async function writeDriveSessionForUser(
  session: StoredGoogleDriveSession,
  supabaseJwt?: string
): Promise<void> {
  const encrypted = encryptServerTokens({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  });

  const sb = (supabaseJwt ? createSupabaseUserClient(supabaseJwt) : null) || createSupabaseAdminClient();
  if (sb) {
    const { error } = await sb.from('user_gdrive_connections').upsert(
      {
        user_id: session.userId,
        google_email: session.email,
        encrypted_access_token: encrypted.ciphertext,
        encrypted_refresh_token: encrypted.ciphertext,
        token_iv: encrypted.iv,
        token_auth_tag: encrypted.authTag,
        expires_at: session.expiresAt,
        scope: session.scope,
        connected_at: session.connectedAt,
        last_sync_at: session.lastSyncAt || null,
        backup_status: 'connected',
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) {
      throw new Error(`Failed to persist Google Drive connection: ${error.message}`);
    }
    return;
  }

  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error(
      'Persistent Supabase storage unavailable: cannot save Google Drive tokens without SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true, mode: 0o700 });
  }
  const envelope: EncryptedSessionEnvelope = {
    v: 2,
    userId: session.userId,
    email: session.email,
    connectedAt: session.connectedAt,
    lastSyncAt: session.lastSyncAt,
    expiresAt: session.expiresAt,
    scope: session.scope,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    ciphertext: encrypted.ciphertext,
  };
  fs.writeFileSync(
    getUserSessionFilePath(session.userId),
    JSON.stringify(envelope, null, 2),
    { encoding: 'utf8', mode: 0o600 }
  );
}

export async function clearDriveSessionForUser(
  userId: string,
  supabaseJwt?: string
): Promise<void> {
  const sb = (supabaseJwt ? createSupabaseUserClient(supabaseJwt) : null) || createSupabaseAdminClient();
  if (sb) {
    await sb.from('user_gdrive_connections').delete().eq('user_id', userId);
  }
  try {
    const file = getUserSessionFilePath(userId);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch {
    // ignore cleanup error
  }
}

export function readDriveSession(): StoredGoogleDriveSession | null {
  // Backward-compatible wrapper only for legacy unit callers
  return null;
}

export async function exchangeCodeForTokens(
  code: string,
  options?: {
    userId?: string;
    codeVerifier?: string;
    supabaseJwt?: string;
    requestOrigin?: string;
    redirectUri?: string;
  }
): Promise<StoredGoogleDriveSession> {
  const cfg = getGoogleOAuthConfig(options?.requestOrigin);
  if (!cfg.configured) {
    throw new Error(
      `Missing Google OAuth credentials: ${cfg.missingKeys.join(', ')}`
    );
  }
  const userId = options?.userId || 'local-user';

  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    redirect_uri: options?.redirectUri || cfg.redirectUri,
    grant_type: 'authorization_code',
  });
  if (options?.codeVerifier) {
    body.set('code_verifier', options.codeVerifier);
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google token exchange failed (${tokenRes.status}): ${errText}`);
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!userRes.ok) {
    throw new Error(`Failed to fetch Google userinfo (${userRes.status})`);
  }
  const userJson = (await userRes.json()) as { email?: string };
  if (!userJson.email) {
    throw new Error('Google userinfo did not return an email address');
  }

  const existing = await readDriveSessionForUser(userId, options?.supabaseJwt);
  const session: StoredGoogleDriveSession = {
    userId,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || existing?.refreshToken,
    expiresAt: Date.now() + Math.max(60, tokenJson.expires_in - 60) * 1000,
    scope: tokenJson.scope || DRIVE_SCOPES.join(' '),
    email: userJson.email,
    connectedAt: new Date().toISOString(),
  };

  await writeDriveSessionForUser(session, options?.supabaseJwt);
  return session;
}

export async function getValidDriveAccessTokenForUser(
  userId: string,
  supabaseJwt?: string
): Promise<{
  accessToken: string;
  email: string;
  connectedAt: string;
  lastSyncAt?: string;
}> {
  const session = await readDriveSessionForUser(userId, supabaseJwt);
  if (!session) {
    throw new Error('Google Drive is not connected.');
  }

  if (Date.now() < session.expiresAt) {
    return {
      accessToken: session.accessToken,
      email: session.email,
      connectedAt: session.connectedAt,
      lastSyncAt: session.lastSyncAt,
    };
  }

  if (!session.refreshToken) {
    await clearDriveSessionForUser(userId, supabaseJwt);
    throw new Error('Google Drive session expired and no refresh token is available.');
  }

  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    throw new Error('Google OAuth client credentials are not configured.');
  }

  const refreshBody = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    refresh_token: session.refreshToken,
    grant_type: 'refresh_token',
  });

  const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: refreshBody.toString(),
  });

  if (!refreshRes.ok) {
    if (refreshRes.status === 400 || refreshRes.status === 401) {
      await clearDriveSessionForUser(userId, supabaseJwt);
    }
    throw new Error(`Failed to refresh Google Drive token (${refreshRes.status})`);
  }

  const refreshed = (await refreshRes.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
  };

  const updated: StoredGoogleDriveSession = {
    ...session,
    accessToken: refreshed.access_token,
    expiresAt: Date.now() + Math.max(60, refreshed.expires_in - 60) * 1000,
    scope: refreshed.scope || session.scope,
  };
  await writeDriveSessionForUser(updated, supabaseJwt);
  return {
    accessToken: updated.accessToken,
    email: updated.email,
    connectedAt: updated.connectedAt,
    lastSyncAt: updated.lastSyncAt,
  };
}

export async function revokeAndDisconnectDriveForUser(
  userId: string,
  supabaseJwt?: string
): Promise<void> {
  const session = await readDriveSessionForUser(userId, supabaseJwt);
  if (session?.accessToken) {
    try {
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(
          session.refreshToken || session.accessToken
        )}`,
        { method: 'POST' }
      );
    } catch {
      // Best-effort revoke
    }
  }
  for (const key of DRIVE_FOLDER_CACHE.keys()) {
    if (key.startsWith(`${userId}:`)) {
      DRIVE_FOLDER_CACHE.delete(key);
    }
  }
  await clearDriveSessionForUser(userId, supabaseJwt);
}

export async function fetchServerDriveQuota(
  accessToken: string
): Promise<DriveQuotaInfo | null> {
  try {
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/about?fields=storageQuota',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      storageQuota?: { limit?: string; usage?: string; usageInDrive?: string };
    };
    const sq = data.storageQuota;
    if (!sq) return null;
    return {
      limit: Number(sq.limit || 0),
      usage: Number(sq.usage || 0),
      usageInDrive: Number(sq.usageInDrive || 0),
    };
  } catch {
    return null;
  }
}

export async function fetchServerDriveBreakdown(
  accessToken: string
): Promise<DriveFileBreakdown | null> {
  try {
    const breakdown: DriveFileBreakdown = {
      photosBytes: 0,
      photosCount: 0,
      videosBytes: 0,
      videosCount: 0,
      archivesBytes: 0,
      archivesCount: 0,
      otherNikdharaBytes: 0,
      otherNikdharaCount: 0,
      totalNikdharaBytes: 0,
    };
    let pageToken: string | undefined;
    let pages = 0;

    do {
      const url = new URL('https://www.googleapis.com/drive/v3/files');
      url.searchParams.set(
        'q',
        "trashed = false and mimeType != 'application/vnd.google-apps.folder'"
      );
      url.searchParams.set(
        'fields',
        'nextPageToken,files(id,name,mimeType,size,appProperties)'
      );
      url.searchParams.set('pageSize', '1000');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id: string;
          name?: string;
          mimeType?: string;
          size?: string | number;
          appProperties?: Record<string, string>;
        }>;
      };
      for (const f of json.files || []) {
        const size = Number(f.size || 0);
        const mime = String(f.mimeType || '').toLowerCase();
        const name = String(f.name || '').toLowerCase();
        breakdown.totalNikdharaBytes += size;
        if (mime.startsWith('image/')) {
          breakdown.photosBytes += size;
          breakdown.photosCount++;
        } else if (mime.startsWith('video/')) {
          breakdown.videosBytes += size;
          breakdown.videosCount++;
        } else if (
          mime === 'application/zip' ||
          mime === 'application/x-zip-compressed' ||
          name.endsWith('.zip') ||
          Boolean(f.appProperties?.nikdharaArchiveId)
        ) {
          breakdown.archivesBytes += size;
          breakdown.archivesCount++;
        } else {
          breakdown.otherNikdharaBytes += size;
          breakdown.otherNikdharaCount++;
        }
      }
      pageToken = json.nextPageToken;
      pages++;
    } while (pageToken && pages < 5);

    return breakdown;
  } catch {
    return null;
  }
}

export function sanitizeDriveSegment(segment: string, fallback: string): string {
  const cleaned = segment
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 80) : fallback;
}

export function buildStandardNikdharaFolderSegments(params: {
  category:
    | 'photo'
    | 'video'
    | 'document'
    | 'full_backup'
    | 'incremental_backup'
    | 'encrypted_vault'
    | 'recovery_metadata'
    | 'trip_archive';
  tripName?: string;
  dayLabel?: string;
}): string[] {
  const trip = sanitizeDriveSegment(params.tripName || 'General_Trip', 'General_Trip');
  const day = sanitizeDriveSegment(params.dayLabel || 'Day_01', 'Day_01');
  switch (params.category) {
    case 'trip_archive':
      return ['NIKDHARA', 'Trip Archives', trip];
    case 'full_backup':
      return ['NIKDHARA', 'Backups', 'Full Backups'];
    case 'incremental_backup':
      return ['NIKDHARA', 'Backups', 'Incremental Backups'];
    case 'encrypted_vault':
      return ['NIKDHARA', 'Backups', 'Encrypted Vaults'];
    case 'recovery_metadata':
      return ['NIKDHARA', 'Recovery Metadata'];
    case 'video':
      return ['NIKDHARA', 'Memories', trip, day, 'Videos'];
    case 'document':
      return ['NIKDHARA', 'Memories', trip, day, 'Documents'];
    case 'photo':
    default:
      return ['NIKDHARA', 'Memories', trip, day, 'Photos'];
  }
}

async function ensureDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  userId = 'default'
): Promise<string> {
  const cacheKey = `${userId}:${parentId || 'root'}:${name}`;
  const cachedId = DRIVE_FOLDER_CACHE.get(cacheKey);
  if (cachedId) return cachedId;

  const inflight = DRIVE_FOLDER_INFLIGHT.get(cacheKey);
  if (inflight) return inflight;

  const promise = (async () => {
    const escaped = name.replace(/'/g, "\\'");
    const parentQuery = parentId ? `'${parentId}' in parents and ` : `'root' in parents and `;
    const q = `${parentQuery}name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!searchRes.ok) {
      throw new Error(`Drive folder lookup failed (${searchRes.status})`);
    }
    const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (searchJson.files && searchJson.files.length > 0) {
      DRIVE_FOLDER_CACHE.set(cacheKey, searchJson.files[0].id);
      return searchJson.files[0].id;
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new Error(`Drive folder creation failed (${createRes.status}): ${errText}`);
    }
    const created = (await createRes.json()) as { id: string };
    DRIVE_FOLDER_CACHE.set(cacheKey, created.id);
    return created.id;
  })().finally(() => {
    DRIVE_FOLDER_INFLIGHT.delete(cacheKey);
  });

  DRIVE_FOLDER_INFLIGHT.set(cacheKey, promise);
  return promise;
}

export async function ensureNikdharaMemoryFolderPath(
  accessToken: string,
  segments: string[],
  userId = 'default'
): Promise<string> {
  let parentId: string | undefined;
  for (const raw of segments) {
    const clean = sanitizeDriveSegment(raw, 'General');
    parentId = await ensureDriveFolder(accessToken, clean, parentId, userId);
  }
  if (!parentId) {
    throw new Error('Could not resolve target Google Drive folder');
  }
  return parentId;
}

async function uploadViaResumableSession(params: {
  accessToken: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  folderId: string;
  sha256Checksum?: string;
  appProperties?: Record<string, string>;
}): Promise<{ id: string }> {
  const { accessToken, fileName, mimeType, bytes, folderId, sha256Checksum, appProperties } = params;
  const mergedAppProperties: Record<string, string> = {
    ...(appProperties || {}),
    ...(sha256Checksum ? { nikdharaSha256: sha256Checksum } : {}),
  };
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(bytes.byteLength),
      },
      body: JSON.stringify({
        name: fileName,
        parents: [folderId],
        ...(Object.keys(mergedAppProperties).length > 0
          ? { appProperties: mergedAppProperties }
          : {}),
      }),
    }
  );
  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`Failed to initiate Google Drive resumable upload (${initRes.status}): ${errText}`);
  }
  const sessionUri = initRes.headers.get('location') || initRes.headers.get('Location');
  if (!sessionUri) {
    throw new Error('Google Drive resumable upload did not return a session Location header');
  }

  const chunkSize = 2 * 1024 * 1024; // 2 MB chunks
  const total = bytes.byteLength;
  let offset = 0;

  while (offset < total) {
    const end = Math.min(offset + chunkSize, total);
    const chunk = bytes.subarray(offset, end);
    const putRes = await fetch(sessionUri, {
      method: 'PUT',
      headers: {
        'Content-Length': String(chunk.byteLength),
        'Content-Range': `bytes ${offset}-${end - 1}/${total}`,
      },
      body: Buffer.from(chunk),
    });

    if (putRes.status === 308) {
      offset = end;
      continue;
    }
    if (putRes.ok) {
      const done = (await putRes.json()) as { id: string };
      return done;
    }
    const errText = await putRes.text();
    throw new Error(`Google Drive resumable chunk failed (${putRes.status}): ${errText}`);
  }

  throw new Error('Google Drive resumable upload ended without confirmation');
}

export async function uploadBufferToGoogleDrive(params: {
  accessToken: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  folderSegments: string[];
  userId?: string;
  sha256Checksum?: string;
  useResumable?: boolean;
  appProperties?: Record<string, string>;
}): Promise<DriveFileRecord> {
  const {
    accessToken,
    fileName,
    mimeType,
    bytes,
    folderSegments,
    userId = 'default',
    sha256Checksum,
    useResumable,
    appProperties,
  } = params;

  const computedSha256 =
    sha256Checksum || crypto.createHash('sha256').update(bytes).digest('hex');

  const mergedAppProperties: Record<string, string> = {
    ...(appProperties || {}),
    nikdharaSha256: computedSha256,
  };

  const folderId = await ensureNikdharaMemoryFolderPath(accessToken, folderSegments, userId);
  const safeName = sanitizeDriveSegment(fileName, 'memory.bin');

  // Check if a file with the exact SHA-256 checksum already exists in Drive (never match by filename alone)
  const existingByChecksum = await findDriveFileByChecksum({
    accessToken,
    sha256Checksum: computedSha256,
    expectedSize: bytes.byteLength,
    userId: appProperties?.nikdharaUserId,
  });
  if (existingByChecksum) {
    return {
      ...existingByChecksum,
      alreadyExists: true,
    };
  }

  let uploadedId: string;
  if (useResumable || bytes.byteLength > 4 * 1024 * 1024) {
    const resumable = await uploadViaResumableSession({
      accessToken,
      fileName: safeName,
      mimeType,
      bytes,
      folderId,
      sha256Checksum: computedSha256,
      appProperties: mergedAppProperties,
    });
    uploadedId = resumable.id;
  } else {
    const boundary = `nikdhara_${crypto.randomBytes(12).toString('hex')}`;
    const metadataPart = JSON.stringify({
      name: safeName,
      parents: [folderId],
      appProperties: mergedAppProperties,
    });

    const prefix = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    );
    const suffix = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const bodyBuffer = Buffer.concat([prefix, Buffer.from(bytes), suffix]);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,md5Checksum,parents,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: bodyBuffer,
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Google Drive upload failed (${uploadRes.status}): ${errText}`);
    }

    const uploaded = (await uploadRes.json()) as { id: string };
    uploadedId = uploaded.id;
  }

  // Verify existence via Google Drive read-back
  const verifyRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      uploadedId
    )}?fields=id,name,mimeType,size,md5Checksum,parents,webViewLink,trashed,appProperties`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!verifyRes.ok) {
    throw new Error(`Google Drive verification read-back failed (${verifyRes.status})`);
  }
  const verified = (await verifyRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    size?: string | number;
    md5Checksum?: string;
    parents?: string[];
    webViewLink?: string;
    trashed?: boolean;
    appProperties?: Record<string, string>;
  };
  if (verified.trashed) {
    throw new Error('Uploaded file was marked trashed in Google Drive');
  }

  return {
    id: verified.id,
    name: verified.name,
    mimeType: verified.mimeType,
    size: Number(verified.size || bytes.byteLength),
    md5Checksum: verified.md5Checksum,
    sha256Checksum: verified.appProperties?.nikdharaSha256 || computedSha256,
    parents: verified.parents,
    webViewLink: verified.webViewLink,
    appProperties: verified.appProperties,
  };
}

/**
 * Find an existing non-trashed Google Drive file matching an exact SHA-256 checksum
 * (via appProperties.nikdharaSha256) and expected byte size. Never matches by filename alone.
 */
export async function findDriveFileByChecksum(params: {
  accessToken: string;
  sha256Checksum: string;
  expectedSize?: number;
  userId?: string;
}): Promise<DriveFileRecord | null> {
  const escapedSha = params.sha256Checksum.replace(/'/g, "\\'");
  const q = `appProperties has { key='nikdharaSha256' and value='${escapedSha}' } and trashed = false`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name,mimeType,size,md5Checksum,parents,webViewLink,trashed,appProperties)&pageSize=10`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string | number;
      md5Checksum?: string;
      parents?: string[];
      webViewLink?: string;
      trashed?: boolean;
      appProperties?: Record<string, string>;
    }>;
  };
  for (const f of json.files || []) {
    if (f.trashed) continue;
    const fSize = Number(f.size || 0);
    if (typeof params.expectedSize === 'number' && params.expectedSize > 0 && fSize !== params.expectedSize) {
      continue;
    }
    if (
      params.userId &&
      f.appProperties?.nikdharaUserId &&
      f.appProperties.nikdharaUserId !== params.userId
    ) {
      continue;
    }
    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: fSize,
      md5Checksum: f.md5Checksum,
      sha256Checksum: f.appProperties?.nikdharaSha256 || params.sha256Checksum,
      parents: f.parents,
      webViewLink: f.webViewLink,
      appProperties: f.appProperties,
    };
  }
  return null;
}

/**
 * Independently verify a Google Drive file by reading metadata and downloading
 * its actual content to verify SHA-256 checksum, size, MIME type, and accessibility.
 */
export async function verifyDriveFileById(params: {
  accessToken: string;
  fileId: string;
  expectedSha256: string;
  expectedSize: number;
  expectedMimeType?: string;
}): Promise<{
  verified: boolean;
  reason?: string;
  actualSha256?: string;
  actualSize?: number;
  actualMimeType?: string;
}> {
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      params.fileId
    )}?fields=id,name,mimeType,size,md5Checksum,trashed,appProperties`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (!metaRes.ok) {
    return {
      verified: false,
      reason: `Drive metadata fetch failed (${metaRes.status})`,
    };
  }
  const meta = (await metaRes.json()) as {
    id: string;
    mimeType?: string;
    size?: string | number;
    trashed?: boolean;
  };
  if (meta.trashed) {
    return { verified: false, reason: 'Drive file is in trash' };
  }
  const actualSize = Number(meta.size || 0);
  if (params.expectedSize > 0 && actualSize !== params.expectedSize) {
    return {
      verified: false,
      reason: `Size mismatch (expected ${params.expectedSize}, got ${actualSize})`,
      actualSize,
    };
  }
  if (
    params.expectedMimeType &&
    meta.mimeType &&
    meta.mimeType !== params.expectedMimeType
  ) {
    return {
      verified: false,
      reason: `MIME mismatch (expected ${params.expectedMimeType}, got ${meta.mimeType})`,
      actualMimeType: meta.mimeType,
    };
  }

  const contentRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (!contentRes.ok) {
    return {
      verified: false,
      reason: `Drive content read-back failed (${contentRes.status})`,
    };
  }
  const buf = new Uint8Array(await contentRes.arrayBuffer());
  const actualSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  if (actualSha256 !== params.expectedSha256) {
    return {
      verified: false,
      reason: `SHA-256 checksum mismatch`,
      actualSha256,
      actualSize: buf.byteLength,
    };
  }
  return {
    verified: true,
    actualSha256,
    actualSize: buf.byteLength,
    actualMimeType: meta.mimeType,
  };
}

export async function listUserNikdharaDriveFiles(
  accessToken: string
): Promise<DriveFileRecord[]> {
  const q = `trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,mimeType,size,md5Checksum,parents,webViewLink,modifiedTime,appProperties)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(`Failed to list Google Drive backups (${res.status})`);
  }
  const json = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string | number;
      md5Checksum?: string;
      parents?: string[];
      webViewLink?: string;
      modifiedTime?: string;
      appProperties?: Record<string, string>;
    }>;
  };
  return (json.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: Number(f.size || 0),
    md5Checksum: f.md5Checksum,
    sha256Checksum: f.appProperties?.nikdharaSha256,
    parents: f.parents,
    webViewLink: f.webViewLink,
    modifiedTime: f.modifiedTime,
    appProperties: f.appProperties,
  }));
}

export async function downloadFileFromGoogleDrive(
  accessToken: string,
  fileId: string
): Promise<{
  bytes: Uint8Array;
  mimeType: string;
  name: string;
  sha256Checksum?: string;
}> {
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,name,mimeType,appProperties`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) {
    throw new Error(`Google Drive file metadata lookup failed (${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    appProperties?: Record<string, string>;
  };

  const mediaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!mediaRes.ok) {
    throw new Error(`Google Drive media download failed (${mediaRes.status})`);
  }
  const buf = new Uint8Array(await mediaRes.arrayBuffer());
  const actualSha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const expectedSha256 = meta.appProperties?.nikdharaSha256;
  if (expectedSha256 && expectedSha256 !== actualSha256) {
    throw new Error('Downloaded file checksum mismatch — backup integrity verification failed.');
  }

  return {
    bytes: buf,
    mimeType: meta.mimeType || 'application/octet-stream',
    name: meta.name || fileId,
    sha256Checksum: actualSha256,
  };
}

function guessMimeFromName(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export function inspectLocalMediaVaultInventory(
  vaultDir: string = MEDIA_VAULT_DIR
): {
  totalFiles: number;
  totalBytes: number;
  duplicateCount: number;
  items: VaultMediaInventoryItem[];
} {
  if (!fs.existsSync(vaultDir)) {
    return { totalFiles: 0, totalBytes: 0, duplicateCount: 0, items: [] };
  }

  const entries = fs
    .readdirSync(vaultDir, { withFileTypes: true })
    .filter((d) => d.isFile())
    .sort((a, b) => a.name.localeCompare(b.name));

  const seenHashes = new Map<string, string>();
  const items: VaultMediaInventoryItem[] = [];
  let totalBytes = 0;
  let duplicateCount = 0;

  for (const entry of entries) {
    const fullPath = path.join(vaultDir, entry.name);
    const stat = fs.statSync(fullPath);
    const data = fs.readFileSync(fullPath);
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    const existing = seenHashes.get(sha256);
    const isDuplicate = Boolean(existing);
    if (isDuplicate) {
      duplicateCount += 1;
    } else {
      seenHashes.set(sha256, entry.name);
    }

    totalBytes += stat.size;
    items.push({
      filename: entry.name,
      sizeBytes: stat.size,
      mimeType: guessMimeFromName(entry.name),
      sha256,
      isDuplicate,
      duplicateOf: existing,
      modifiedAt: stat.mtime.toISOString(),
    });
  }

  return {
    totalFiles: items.length,
    totalBytes,
    duplicateCount,
    items,
  };
}
