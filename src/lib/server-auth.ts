import { NextRequest, NextResponse } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const GDRIVE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Nikdhara-Local-User',
};

export function gdriveOptionsResponse(): NextResponse {
  return new NextResponse(null, { status: 204, headers: GDRIVE_CORS_HEADERS });
}

export function resolveRequestPublicOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || request.headers.get('host')?.split(',')[0]?.trim();
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (host && !host.includes('0.0.0.0')) {
    if (host.includes('localhost') || host.includes('127.0.0.1')) {
      return `${fwdProto === 'https' ? 'https' : 'http'}://${host}`;
    }
    return `${fwdProto}://${host}`;
  }
  const fallbackOrigin = request.nextUrl.origin;
  if (fallbackOrigin.includes('0.0.0.0')) {
    return fallbackOrigin.replace('0.0.0.0', 'localhost');
  }
  return fallbackOrigin;
}

export interface AuthenticatedUserContext {
  userId: string;
  email?: string;
  accessToken?: string;
  isVerifiedSupabase: boolean;
}

function getSupabasePublicEnv(): { url: string; anonKey: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function createSupabaseUserClient(userJwt: string): SupabaseClient | null {
  const env = getSupabasePublicEnv();
  if (!env || !userJwt) return null;
  return createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${userJwt}`,
      },
    },
  });
}

/**
 * Server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Never call or import this in browser/client code.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function extractBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = request.cookies.get('nikdhara_sb_access_token')?.value?.trim();
  if (cookieToken) return cookieToken;
  return null;
}

/**
 * Resolves the authenticated NIKDHARA user from the Supabase JWT.
 * Never trusts an unverified client-supplied userId in production.
 */
export async function resolveAuthenticatedRequestUser(
  request: NextRequest
): Promise<AuthenticatedUserContext | null> {
  const jwt = extractBearerToken(request);
  const env = getSupabasePublicEnv();

  if (jwt && env) {
    try {
      const client = createClient(env.url, env.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.auth.getUser(jwt);
      if (!error && data?.user?.id) {
        return {
          userId: data.user.id,
          email: data.user.email || undefined,
          accessToken: jwt,
          isVerifiedSupabase: true,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  // Fallback for local/on-device NIKDHARA profiles when no Supabase JWT is active.
  // Prefix with `local:` so it can never collide with or access any Supabase `auth.users` UUID.
  const localHeader = request.headers.get('x-nikdhara-local-user')?.trim();
  if (localHeader && /^[a-zA-Z0-9_-]{3,64}$/.test(localHeader)) {
    return {
      userId: `local:${localHeader}`,
      isVerifiedSupabase: false,
    };
  }

  return null;
}
