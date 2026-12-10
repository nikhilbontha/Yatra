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

    const streamMode = request.nextUrl.searchParams.get('stream') === '1';
    const rangeHeader = request.headers.get('range');
    if (streamMode || rangeHeader) {
      const mediaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...(rangeHeader ? { Range: rangeHeader } : {}),
          },
        }
      );
      if (!mediaRes.ok && mediaRes.status !== 206) {
        return NextResponse.json(
          { error: `Google Drive stream failed (${mediaRes.status})` },
          { status: mediaRes.status }
        );
      }
      const headers = new Headers();
      headers.set('Content-Type', mediaRes.headers.get('content-type') || 'application/octet-stream');
      const len = mediaRes.headers.get('content-length');
      if (len) headers.set('Content-Length', len);
      const cr = mediaRes.headers.get('content-range');
      if (cr) headers.set('Content-Range', cr);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Cache-Control', 'private, max-age=300');
      return new NextResponse(mediaRes.body, {
        status: mediaRes.status,
        headers,
      });
    }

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
