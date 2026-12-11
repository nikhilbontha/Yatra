-- NIKDHARA Production Storage Architecture (Final Phase 2 Design)
-- Compatible with both fresh databases and databases with an earlier draft-008 table.
-- Safe to run repeatedly (idempotent). Take a Supabase backup before applying.

-- =============================================================================
-- 1. TRIP ARCHIVES TABLE (Fresh creation + safe draft-008 column/data upgrade)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.trip_archives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL,
  trip_name TEXT,
  archive_version INTEGER NOT NULL DEFAULT 1,
  archive_filename TEXT,
  archive_format TEXT NOT NULL DEFAULT 'manifest_only',
  idempotency_key TEXT,
  supabase_bucket TEXT NOT NULL DEFAULT 'trip-archives',
  supabase_storage_path TEXT,
  supabase_verified BOOLEAN NOT NULL DEFAULT FALSE,
  supabase_verified_at TIMESTAMPTZ,
  drive_file_id TEXT,
  drive_folder_id TEXT,
  drive_verified BOOLEAN NOT NULL DEFAULT FALSE,
  drive_verified_at TIMESTAMPTZ,
  archive_size BIGINT NOT NULL DEFAULT 0,
  checksum_sha256 TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  photo_count INTEGER NOT NULL DEFAULT 0,
  video_count INTEGER NOT NULL DEFAULT 0,
  document_count INTEGER NOT NULL DEFAULT 0,
  missing_media JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued',
  last_error TEXT,
  restore_status TEXT,
  last_restored_at TIMESTAMPTZ,
  snapshot_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add every required column safely if an earlier draft table already existed
ALTER TABLE public.trip_archives
  ADD COLUMN IF NOT EXISTS trip_name TEXT,
  ADD COLUMN IF NOT EXISTS archive_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS archive_filename TEXT,
  ADD COLUMN IF NOT EXISTS archive_format TEXT NOT NULL DEFAULT 'manifest_only',
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS supabase_bucket TEXT NOT NULL DEFAULT 'trip-archives',
  ADD COLUMN IF NOT EXISTS supabase_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS supabase_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS supabase_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS drive_file_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_folder_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS drive_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archive_size BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS item_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS photo_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS document_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS missing_media JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS restore_status TEXT,
  ADD COLUMN IF NOT EXISTS last_restored_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS snapshot_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill any legacy NULL/empty values before applying NOT NULL / UNIQUE constraints
UPDATE public.trip_archives
SET
  trip_name = COALESCE(NULLIF(trip_name, ''), 'Recovered Trip'),
  archive_filename = COALESCE(NULLIF(archive_filename, ''), 'trip_archive_v' || archive_version::text || '.zip'),
  idempotency_key = COALESCE(
    NULLIF(idempotency_key, ''),
    user_id::text || ':' || trip_id::text || ':v' || archive_version::text || ':' || id::text
  ),
  status = CASE
    WHEN status IN ('collecting', 'compressing') THEN 'generating'
    ELSE status
  END;

-- Safely resolve any duplicate (user_id, trip_id, archive_version) rows without deleting data
WITH ranked AS (
  SELECT
    id,
    user_id,
    trip_id,
    ROW_NUMBER() OVER (PARTITION BY user_id, trip_id ORDER BY created_at ASC, id ASC) AS seq
  FROM public.trip_archives
),
dupes AS (
  SELECT r.id, r.seq
  FROM ranked r
  JOIN (
    SELECT user_id, trip_id
    FROM public.trip_archives
    GROUP BY user_id, trip_id, archive_version
    HAVING COUNT(*) > 1
  ) d ON d.user_id = r.user_id AND d.trip_id = r.trip_id
)
UPDATE public.trip_archives t
SET archive_version = dupes.seq
FROM dupes
WHERE t.id = dupes.id AND t.archive_version <> dupes.seq;

ALTER TABLE public.trip_archives
  ALTER COLUMN trip_name SET NOT NULL,
  ALTER COLUMN archive_filename SET NOT NULL,
  ALTER COLUMN idempotency_key SET NOT NULL;

-- Drop ONLY known legacy status/format/size/verify CHECK constraints (preserve unrelated checks)
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND contype = 'c'
  LOOP
    IF c.conname IN (
      'trip_archives_status_check',
      'trip_archives_archive_format_check',
      'trip_archives_archive_size_check',
      'trip_archives_completed_requires_dual_verify'
    ) OR c.def ILIKE '%collecting%' OR c.def ILIKE '%compressing%' THEN
      EXECUTE format('ALTER TABLE public.trip_archives DROP CONSTRAINT IF EXISTS %I', c.conname);
    END IF;
  END LOOP;
END $$;

-- Idempotent CHECK & UNIQUE constraints
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_archive_format_check'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_archive_format_check
      CHECK (archive_format IN ('media_included', 'manifest_only'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_archive_size_check'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_archive_size_check
      CHECK (archive_size >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_status_check'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_status_check
      CHECK (
        status IN (
          'queued',
          'generating',
          'uploading',
          'verifying',
          'completed',
          'partial',
          'failed',
          'restore_in_progress',
          'restored'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_completed_requires_dual_verify'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_completed_requires_dual_verify
      CHECK (
        status <> 'completed'
        OR (
          supabase_verified = TRUE
          AND drive_verified = TRUE
          AND supabase_storage_path IS NOT NULL
          AND drive_file_id IS NOT NULL
          AND checksum_sha256 IS NOT NULL
          AND archive_size > 0
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_user_trip_version_key'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_user_trip_version_key UNIQUE (user_id, trip_id, archive_version);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.trip_archives'::regclass
      AND conname = 'trip_archives_user_idempotency_key'
  ) THEN
    ALTER TABLE public.trip_archives
      ADD CONSTRAINT trip_archives_user_idempotency_key UNIQUE (user_id, idempotency_key);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_trip_archives_user_trip
  ON public.trip_archives (user_id, trip_id, archive_version DESC);

CREATE INDEX IF NOT EXISTS idx_trip_archives_user_created
  ON public.trip_archives (user_id, created_at DESC);

-- RLS: Users can ONLY read their own archive records; writes/verifications are service-role server-only.
ALTER TABLE public.trip_archives ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own trip archives" ON public.trip_archives;
DROP POLICY IF EXISTS "Users read own trip archives" ON public.trip_archives;
CREATE POLICY "Users read own trip archives"
  ON public.trip_archives
  FOR SELECT
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP TRIGGER IF EXISTS set_trip_archives_updated_at ON public.trip_archives;
CREATE TRIGGER set_trip_archives_updated_at
  BEFORE UPDATE ON public.trip_archives
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================================================
-- 2. DOCUMENT METADATA & PATH OWNERSHIP ENFORCEMENT
-- =============================================================================
ALTER TABLE public.booking_documents
  ADD COLUMN IF NOT EXISTS storage_bucket TEXT NOT NULL DEFAULT 'trip-documents',
  ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS binary_verified BOOLEAN NOT NULL DEFAULT FALSE;

DROP POLICY IF EXISTS "Users can CRUD booking documents for their trips" ON public.booking_documents;
DROP POLICY IF EXISTS "Users CRUD own trip documents with path ownership" ON public.booking_documents;
CREATE POLICY "Users CRUD own trip documents with path ownership"
  ON public.booking_documents
  FOR ALL
  USING (
    auth.uid() IS NOT NULL
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND trip_id IN (SELECT id FROM public.trips WHERE user_id = auth.uid())
    AND split_part(storage_path, '/', 1) = auth.uid()::text
  );

-- =============================================================================
-- 3. PRIVATE STORAGE BUCKETS (Do not alter existing bucket size limits silently)
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'trip-documents',
  'trip-documents',
  FALSE,
  26214400, -- 25 MB (only applied if bucket does not exist)
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain']
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'trip-archives',
  'trip-archives',
  FALSE,
  524288000, -- 500 MB (only applied if bucket does not exist)
  ARRAY['application/zip', 'application/x-zip-compressed']
)
ON CONFLICT (id) DO NOTHING;

-- =============================================================================
-- 4. STORAGE RLS POLICIES
-- =============================================================================
DROP POLICY IF EXISTS "Users can upload their own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can read their own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users upload own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users read own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users update own trip documents" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own trip documents" ON storage.objects;

CREATE POLICY "Users upload own trip documents"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'trip-documents'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users read own trip documents"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'trip-documents'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users update own trip documents"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'trip-documents'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'trip-documents'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users delete own trip documents"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'trip-documents'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- trip-archives: ZERO client INSERT/UPDATE/DELETE policies (server-controlled via service role).
DROP POLICY IF EXISTS "Users upload own trip archives" ON storage.objects;
DROP POLICY IF EXISTS "Users read own trip archives" ON storage.objects;
DROP POLICY IF EXISTS "Users update own trip archives" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own trip archives" ON storage.objects;

-- =============================================================================
-- 5. RETRYABLE STORAGE CLEANUP QUEUE (Account Deletion Retention Workflow)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.storage_cleanup_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  bucket_id TEXT NOT NULL,
  object_path TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'user_account_deletion',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (bucket_id, object_path)
);

ALTER TABLE public.storage_cleanup_jobs ENABLE ROW LEVEL SECURITY;
-- Intentionally zero anon/authenticated policies: service-role server worker only.
