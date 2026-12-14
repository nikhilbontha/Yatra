import { NextRequest, NextResponse } from 'next/server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';
import { getArchiveServiceClient } from '../route';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

/**
 * Issues a short-lived signed download URL for the user's verified Supabase Storage archive copy.
 */
export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const archiveId = request.nextUrl.searchParams.get('archiveId');
  if (!archiveId) {
    return NextResponse.json({ error: 'Missing archiveId.' }, { status: 400 });
  }

  const client = getArchiveServiceClient(auth.accessToken);
  if (!client) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 500 });
  }

  const { data: archive, error } = await client
    .from('trip_archives')
    .select('id, user_id, supabase_bucket, supabase_storage_path, archive_filename')
    .eq('id', archiveId)
    .eq('user_id', auth.userId)
    .single();

  if (error || !archive?.supabase_storage_path) {
    return NextResponse.json({ error: 'Supabase Storage archive copy not found.' }, { status: 404 });
  }

  const { data: signed, error: signErr } = await client.storage
    .from(archive.supabase_bucket || 'trip-archives')
    .createSignedUrl(archive.supabase_storage_path, 60, {
      download: archive.archive_filename || true,
    });

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message || 'Could not create signed download URL.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, signedUrl: signed.signedUrl });
}
