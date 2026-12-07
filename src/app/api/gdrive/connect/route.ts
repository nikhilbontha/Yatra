import { NextRequest, NextResponse } from 'next/server';
import {
  buildGoogleOAuthUrl,
  encryptServerTokens,
  generateOAuthState,
  generatePkcePair,
  getGoogleOAuthConfig,
  sealOAuthTxState,
} from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser, resolveRequestPublicOrigin } from '@/lib/server-auth';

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
  const stateNonce = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const txPayload = {
    state: stateNonce,
    userId: auth.userId,
    codeVerifier,
    platform,
    supabaseJwt: auth.accessToken || undefined,
    exp: Date.now() + 10 * 60 * 1000,
  };

  // For Android system-browser handoff, seal the authenticated tx inside `state` so Chrome does not depend on WebView cookies.
  const oauthState = platform === 'android' ? sealOAuthTxState(txPayload) : stateNonce;
  const authUrl = buildGoogleOAuthUrl(oauthState, codeChallenge, switchAccount, publicOrigin);

  const sealedCookie = encryptServerTokens({
    accessToken: JSON.stringify(txPayload),
    refreshToken: stateNonce,
  });

  const response = NextResponse.json({
    authUrl,
    configured: true,
  });

  response.cookies.set('nikdhara_gdrive_oauth_tx', JSON.stringify(sealedCookie), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
    secure: request.nextUrl.protocol === 'https:',
  });

  return response;
}
