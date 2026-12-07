import { NextRequest, NextResponse } from 'next/server';
import {
  downloadFileFromGoogleDrive,
  getValidDriveAccessTokenForUser,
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
      { error: 'Authentication required to download Google Drive backups.' },
      { status: 401 }
    );
  }

  const fileId = request.nextUrl.searchParams.get('fileId');
  if (!fileId) {
    return NextResponse.json(
      { error: 'Missing fileId query parameter.' },
      { status: 400 }
    );
  }

  try {
    const { accessToken } = await getValidDriveAccessTokenForUser(
      auth.userId,
      auth.accessToken
    );
    const { bytes, mimeType, name, sha256Checksum } = await downloadFileFromGoogleDrive(
      accessToken,
      fileId
    );
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `inline; filename="${name.replace(/"/g, '')}"`,
        ...(sha256Checksum ? { 'X-Nikdhara-Sha256': sha256Checksum } : {}),
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google Drive download failed';
    const status = message.includes('not connected') ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
