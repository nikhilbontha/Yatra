import { NextRequest, NextResponse } from 'next/server';
import {
  decryptServerTokens,
  exchangeCodeForTokens,
  OAuthTxPayload,
  unsealOAuthTxState,
  verifyOAuthState,
} from '@/lib/gdrive-server';
import { resolveRequestPublicOrigin } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

function buildReturnUrl(
  origin: string,
  platform: 'web' | 'android',
  query: Record<string, string>
): string {
  const params = new URLSearchParams(query);
  if (platform === 'android') {
    return `com.nikdhara.app://gdrive-callback?${params.toString()}`;
  }
  return `${origin}/?${params.toString()}`;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = resolveRequestPublicOrigin(request);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthError = searchParams.get('error');
  const rawCookie = request.cookies.get('nikdhara_gdrive_oauth_tx')?.value;

  let tx: OAuthTxPayload | null = null;
  let verifiedViaSealedState = false;

  // 1. Try cookie-less AES-256-GCM authenticated state (used by Android Chrome Custom Tab / system browser flow)
  const sealedTx = unsealOAuthTxState(state);
  if (sealedTx) {
    tx = sealedTx;
    verifiedViaSealedState = true;
  } else if (rawCookie) {
    // 2. Fallback to httpOnly cookie for standard Web browser flow
    try {
      const envelope = JSON.parse(rawCookie) as {
        iv: string;
        authTag: string;
        ciphertext: string;
      };
      const unsealed = decryptServerTokens(envelope);
      tx = JSON.parse(unsealed.accessToken) as OAuthTxPayload;
    } catch {
      tx = null;
    }
  }

  const platform: 'web' | 'android' = tx?.platform === 'android' ? 'android' : 'web';

  if (oauthError) {
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, platform, { gdrive_error: oauthError })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_tx');
    return redirect;
  }

  if (!tx || (!verifiedViaSealedState && !verifyOAuthState(state, tx.state))) {
    const res = NextResponse.json(
      { error: 'Invalid or missing OAuth CSRF state.' },
      { status: 403 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_tx');
    return res;
  }

  if (!code) {
    const res = NextResponse.json(
      { error: 'Missing Google OAuth authorization code.' },
      { status: 400 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_tx');
    return res;
  }

  try {
    const session = await exchangeCodeForTokens(code, {
      userId: tx.userId,
      codeVerifier: tx.codeVerifier,
      supabaseJwt: tx.supabaseJwt,
      requestOrigin: origin,
    });
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, platform, {
        gdrive_connected: '1',
        gdrive_email: session.email,
      })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_tx');
    return redirect;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OAuth callback failed';
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, platform, { gdrive_error: message })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_tx');
    return redirect;
  }
}
