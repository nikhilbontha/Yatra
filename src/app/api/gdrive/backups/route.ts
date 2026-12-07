import { NextRequest, NextResponse } from 'next/server';
import {
  getValidDriveAccessTokenForUser,
  listUserNikdharaDriveFiles,
} from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Authentication required to list Google Drive backups.' },
      { status: 401 }
    );
  }

  try {
    const { accessToken, email } = await getValidDriveAccessTokenForUser(
      auth.userId,
      auth.accessToken
    );
    const files = await listUserNikdharaDriveFiles(accessToken);
    return NextResponse.json({
      ok: true,
      email,
      files,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list Drive backups';
    const status = message.includes('not connected') ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
