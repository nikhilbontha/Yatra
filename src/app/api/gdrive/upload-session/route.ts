import { NextRequest, NextResponse } from 'next/server';
import {
  buildStandardNikdharaFolderSegments,
  ensureNikdharaMemoryFolderPath,
  getValidDriveAccessTokenForUser,
  sanitizeDriveSegment,
} from '@/lib/gdrive-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Authentication required for Google Drive upload.' },
      { status: 401 }
    );
  }

  try {
    const { accessToken } = await getValidDriveAccessTokenForUser(
      auth.userId,
      auth.accessToken
    );
    const body = (await request.json().catch(() => ({}))) as {
      fileName?: string;
      mimeType?: string;
      tripName?: string;
      dayLabel?: string;
      variant?: string;
      sha256Checksum?: string;
    };

    const fileName = (body.fileName || 'memory.mp4').trim();
    const mimeType = (body.mimeType || 'application/octet-stream').trim();
    const tripName = sanitizeDriveSegment(body.tripName || 'General_Trip', 'General_Trip');
    const dayLabel = sanitizeDriveSegment(body.dayLabel || 'Day_01', 'Day_01');
    const variantRaw = String(body.variant || 'Videos');
    const category =
      variantRaw === 'Trip_Archives'
        ? 'trip_archive'
        : variantRaw === 'Videos'
          ? 'video'
          : variantRaw === 'Documents'
            ? 'document'
            : 'photo';

    const segments = buildStandardNikdharaFolderSegments({
      tripName,
      dayLabel,
      category,
    });
    const folderId = await ensureNikdharaMemoryFolderPath(accessToken, segments, auth.userId);
    const folderPath = `/${segments.join('/')}`;

    const origin = request.headers.get('origin') || request.nextUrl.origin;
    const initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,md5Checksum,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          ...(origin ? { Origin: origin } : {}),
        },
        body: JSON.stringify({
          name: fileName,
          parents: [folderId],
          appProperties: body.sha256Checksum
            ? { nikdharaSha256: body.sha256Checksum }
            : undefined,
        }),
      }
    );

    if (!initRes.ok) {
      const text = await initRes.text().catch(() => '');
      throw new Error(`Google Drive upload session init failed (${initRes.status}): ${text}`);
    }

    const uploadUrl = initRes.headers.get('location');
    if (!uploadUrl) {
      throw new Error('Google Drive did not return a resumable upload URL.');
    }

    return NextResponse.json({ uploadUrl, folderPath });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not start Drive upload session';
    const status = message.includes('not connected') ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
