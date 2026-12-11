-- ==============================================================================
-- NIKDHARA — Migration 009: Safe Supabase-to-Google-Drive Media Migration
-- Tracks per-object inventory, SHA-256 checksums, independent Drive verification,
-- strictly gated Supabase deletion, and recoverable audit logs.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.media_migration_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  note_id UUID,
  source_bucket TEXT NOT NULL,
  source_path TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  file_size BIGINT NOT NULL DEFAULT 0,
  sha256_checksum TEXT,
  drive_file_id TEXT,
  drive_folder_id TEXT,
  drive_folder_path TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending',
    'checking_drive',
    'already_in_drive',
    'uploading',
    'uploaded',
    'verifying',
    'verified',
    'deleting_supabase',
    'completed',
    'failed',
    'needs_attention'
  )),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN (
    'unverified',
    'verified',
    'checksum_mismatch',
    'inaccessible',
    'missing_source'
  )),
  verified_at TIMESTAMPTZ,
  deleted_from_supabase_at TIMESTAMPTZ,
  supabase_bytes_freed BIGINT NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_migration_source_object UNIQUE (user_id, source_bucket, source_path)
);

CREATE INDEX IF NOT EXISTS idx_media_migration_user_status
  ON public.media_migration_inventory (user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_media_migration_user_sha256
  ON public.media_migration_inventory (user_id, sha256_checksum);

CREATE INDEX IF NOT EXISTS idx_media_migration_user_trip
  ON public.media_migration_inventory (user_id, trip_id);

ALTER TABLE public.media_migration_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own media migration inventory" ON public.media_migration_inventory;
CREATE POLICY "Users manage own media migration inventory"
  ON public.media_migration_inventory
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS set_media_migration_inventory_updated_at ON public.media_migration_inventory;
CREATE TRIGGER set_media_migration_inventory_updated_at
  BEFORE UPDATE ON public.media_migration_inventory
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Audit log table for timestamped migration events & errors
CREATE TABLE IF NOT EXISTS public.media_migration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  inventory_id UUID REFERENCES public.media_migration_inventory(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('audit', 'upload', 'verify', 'delete', 'reconcile')),
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warning', 'error')),
  message TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_migration_logs_user_created
  ON public.media_migration_logs (user_id, created_at DESC);

ALTER TABLE public.media_migration_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own media migration logs" ON public.media_migration_logs;
CREATE POLICY "Users view own media migration logs"
  ON public.media_migration_logs
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
