import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseMigrationDriver, runMediaMigrationBatch } from '@/lib/media-migration-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function POST(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as { batchSize?: number };
    const driver = createSupabaseMigrationDriver(auth.accessToken);
    const summary = await runMediaMigrationBatch(auth.userId, driver, {
      batchSize: Math.min(20, Math.max(1, Number(body.batchSize || 10))),
    });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Migration batch failed';
    const status = message.includes('already running') ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
