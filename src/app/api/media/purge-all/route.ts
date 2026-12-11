import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { getValidDriveAccessTokenForUser } from '@/lib/gdrive-server';
import {
  createSupabaseAdminClient,
  createSupabaseUserClient,
  gdriveOptionsResponse,
  resolveAuthenticatedRequestUser,
} from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export type PurgeCategory =
  | 'media'
  | 'videos'
  | 'photos'
  | 'documents'
  | 'tickets'
  | 'stays'
  | 'transport'
  | 'expenses'
  | 'checklists'
  | 'notes'
  | 'places'
  | 'archives';

export type PurgeTarget = 'supabase' | 'drive' | 'both';

const EXPECTED_CONFIRM: Record<PurgeCategory, string> = {
  media: 'DELETE ALL MEDIA',
  videos: 'DELETE ALL VIDEOS',
  photos: 'DELETE ALL PHOTOS',
  documents: 'DELETE ALL DOCUMENTS',
  tickets: 'DELETE ALL TICKETS',
  stays: 'DELETE ALL STAYS',
  transport: 'DELETE ALL TRANSPORT',
  expenses: 'DELETE ALL EXPENSES',
  checklists: 'DELETE ALL CHECKLISTS',
  notes: 'DELETE ALL NOTES',
  places: 'DELETE ALL PLACES',
  archives: 'DELETE ALL ARCHIVES',
};

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

async function collectDriveFolderTree(
  accessToken: string,
  folderId: string,
  opts?: { onlyFolderName?: string }
): Promise<{ fileIds: string[]; folderIds: string[] }> {
  const fileIds: string[] = [];
  const folderIds: string[] = [];
  let pageToken: string | undefined;

  do {
    const q = `'${folderId}' in parents and trashed = false`;
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('q', q);
    url.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType)');
    url.searchParams.set('pageSize', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const listRes = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!listRes.ok) break;
    const listJson = (await listRes.json()) as {
      nextPageToken?: string;
      files?: Array<{ id: string; name: string; mimeType: string }>;
    };

    for (const item of listJson.files || []) {
      if (item.mimeType === 'application/vnd.google-apps.folder') {
        if (opts?.onlyFolderName && item.name !== opts.onlyFolderName) {
          // Still recurse inside day/trip folders to find nested matching folders (e.g. 'Documents')
          const sub = await collectDriveFolderTree(accessToken, item.id, opts);
          fileIds.push(...sub.fileIds);
          folderIds.push(...sub.folderIds);
        } else {
          const sub = await collectDriveFolderTree(accessToken, item.id);
          fileIds.push(...sub.fileIds);
          folderIds.push(...sub.folderIds, item.id);
        }
      } else if (!opts?.onlyFolderName) {
        fileIds.push(item.id);
      }
    }
    pageToken = listJson.nextPageToken;
  } while (pageToken);

  return { fileIds, folderIds };
}

async function listAllSupabaseBucketPaths(
  sb: NonNullable<ReturnType<typeof createSupabaseUserClient>>,
  bucket: string,
  prefix: string
): Promise<string[]> {
  const paths: string[] = [];
  const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !data) return paths;
  for (const entry of data) {
    const full = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id === null) {
      const nested = await listAllSupabaseBucketPaths(sb, bucket, full);
      paths.push(...nested);
    } else {
      paths.push(full);
    }
  }
  return paths;
}

function isMediaTripNoteContent(content: string, mode: 'media' | 'videos' | 'photos' = 'media'): boolean {
  if (!content) return false;
  const lower = content.toLowerCase();
  const isVideo =
    lower.includes('"mediatype":"video"') ||
    lower.includes('"videoduration"') ||
    lower.includes('data:video/') ||
    lower.includes('.mp4') ||
    lower.includes('.mov');
  const isPhoto =
    lower.includes('"mediatype":"photo"') ||
    lower.includes('data:image/') ||
    lower.includes('/api/media') ||
    lower.includes('/api/gdrive/download') ||
    (!isVideo && (lower.includes('"originalmediaurl"') || lower.includes('"thumbnailurl"')));
  if (mode === 'videos') return isVideo;
  if (mode === 'photos') return isPhoto;
  return isVideo || isPhoto;
}

export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    category?: PurgeCategory;
    target?: PurgeTarget;
    confirmText?: string;
    stream?: boolean;
  };

  const category: PurgeCategory =
    body.category && body.category in EXPECTED_CONFIRM ? body.category : 'media';
  const target: PurgeTarget =
    body.target === 'supabase' || body.target === 'drive' || body.target === 'both'
      ? body.target
      : 'both';

  const requiredConfirm = EXPECTED_CONFIRM[category];
  if (body.confirmText !== requiredConfirm) {
    return NextResponse.json(
      { ok: false, error: `Confirmation text "${requiredConfirm}" is required.` },
      { status: 400 }
    );
  }

  const includeDrive = target === 'drive' || target === 'both';
  const includeSupabase = target === 'supabase' || target === 'both';

  const wantsStream =
    body.stream === true ||
    request.headers.get('accept')?.includes('application/x-ndjson');

  const runPurge = async (emit: (event: Record<string, unknown>) => void) => {
    emit({
      type: 'stage',
      stage: 'scanning',
      message: `Scanning ${category} in ${
        target === 'both'
          ? 'Google Drive & Supabase'
          : target === 'drive'
            ? 'Google Drive'
            : 'Supabase'
      }...`,
    });

    // 1. Discover Google Drive items (for media, documents, archives)
    let driveToken: string | null = null;
    let driveError: string | null = null;
    const driveFileIds: string[] = [];
    const driveFolderIds: string[] = [];

    if (
      includeDrive &&
      (category === 'media' ||
        category === 'videos' ||
        category === 'photos' ||
        category === 'documents' ||
        category === 'archives')
    ) {
      try {
        const tok = await getValidDriveAccessTokenForUser(auth.userId, auth.accessToken);
        driveToken = tok.accessToken;
        const seenDriveIds = new Set<string>();
        const addDriveFile = (id: string) => {
          if (id && !seenDriveIds.has(id)) {
            seenDriveIds.add(id);
            driveFileIds.push(id);
          }
        };

        const rootRes = await fetch(
          `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
            `'root' in parents and name = 'NIKDHARA' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
          )}&fields=files(id)&pageSize=5`,
          { headers: { Authorization: `Bearer ${driveToken}` } }
        );
        if (rootRes.ok) {
          const rootJson = (await rootRes.json()) as { files?: Array<{ id: string }> };
          const targetSubfolder = category === 'archives' ? 'Trip Archives' : 'Memories';
          for (const rootFolder of rootJson.files || []) {
            const subRes = await fetch(
              `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
                `'${rootFolder.id}' in parents and name = '${targetSubfolder}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
              )}&fields=files(id)&pageSize=5`,
              { headers: { Authorization: `Bearer ${driveToken}` } }
            );
            if (subRes.ok) {
              const subJson = (await subRes.json()) as { files?: Array<{ id: string }> };
              for (const folder of subJson.files || []) {
                const onlyFolder =
                  category === 'documents'
                    ? 'Documents'
                    : category === 'videos'
                      ? 'Videos'
                      : category === 'photos'
                        ? 'Photos'
                        : undefined;
                const tree = onlyFolder
                  ? await collectDriveFolderTree(driveToken, folder.id, { onlyFolderName: onlyFolder })
                  : await collectDriveFolderTree(driveToken, folder.id);
                for (const fid of tree.fileIds) addDriveFile(fid);
                driveFolderIds.push(...tree.folderIds);
              }
            }
          }
        }

        // Also catch any NIKDHARA-created video/photo files anywhere in Drive (drive.file scope)
        if (category === 'media' || category === 'videos' || category === 'photos') {
          const mimeFilter =
            category === 'videos'
              ? `mimeType contains 'video/'`
              : category === 'photos'
                ? `mimeType contains 'image/'`
                : `(mimeType contains 'video/' or mimeType contains 'image/')`;
          let pageToken: string | undefined;
          do {
            const url = new URL('https://www.googleapis.com/drive/v3/files');
            url.searchParams.set('q', `${mimeFilter} and trashed = false`);
            url.searchParams.set('fields', 'nextPageToken,files(id)');
            url.searchParams.set('pageSize', '100');
            if (pageToken) url.searchParams.set('pageToken', pageToken);
            const extraRes = await fetch(url.toString(), {
              headers: { Authorization: `Bearer ${driveToken}` },
            });
            if (!extraRes.ok) break;
            const extraJson = (await extraRes.json()) as {
              nextPageToken?: string;
              files?: Array<{ id: string }>;
            };
            for (const f of extraJson.files || []) addDriveFile(f.id);
            pageToken = extraJson.nextPageToken;
          } while (pageToken);
        }
      } catch (err) {
        driveError = err instanceof Error ? err.message : 'Google Drive not connected';
      }
    }

    // 2. Discover Supabase items
    const sb =
      includeSupabase
        ? (auth.accessToken ? createSupabaseUserClient(auth.accessToken) : null) ||
          createSupabaseAdminClient()
        : null;

    let supabasePaths: string[] = [];
    let supabaseBucket = 'nikdhara-private-media';
    let supabaseDbIds: string[] = [];
    let supabaseSecondaryDbIds: string[] = [];
    let gdriveBackupRecordIds: string[] = [];

    if (sb && includeSupabase) {
      const { data: userTrips } = await sb.from('trips').select('id').eq('user_id', auth.userId);
      const tripIds = (userTrips || []).map((t: any) => t.id);

      if (category === 'media' || category === 'videos' || category === 'photos') {
        supabaseBucket = 'nikdhara-private-media';
        const allPaths = await listAllSupabaseBucketPaths(sb, supabaseBucket, auth.userId);
        if (category === 'media') {
          supabasePaths = allPaths;
        } else {
          const { data: encRows } = await sb
            .from('encrypted_media_objects')
            .select('storage_path, mime_type')
            .eq('user_id', auth.userId);
          const wantedPrefix = category === 'videos' ? 'video/' : 'image/';
          const matchingPaths = new Set(
            (encRows || [])
              .filter((r: any) => String(r.mime_type || '').startsWith(wantedPrefix))
              .map((r: any) => String(r.storage_path || ''))
          );
          supabasePaths = allPaths.filter((p) => matchingPaths.has(p));
        }
        if (tripIds.length > 0) {
          const { data: notes } = await sb
            .from('trip_notes')
            .select('id, content')
            .in('trip_id', tripIds);
          supabaseDbIds = (notes || [])
            .filter((n: any) => isMediaTripNoteContent(String(n.content || ''), category))
            .map((n: any) => n.id);
        }
      } else if (category === 'documents') {
        supabaseBucket = 'trip-documents';
        supabasePaths = await listAllSupabaseBucketPaths(sb, supabaseBucket, auth.userId);
        if (tripIds.length > 0) {
          const { data: docs } = await sb
            .from('booking_documents')
            .select('id')
            .in('trip_id', tripIds);
          supabaseDbIds = (docs || []).map((d: any) => d.id);
        }
      } else if (category === 'tickets' && tripIds.length > 0) {
        const { data: bookings } = await sb
          .from('bookings')
          .select('id')
          .in('trip_id', tripIds);
        supabaseDbIds = (bookings || []).map((b: any) => b.id);
      } else if (category === 'stays' && tripIds.length > 0) {
        const { data } = await sb.from('accommodation_stays').select('id').in('trip_id', tripIds);
        supabaseDbIds = (data || []).map((r: any) => r.id);
      } else if (category === 'transport' && tripIds.length > 0) {
        const { data } = await sb.from('transport_legs').select('id').in('trip_id', tripIds);
        supabaseDbIds = (data || []).map((r: any) => r.id);
      } else if (category === 'expenses' && tripIds.length > 0) {
        const { data: exps } = await sb.from('expenses').select('id').in('trip_id', tripIds);
        supabaseDbIds = (exps || []).map((r: any) => r.id);
        const { data: cats } = await sb
          .from('budget_categories')
          .select('id')
          .in('trip_id', tripIds);
        supabaseSecondaryDbIds = (cats || []).map((r: any) => r.id);
      } else if (category === 'checklists' && tripIds.length > 0) {
        const { data } = await sb.from('checklist_items').select('id').in('trip_id', tripIds);
        supabaseDbIds = (data || []).map((r: any) => r.id);
      } else if (category === 'notes' && tripIds.length > 0) {
        const { data: notes } = await sb
          .from('trip_notes')
          .select('id, content')
          .in('trip_id', tripIds);
        supabaseDbIds = (notes || [])
          .filter((n: any) => !isMediaTripNoteContent(String(n.content || '')))
          .map((n: any) => n.id);
      } else if (category === 'places' && tripIds.length > 0) {
        const { data } = await sb.from('places').select('id').in('trip_id', tripIds);
        supabaseDbIds = (data || []).map((r: any) => r.id);
      } else if (category === 'archives') {
        supabaseBucket = 'trip-archives';
        supabasePaths = await listAllSupabaseBucketPaths(sb, supabaseBucket, auth.userId);
        const { data } = await sb
          .from('trip_archives')
          .select('id')
          .eq('user_id', auth.userId);
        supabaseDbIds = (data || []).map((r: any) => r.id);
      }

      if (category === 'media' || category === 'videos' || category === 'photos' || category === 'documents') {
        const { data: gdriveRows } = await sb
          .from('gdrive_backup_records')
          .select('id, mime_type, drive_folder_path')
          .eq('user_id', auth.userId);
        gdriveBackupRecordIds = (gdriveRows || [])
          .filter((r: any) => {
            const mime = String(r.mime_type || '');
            const fp = String(r.drive_folder_path || '');
            if (category === 'documents') {
              return mime === 'application/pdf' || fp.includes('/Documents');
            }
            if (category === 'videos') {
              return mime.startsWith('video/') || fp.includes('/Videos');
            }
            if (category === 'photos') {
              return mime.startsWith('image/') || fp.includes('/Photos');
            }
            return mime.startsWith('image/') || mime.startsWith('video/') || fp.includes('/Memories/');
          })
          .map((r: any) => r.id);
      }
    }

    // 3. Local Vault discovery (.yatra-media-vault + legacy tmpdir)
    const vaultDirs = [
      path.join(process.cwd(), '.yatra-media-vault'),
      path.join(os.tmpdir(), 'yatra-media-vault'),
    ];
    let localVaultFiles: string[] = [];
    if (
      (category === 'media' || category === 'videos' || category === 'photos') &&
      !process.env.VERCEL &&
      !process.env.AWS_LAMBDA_FUNCTION_NAME
    ) {
      for (const dir of vaultDirs) {
        if (!fs.existsSync(dir)) continue;
        const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile());
        for (const e of entries) {
          const isVid = /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(e.name);
          if (category === 'videos' && !isVid) continue;
          if (category === 'photos' && isVid) continue;
          localVaultFiles.push(path.join(dir, e.name));
        }
      }
    }

    const driveTotal = driveFileIds.length;
    const supabaseTotal =
      supabasePaths.length + supabaseDbIds.length + supabaseSecondaryDbIds.length;
    const localVaultTotal = localVaultFiles.length;
    const totalItems = driveTotal + supabaseTotal + localVaultTotal;

    let driveDeleted = 0;
    let supabaseStorageObjectsDeleted = 0;
    let supabaseDbRowsDeleted = 0;
    let gdriveBackupRecordsDeleted = 0;
    let localVaultFilesDeleted = 0;

    const emitProgress = (currentTarget: string) => {
      emit({
        type: 'progress',
        currentTarget,
        totalItems,
        deletedCount:
          driveDeleted +
          supabaseStorageObjectsDeleted +
          supabaseDbRowsDeleted +
          localVaultFilesDeleted,
        driveTotal,
        driveDeleted,
        supabaseTotal,
        supabaseDeleted: supabaseStorageObjectsDeleted + supabaseDbRowsDeleted,
        localVaultTotal,
        localVaultDeleted: localVaultFilesDeleted,
      });
    };

    emit({
      type: 'totals',
      totalItems,
      driveTotal,
      supabaseTotal,
      localVaultTotal,
    });

    // Execute Drive deletions in parallel batches of 5
    if (includeDrive && driveToken && driveFileIds.length > 0) {
      for (let i = 0; i < driveFileIds.length; i += 5) {
        const chunk = driveFileIds.slice(i, i + 5);
        await Promise.all(
          chunk.map(async (fid) => {
            const delRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}`,
              {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${driveToken}` },
              }
            );
            if (delRes.ok || delRes.status === 204 || delRes.status === 404) {
              driveDeleted++;
            }
          })
        );
        emitProgress('Google Drive');
      }
      for (let i = 0; i < driveFolderIds.length; i += 5) {
        const chunk = driveFolderIds.slice(i, i + 5);
        await Promise.all(
          chunk.map((fid) =>
            fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${driveToken}` },
            }).catch(() => {})
          )
        );
      }
    }

    // Execute Supabase deletions
    if (sb && includeSupabase) {
      for (let i = 0; i < supabasePaths.length; i += 50) {
        const chunk = supabasePaths.slice(i, i + 50);
        const { error } = await sb.storage.from(supabaseBucket).remove(chunk);
        if (!error) supabaseStorageObjectsDeleted += chunk.length;
        emitProgress('Supabase Storage');
      }

      if (category === 'media') {
        await sb.from('encrypted_media_objects').delete().eq('user_id', auth.userId);
        await sb.from('media_migration_inventory').delete().eq('user_id', auth.userId);
      }

      if (gdriveBackupRecordIds.length > 0) {
        await sb.from('gdrive_backup_records').delete().in('id', gdriveBackupRecordIds);
        gdriveBackupRecordsDeleted = gdriveBackupRecordIds.length;
      }

      const tableMap: Record<PurgeCategory, string | null> = {
        media: 'trip_notes',
        videos: 'trip_notes',
        photos: 'trip_notes',
        documents: 'booking_documents',
        tickets: 'bookings',
        stays: 'accommodation_stays',
        transport: 'transport_legs',
        expenses: 'expenses',
        checklists: 'checklist_items',
        notes: 'trip_notes',
        places: 'places',
        archives: 'trip_archives',
      };
      const primaryTable = tableMap[category];
      if (primaryTable && supabaseDbIds.length > 0) {
        for (let i = 0; i < supabaseDbIds.length; i += 50) {
          const chunk = supabaseDbIds.slice(i, i + 50);
          await sb.from(primaryTable).delete().in('id', chunk);
          supabaseDbRowsDeleted += chunk.length;
          emitProgress('Supabase Database');
        }
      }

      if (supabaseSecondaryDbIds.length > 0) {
        const secondaryTable =
          category === 'expenses' ? 'budget_categories' : null;
        if (secondaryTable) {
          for (let i = 0; i < supabaseSecondaryDbIds.length; i += 50) {
            const chunk = supabaseSecondaryDbIds.slice(i, i + 50);
            await sb.from(secondaryTable).delete().in('id', chunk);
            supabaseDbRowsDeleted += chunk.length;
            emitProgress('Supabase Database');
          }
        }
      }
    }

    // Execute Local Vault deletions
    if (localVaultFiles.length > 0) {
      for (let i = 0; i < localVaultFiles.length; i++) {
        const p = localVaultFiles[i];
        if (fs.existsSync(p)) {
          fs.unlinkSync(p);
          localVaultFilesDeleted++;
        }
        if (i % 25 === 0 || i === localVaultFiles.length - 1) {
          emitProgress('Local Vault');
        }
      }
    }

    const result = {
      type: 'done',
      ok: true,
      category,
      target,
      driveError,
      deleted: {
        driveFilesDeleted: driveDeleted,
        supabaseStorageObjectsDeleted,
        supabaseDbRowsDeleted,
        supabaseMediaNotesDeleted: category === 'media' ? supabaseDbRowsDeleted : 0,
        gdriveBackupRecordsDeleted,
        localVaultFilesDeleted,
      },
      totals: {
        totalItems,
        driveTotal,
        supabaseTotal,
        localVaultTotal,
      },
    };
    emit(result);
    return result;
  };

  if (!wantsStream) {
    const result = await runPurge(() => {});
    return NextResponse.json(result);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        await runPurge((event) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        });
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              type: 'error',
              ok: false,
              error: err instanceof Error ? err.message : 'Purge failed',
            })}\n`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
