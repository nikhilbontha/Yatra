import { NextRequest, NextResponse } from 'next/server';
import { auditMediaMigration, createSupabaseMigrationDriver } from '@/lib/media-migration-server';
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
    const driver = createSupabaseMigrationDriver(auth.accessToken);
    const summary = await auditMediaMigration(auth.userId, driver);
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Migration audit failed' },
      { status: 500 }
    );
  }
}
