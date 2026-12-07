import { NextRequest, NextResponse } from 'next/server';
import {
  buildGoogleOAuthUrl,
  generateOAuthState,
  generatePkcePair,
  getGoogleOAuthConfig,
  storeOAuthStateTransaction,
} from '@/lib/gdrive-server';
import {
  gdriveOptionsResponse,
  resolveAuthenticatedRequestUser,
  resolveRequestPublicOrigin,
} from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Authentication required to connect Google Drive.' },
      { status: 401 }
    );
  }

  const publicOrigin = resolveRequestPublicOrigin(request);
  const cfg = getGoogleOAuthConfig(publicOrigin);
  if (!cfg.configured) {
    return NextResponse.json(
      {
        error: cfg.enabled
          ? 'Google OAuth is not configured on the server.'
          : 'Google Drive Backup is disabled on the server (GOOGLE_DRIVE_BACKUP_ENABLED=false).',
        configured: false,
        enabled: cfg.enabled,
        missingKeys: cfg.missingKeys,
        redirectUri: cfg.redirectUri,
      },
      { status: 503 }
    );
  }

  const platform: 'web' | 'android' =
    request.nextUrl.searchParams.get('platform') === 'android' ? 'android' : 'web';
  const switchAccount = request.nextUrl.searchParams.get('switch') === '1';
  const state = generateOAuthState(); // Short, opaque 48-char random hex
  const { codeVerifier, codeChallenge } = generatePkcePair();

  try {
    await storeOAuthStateTransaction({
      state,
      userId: auth.userId,
      codeVerifier,
      platform,
      redirectUri: cfg.redirectUri,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'OAuth transaction persistence failed';
    return NextResponse.json(
      { error: message, configured: false },
      { status: 503 }
    );
  }

  const authUrl = buildGoogleOAuthUrl(state, codeChallenge, switchAccount, publicOrigin);

  const response = NextResponse.json({
    authUrl,
    configured: true,
  });

  response.cookies.set('nikdhara_gdrive_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
    secure: publicOrigin.startsWith('https://'),
  });

  return response;
}
