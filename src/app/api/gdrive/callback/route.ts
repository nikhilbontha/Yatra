import { NextRequest, NextResponse } from 'next/server';
import {
  consumeOAuthStateAtomically,
  exchangeCodeForTokens,
  verifyOAuthState,
} from '@/lib/gdrive-server';
import {
  resolveAuthenticatedRequestUser,
  resolveRequestPublicOrigin,
} from '@/lib/server-auth';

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
  const cookieState = request.cookies.get('nikdhara_gdrive_oauth_state')?.value;

  // If the caller has an active NIKDHARA session cookie/header, bind cross-user check strictly
  const callerAuth = await resolveAuthenticatedRequestUser(request);

  let consumed = null;
  try {
    consumed = await consumeOAuthStateAtomically(
      state,
      callerAuth?.userId
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'OAuth persistent storage unavailable';
    return NextResponse.json({ error: message }, { status: 503 });
  }

  if (!consumed) {
    const res = NextResponse.json(
      { error: 'Invalid, expired, cross-user, or already consumed OAuth state.' },
      { status: 403 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_state');
    return res;
  }

  // On Web flow, also verify double-submit httpOnly state cookie matches when present
  if (consumed.platform === 'web' && cookieState && !verifyOAuthState(state, cookieState)) {
    const res = NextResponse.json(
      { error: 'OAuth CSRF cookie mismatch.' },
      { status: 403 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_state');
    return res;
  }

  if (oauthError) {
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, consumed.platform, { gdrive_error: oauthError })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_state');
    return redirect;
  }

  if (!code) {
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, consumed.platform, {
        gdrive_error: 'Missing Google OAuth authorization code.',
      })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_state');
    return redirect;
  }

  try {
    const session = await exchangeCodeForTokens(code, {
      userId: consumed.userId,
      codeVerifier: consumed.codeVerifier,
      requestOrigin: origin,
      redirectUri: consumed.redirectUri,
    });
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, consumed.platform, {
        gdrive_connected: '1',
        gdrive_email: session.email,
      })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_state');
    return redirect;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OAuth callback failed';
    const redirect = NextResponse.redirect(
      buildReturnUrl(origin, consumed.platform, { gdrive_error: message })
    );
    redirect.cookies.delete('nikdhara_gdrive_oauth_state');
    return redirect;
  }
}
