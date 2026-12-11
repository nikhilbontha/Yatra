import { NextRequest, NextResponse } from 'next/server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';
import { getArchiveServiceClient } from '../route';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

/**
 * Issues a server-authorized signed upload URL for the private `trip-archives` bucket
 * scoped strictly to `<auth.userId>/<tripId>/v<archiveVersion>/<filename>`.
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

  const body = (await request.json().catch(() => ({}))) as {
    tripId?: string;
    archiveVersion?: number;
    archiveFilename?: string;
  };
  if (!body.tripId || !body.archiveFilename) {
    return NextResponse.json({ error: 'Missing tripId or archiveFilename.' }, { status: 400 });
  }

  const safeFilename = body.archiveFilename.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const version = Math.max(1, Number(body.archiveVersion || 1));
  const objectPath = `${auth.userId}/${body.tripId}/v${version}/${safeFilename}`;

  const { data, error } = await client.storage
    .from('trip-archives')
    .createSignedUploadUrl(objectPath, { upsert: true });

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || 'Could not create signed archive upload URL.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    bucket: 'trip-archives',
    objectPath,
    signedUrl: data.signedUrl,
    token: data.token,
  });
}
