import { NextRequest, NextResponse } from 'next/server';
import { revokeAndDisconnectDriveForUser } from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Authentication required to disconnect Google Drive.' },
      { status: 401 }
    );
  }
  await revokeAndDisconnectDriveForUser(auth.userId, auth.accessToken);
  return NextResponse.json({ ok: true, connected: false });
}
