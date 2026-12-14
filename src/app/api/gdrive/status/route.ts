import { NextRequest, NextResponse } from 'next/server';
import {
  fetchServerDriveBreakdown,
  fetchServerDriveQuota,
  getGoogleOAuthConfig,
  getValidDriveAccessTokenForUser,
  readDriveSessionForUser,
} from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser, resolveRequestPublicOrigin } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function GET(request: NextRequest) {
  const cfg = getGoogleOAuthConfig(resolveRequestPublicOrigin(request));
  const auth = await resolveAuthenticatedRequestUser(request);

  if (!auth) {
    return NextResponse.json(
      {
        configured: cfg.configured,
        enabled: cfg.enabled,
        missingKeys: cfg.missingKeys,
        redirectUri: cfg.redirectUri,
        connected: false,
        email: null,
        connectedAt: null,
        lastSyncAt: null,
        quota: null,
        error: 'Sign in required to check Google Drive status.',
      },
      { status: 401 }
    );
  }

  const session = await readDriveSessionForUser(auth.userId, auth.accessToken);
  if (!session) {
    return NextResponse.json({
      configured: cfg.configured,
      enabled: cfg.enabled,
      missingKeys: cfg.missingKeys,
      redirectUri: cfg.redirectUri,
      connected: false,
      email: null,
      connectedAt: null,
      lastSyncAt: null,
      quota: null,
    });
  }

  try {
    const { accessToken, email, connectedAt, lastSyncAt } =
      await getValidDriveAccessTokenForUser(auth.userId, auth.accessToken);
    const [quota, breakdown] = await Promise.all([
      fetchServerDriveQuota(accessToken).catch(() => null),
      fetchServerDriveBreakdown(accessToken).catch(() => null),
    ]);
    return NextResponse.json({
      configured: cfg.configured,
      enabled: cfg.enabled,
      missingKeys: cfg.missingKeys,
      redirectUri: cfg.redirectUri,
      connected: true,
      email,
      connectedAt,
      lastSyncAt: lastSyncAt || null,
      quota,
      breakdown,
    });
  } catch (err) {
    // Only report disconnected if the session was actually cleared (e.g. 400/401 revocation);
    // transient 5xx/network errors during token refresh must not drop a connected account.
    const stillExists = await readDriveSessionForUser(auth.userId, auth.accessToken).catch(() => null);
    if (stillExists) {
      return NextResponse.json({
        configured: cfg.configured,
        enabled: cfg.enabled,
        missingKeys: cfg.missingKeys,
        redirectUri: cfg.redirectUri,
        connected: true,
        email: stillExists.email,
        connectedAt: stillExists.connectedAt,
        lastSyncAt: stillExists.lastSyncAt || null,
        quota: null,
      });
    }
    return NextResponse.json({
      configured: cfg.configured,
      enabled: cfg.enabled,
      missingKeys: cfg.missingKeys,
      redirectUri: cfg.redirectUri,
      connected: false,
      email: null,
      connectedAt: null,
      lastSyncAt: null,
      quota: null,
      error: err instanceof Error ? err.message : 'Drive session expired',
    });
  }
}
