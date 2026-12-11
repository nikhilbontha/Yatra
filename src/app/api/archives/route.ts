import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export function getArchiveServiceClient(accessToken?: string) {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  if (url && serviceKey) {
    return createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  if (url && anonKey && accessToken) {
    return createClient(url, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
  }
  return null;
}

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const client = getArchiveServiceClient(auth.accessToken);
  if (!client) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const tripId = request.nextUrl.searchParams.get('tripId');
  let query = client
    .from('trip_archives')
    .select('*')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false });
  if (tripId) {
    query = query.eq('trip_id', tripId);
  }

  const { data, error } = await query;
  if (error) {
    if (
      error.code === 'PGRST205' ||
      error.code === '42P01' ||
      error.message?.includes('trip_archives')
    ) {
      return NextResponse.json({ ok: true, archives: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, archives: data || [] });
}

export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const client = getArchiveServiceClient(auth.accessToken);
  if (!client) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, any>;
  if (!body.tripId || !body.tripName || !body.archiveFilename || !body.idempotencyKey) {
    return NextResponse.json(
      { error: 'Missing required archive metadata fields.' },
      { status: 400 }
    );
  }

  // Never allow client payloads to self-declare 'completed', supabase_verified, or drive_verified.
  const requestedStatus = String(body.status || 'queued');
  const safeStatus =
    requestedStatus === 'completed' ? 'verifying' : requestedStatus;

  const now = new Date().toISOString();
  const row: Record<string, any> = {
    ...(body.id ? { id: body.id } : {}),
    user_id: auth.userId,
    trip_id: body.tripId,
    trip_name: String(body.tripName).slice(0, 140),
    archive_version: Number(body.archiveVersion || 1),
    archive_filename: String(body.archiveFilename),
    archive_format: body.archiveFormat === 'media_included' ? 'media_included' : 'manifest_only',
    idempotency_key: String(body.idempotencyKey),
    supabase_bucket: 'trip-archives',
    supabase_storage_path: body.supabaseStoragePath || null,
    drive_file_id: body.driveFileId || null,
    drive_folder_id: body.driveFolderId || null,
    archive_size: Number(body.archiveSize || 0),
    checksum_sha256: body.checksumSha256 || null,
    item_count: Number(body.itemCount || 0),
    photo_count: Number(body.photoCount || 0),
    video_count: Number(body.videoCount || 0),
    document_count: Number(body.documentCount || 0),
    missing_media: Array.isArray(body.missingMedia) ? body.missingMedia : [],
    status: safeStatus,
    last_error: body.lastError || null,
    restore_status: body.restoreStatus || null,
    last_restored_at: body.lastRestoredAt || null,
    snapshot_created_at: body.snapshotCreatedAt || now,
    updated_at: now,
  };

  const { data, error } = await client
    .from('trip_archives')
    .upsert(row, { onConflict: 'user_id,idempotency_key' })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, archive: data });
}
