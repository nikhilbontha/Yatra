import { NextRequest, NextResponse } from 'next/server';
import {
  buildStandardNikdharaFolderSegments,
  getValidDriveAccessTokenForUser,
  sanitizeDriveSegment,
  uploadBufferToGoogleDrive,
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
    const { accessToken, email } = await getValidDriveAccessTokenForUser(
      auth.userId,
      auth.accessToken
    );
    const formData = await request.formData();

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Missing file in upload payload.' },
        { status: 400 }
      );
    }

    const tripName = sanitizeDriveSegment(
      String(formData.get('tripName') || 'General_Trip'),
      'General_Trip'
    );
    const dayLabel = sanitizeDriveSegment(
      String(formData.get('dayLabel') || 'Day_01'),
      'Day_01'
    );
    const variantRaw = String(formData.get('variant') || 'Images');
    const sha256Checksum = formData.get('sha256Checksum')
      ? String(formData.get('sha256Checksum'))
      : undefined;

    const category =
      variantRaw === 'Encrypted_Backups'
        ? 'encrypted_vault'
        : variantRaw === 'Full_Backup'
          ? 'full_backup'
          : variantRaw === 'Incremental_Backup'
            ? 'incremental_backup'
            : variantRaw === 'Recovery_Metadata'
              ? 'recovery_metadata'
              : variantRaw === 'Videos'
                ? 'video'
                : variantRaw === 'Documents'
                  ? 'document'
                  : 'photo';

    const folderSegments = buildStandardNikdharaFolderSegments({
      category,
      tripName,
      dayLabel,
    });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const verified = await uploadBufferToGoogleDrive({
      accessToken,
      fileName: file.name || `memory_${Date.now()}.bin`,
      mimeType: file.type || 'application/octet-stream',
      bytes,
      folderSegments,
      userId: auth.userId,
      sha256Checksum,
      useResumable: bytes.byteLength > 4 * 1024 * 1024,
    });

    return NextResponse.json({
      ok: true,
      email,
      folderPath: folderSegments.join('/'),
      alreadyExists: Boolean(verified.alreadyExists),
      message: verified.alreadyExists
        ? 'Already saved/backed up to Google Drive.'
        : 'Saved to Google Drive.',
      file: verified,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google Drive upload failed';
    const status = message.includes('not connected') ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
