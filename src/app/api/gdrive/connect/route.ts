import { NextRequest, NextResponse } from 'next/server';
import {
  buildGoogleOAuthUrl,
  encryptServerTokens,
  generateOAuthState,
  generatePkcePair,
  getGoogleOAuthConfig,
} from '@/lib/gdrive-server';
import { resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Authentication required to connect Google Drive.' },
      { status: 401 }
    );
  }

  const cfg = getGoogleOAuthConfig();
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

  const platform =
    request.nextUrl.searchParams.get('platform') === 'android' ? 'android' : 'web';
  const switchAccount = request.nextUrl.searchParams.get('switch') === '1';
  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const authUrl = buildGoogleOAuthUrl(state, codeChallenge, switchAccount);

  const txPayload = JSON.stringify({
    state,
    userId: auth.userId,
    codeVerifier,
    platform,
    supabaseJwt: auth.accessToken || undefined,
  });
  const sealedTx = encryptServerTokens({
    accessToken: txPayload,
    refreshToken: state,
  });

  const response = NextResponse.json({
    authUrl,
    configured: true,
  });

  response.cookies.set('nikdhara_gdrive_oauth_tx', JSON.stringify(sealedTx), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
    secure: request.nextUrl.protocol === 'https:',
  });

  return response;
}
