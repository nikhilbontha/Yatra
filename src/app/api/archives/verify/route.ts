import { NextRequest, NextResponse } from 'next/server';
import { getValidDriveAccessTokenForUser } from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';
import { getArchiveServiceClient } from '../route';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

/**
 * Independently verifies both the Supabase Storage copy and Google Drive copy
 * before transitioning `trip_archives.status` to `'completed'`.
 */
export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const client = getArchiveServiceClient(auth.accessToken);
  if (!client) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as { archiveId?: string };
  if (!body.archiveId) {
    return NextResponse.json({ error: 'Missing archiveId.' }, { status: 400 });
  }

  const { data: archive, error: fetchErr } = await client
    .from('trip_archives')
    .select('*')
    .eq('id', body.archiveId)
    .eq('user_id', auth.userId)
    .single();

  if (fetchErr || !archive) {
    return NextResponse.json({ error: 'Archive record not found.' }, { status: 404 });
  }

  const now = new Date().toISOString();
  let supabaseVerified = false;
  let driveVerified = false;
  const errors: string[] = [];

  // 1. Independently verify Supabase private Storage object
  if (archive.supabase_storage_path) {
    try {
      const pathParts = String(archive.supabase_storage_path).split('/');
      const fileName = pathParts.pop() || '';
      const folderPath = pathParts.join('/');
      const { data: listed, error: listErr } = await client.storage
        .from(archive.supabase_bucket || 'trip-archives')
        .list(folderPath, { search: fileName, limit: 10 });
      const match = (listed || []).find((f) => f.name === fileName);
      const listedSize = Number((match?.metadata as { size?: number } | undefined)?.size || 0);
      const expectedSize = Number(archive.archive_size || 0);
      if (!listErr && match && (listedSize === 0 || expectedSize === 0 || listedSize === expectedSize)) {
        supabaseVerified = true;
      } else if (!listErr && match && listedSize !== expectedSize) {
        errors.push(`Supabase Storage size mismatch (expected ${expectedSize}, got ${listedSize}).`);
      } else {
        errors.push(listErr?.message || 'Supabase Storage archive object not found.');
      }
    } catch (err: any) {
      errors.push(err?.message || 'Supabase Storage verification failed.');
    }
  } else {
    errors.push('Missing supabase_storage_path.');
  }

  // 2. Independently verify Google Drive object
  if (archive.drive_file_id) {
    try {
      const { accessToken } = await getValidDriveAccessTokenForUser(auth.userId, auth.accessToken);
      const driveRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          archive.drive_file_id
        )}?fields=id,size,trashed`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (driveRes.ok) {
        const meta = (await driveRes.json()) as { id?: string; size?: string; trashed?: boolean };
        const driveSize = Number(meta.size || 0);
        const expectedSize = Number(archive.archive_size || 0);
        if (
          meta.id &&
          !meta.trashed &&
          driveSize > 0 &&
          (expectedSize === 0 || driveSize === expectedSize)
        ) {
          driveVerified = true;
        } else if (meta.id && !meta.trashed && expectedSize > 0 && driveSize !== expectedSize) {
          errors.push(`Google Drive size mismatch (expected ${expectedSize}, got ${driveSize}).`);
        } else {
          errors.push('Google Drive archive file is trashed or empty.');
        }
      } else {
        errors.push(`Google Drive verification returned HTTP ${driveRes.status}.`);
      }
    } catch (err: any) {
      errors.push(err?.message || 'Google Drive verification failed.');
    }
  } else {
    errors.push('Missing drive_file_id.');
  }

  const hasValidChecksum = Boolean(archive.checksum_sha256) && Number(archive.archive_size || 0) > 0;
  const hasMissingMedia = Array.isArray(archive.missing_media) && archive.missing_media.length > 0;

  let nextStatus: string = 'failed';
  if (supabaseVerified && driveVerified && hasValidChecksum) {
    nextStatus = hasMissingMedia ? 'partial' : 'completed';
  } else if (supabaseVerified || driveVerified) {
    nextStatus = 'partial';
  }

  const { data: updated, error: updateErr } = await client
    .from('trip_archives')
    .update({
      supabase_verified: supabaseVerified,
      supabase_verified_at: supabaseVerified ? now : null,
      drive_verified: driveVerified,
      drive_verified_at: driveVerified ? now : null,
      status: nextStatus,
      completed_at: nextStatus === 'completed' ? now : null,
      last_error: errors.length > 0 ? errors.join(' | ') : null,
      updated_at: now,
    })
    .eq('id', archive.id)
    .eq('user_id', auth.userId)
    .select('*')
    .single();

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: nextStatus === 'completed' || nextStatus === 'partial',
    archive: updated,
    supabaseVerified,
    driveVerified,
  });
}
