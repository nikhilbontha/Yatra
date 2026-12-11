import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseMigrationDriver, reconcileMediaMigration } from '@/lib/media-migration-server';
import { gdriveOptionsResponse, resolveAuthenticatedRequestUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function OPTIONS() {
  return gdriveOptionsResponse();
}

export async function GET(request: NextRequest) {
  const auth = await resolveAuthenticatedRequestUser(request);
  if (!auth) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  try {
    const driver = createSupabaseMigrationDriver(auth.accessToken);
    const summary = await reconcileMediaMigration(auth.userId, driver);
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Reconciliation failed' },
      { status: 500 }
    );
  }
}
