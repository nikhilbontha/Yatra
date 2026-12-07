import { NextRequest, NextResponse } from 'next/server';
import {
  consumeOAuthStateAtomicallyWithDiagnostics,
  exchangeCodeForTokens,
  OAuthStateRecord,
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

  console.info('[gdrive/callback] received', {
    hasState: Boolean(state),
    stateLength: state?.length || 0,
    hasCookie: Boolean(cookieState),
    cookieLength: cookieState?.length || 0,
    hasCode: Boolean(code),
    hasOAuthError: Boolean(oauthError),
    hasCallerAuth: Boolean(callerAuth?.userId),
  });

  let consumed: OAuthStateRecord | null = null;
  let failureReason = 'OAUTH_STATE_NOT_FOUND';
  try {
    const result = await consumeOAuthStateAtomicallyWithDiagnostics(
      state,
      callerAuth?.userId
    );
    consumed = result.record;
    if (!consumed) {
      failureReason = result.reason;
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'OAuth persistent storage unavailable';
    console.warn('[gdrive/callback] state_consume_error', {
      code: 'OAUTH_STATE_CONSUME_FAILED',
    });
    return NextResponse.json(
      { error: message, code: 'OAUTH_STATE_CONSUME_FAILED' },
      { status: 503 }
    );
  }

  if (!consumed) {
    console.warn('[gdrive/callback] state_rejected', {
      code: failureReason,
      hasState: Boolean(state),
      hasCookie: Boolean(cookieState),
    });
    const res = NextResponse.json(
      {
        error: 'Invalid, expired, cross-user, or already consumed OAuth state.',
        code: failureReason,
      },
      { status: 403 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_state');
    return res;
  }

  // On Web flow, also verify double-submit httpOnly state cookie matches when present
  const cookieMatched = cookieState ? verifyOAuthState(state, cookieState) : null;
  if (consumed.platform === 'web' && cookieState && !cookieMatched) {
    console.warn('[gdrive/callback] cookie_mismatch', {
      code: 'OAUTH_COOKIE_MISMATCH',
      platform: consumed.platform,
    });
    const res = NextResponse.json(
      { error: 'OAuth CSRF cookie mismatch.', code: 'OAUTH_COOKIE_MISMATCH' },
      { status: 403 }
    );
    res.cookies.delete('nikdhara_gdrive_oauth_state');
    return res;
  }

  console.info('[gdrive/callback] state_consumed', {
    platform: consumed.platform,
    cookiePresent: Boolean(cookieState),
    cookieMatched,
  });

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
