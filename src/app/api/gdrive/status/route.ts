import { NextRequest, NextResponse } from 'next/server';
import {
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
    const quota = await fetchServerDriveQuota(accessToken);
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
    });
  } catch (err) {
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
