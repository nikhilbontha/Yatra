import { NextResponse } from 'next/server';
import { inspectLocalMediaVaultInventory } from '@/lib/gdrive-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const inventory = inspectLocalMediaVaultInventory();
  return NextResponse.json(inventory);
}
