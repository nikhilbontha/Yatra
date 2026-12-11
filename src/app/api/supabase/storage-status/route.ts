import { NextRequest, NextResponse } from 'next/server';
import {
  createSupabaseAdminClient,
  createSupabaseUserClient,
  gdriveOptionsResponse,
  resolveAuthenticatedRequestUser,
} from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

function measureJsonBytes(rows: unknown[] | null | undefined): number {
  if (!rows || rows.length === 0) return 0;
  try {
    return Buffer.byteLength(JSON.stringify(rows), 'utf8');
  } catch {
    return 0;
  }
}

async function measureBucketFolder(
  sb: NonNullable<ReturnType<typeof createSupabaseUserClient>>,
  bucket: string,
  prefix: string
): Promise<{ count: number; bytes: number }> {
  let count = 0;
  let bytes = 0;
  const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error || !data) return { count: 0, bytes: 0 };

  for (const entry of data) {
    const full = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id === null) {
      const sub = await measureBucketFolder(sb, bucket, full);
      count += sub.count;
      bytes += sub.bytes;
    } else {
      count++;
      bytes += Number((entry.metadata as { size?: number } | null)?.size || 0);
    }
  }
  return { count, bytes };
}

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: 'Authentication required.' },
      { status: 401 }
    );
  }

  const sb =
    (auth.accessToken ? createSupabaseUserClient(auth.accessToken) : null) ||
    createSupabaseAdminClient();
  if (!sb) {
    return NextResponse.json(
      { ok: false, error: 'Supabase client unavailable.' },
      { status: 503 }
    );
  }

  try {
    const { data: trips, error: tripsErr } = await sb
      .from('trips')
      .select('*')
      .eq('user_id', auth.userId);
    if (tripsErr) {
      throw new Error(`Failed to query trips: ${tripsErr.message}`);
    }

    const tripRows = trips || [];
    const tripIds = tripRows.map((t: any) => t.id);

    let tripDataBytes = measureJsonBytes(tripRows);
    let tripDataCount = tripRows.length;

    let notesBytes = 0;
    let notesCount = 0;
    let placesBytes = 0;
    let placesCount = 0;
    let docsDbBytes = 0;
    let docsDbCount = 0;

    if (tripIds.length > 0) {
      const [
        daysRes,
        itemsRes,
        transportRes,
        staysRes,
        expensesRes,
        budgetRes,
        checklistsRes,
        bookingsRes,
        notesRes,
        placesRes,
        docsRes,
      ] = await Promise.all([
        sb.from('itinerary_days').select('*').in('trip_id', tripIds),
        sb.from('itinerary_items').select('*').in('trip_id', tripIds),
        sb.from('transport_legs').select('*').in('trip_id', tripIds),
        sb.from('accommodation_stays').select('*').in('trip_id', tripIds),
        sb.from('expenses').select('*').in('trip_id', tripIds),
        sb.from('budget_categories').select('*').in('trip_id', tripIds),
        sb.from('checklist_items').select('*').in('trip_id', tripIds),
        sb.from('bookings').select('*').in('trip_id', tripIds),
        sb.from('trip_notes').select('*').in('trip_id', tripIds),
        sb.from('places').select('*').in('trip_id', tripIds),
        sb.from('booking_documents').select('*').in('trip_id', tripIds),
      ]);

      for (const r of [
        daysRes,
        itemsRes,
        transportRes,
        staysRes,
        expensesRes,
        budgetRes,
        checklistsRes,
        bookingsRes,
      ]) {
        const rows = r.data || [];
        tripDataCount += rows.length;
        tripDataBytes += measureJsonBytes(rows);
      }

      const noteRows = notesRes.data || [];
      notesCount = noteRows.length;
      notesBytes = measureJsonBytes(noteRows);

      const placeRows = placesRes.data || [];
      placesCount = placeRows.length;
      placesBytes = measureJsonBytes(placeRows);

      const docRows = docsRes.data || [];
      docsDbCount = docRows.length;
      docsDbBytes = measureJsonBytes(docRows);
    }

    const [docsBucket, archivesBucket, privateMediaBucket, archivesRes] = await Promise.all([
      measureBucketFolder(sb, 'trip-documents', auth.userId),
      measureBucketFolder(sb, 'trip-archives', auth.userId),
      measureBucketFolder(sb, 'nikdhara-private-media', auth.userId),
      sb
        .from('trip_archives')
        .select('id, archive_size, supabase_verified, supabase_storage_path')
        .eq('user_id', auth.userId),
    ]);

    const archiveRows =
      !archivesRes.error && archivesRes.data ? archivesRes.data : [];
    const archivesCount = Math.max(archivesBucket.count, archiveRows.filter((a: any) => a.supabase_verified || a.supabase_storage_path).length);
    const archivesBytes =
      archivesBucket.bytes > 0
        ? archivesBucket.bytes
        : archiveRows
            .filter((a: any) => a.supabase_verified || a.supabase_storage_path)
            .reduce((s: number, a: any) => s + Number(a.archive_size || 0), 0);

    const docsBytes = docsDbBytes + docsBucket.bytes;
    const docsCount = Math.max(docsDbCount, docsBucket.count);
    const privateMediaBytes = privateMediaBucket.bytes;
    const privateMediaCount = privateMediaBucket.count;

    const totalRecords =
      tripDataCount + notesCount + placesCount + docsDbCount + archivesCount + privateMediaCount;
    const totalBytes =
      tripDataBytes + notesBytes + placesBytes + docsBytes + archivesBytes + privateMediaBytes;

    return NextResponse.json({
      ok: true,
      connected: true,
      totalRecords,
      totalBytes,
      categories: {
        tripData: { count: tripDataCount, bytes: tripDataBytes },
        documents: { count: docsCount, bytes: docsBytes, bucketFiles: docsBucket.count },
        notes: { count: notesCount, bytes: notesBytes },
        places: { count: placesCount, bytes: placesBytes },
        archives: { count: archivesCount, bytes: archivesBytes },
        legacyMedia: { count: privateMediaCount, bytes: privateMediaBytes },
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to measure Supabase storage' },
      { status: 500 }
    );
  }
}
