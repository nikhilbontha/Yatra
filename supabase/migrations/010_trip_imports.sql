-- ============================================================================
-- Migration 010: AI Trip Imports (Held / Archived / Added-to-Trip Drafts)
-- DRAFT MIGRATION — DO NOT RUN AUTOMATICALLY AGAINST PRODUCTION WITHOUT REVIEW
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.trip_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Untitled AI Travel Plan',
  source_content TEXT NOT NULL,
  extracted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (status IN (
      'processing',
      'needs_review',
      'held',
      'archived_for_later',
      'added_to_trip',
      'failed'
    )),
  linked_trip_id UUID NULL REFERENCES public.trips(id) ON DELETE SET NULL,
  completeness_pct INTEGER NOT NULL DEFAULT 0 CHECK (completeness_pct >= 0 AND completeness_pct <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_trip_imports_user_status
  ON public.trip_imports (user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_trip_imports_linked_trip
  ON public.trip_imports (linked_trip_id)
  WHERE linked_trip_id IS NOT NULL;

-- Row Level Security: strict user ownership
ALTER TABLE public.trip_imports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own trip_imports" ON public.trip_imports;
CREATE POLICY "Users can select own trip_imports"
  ON public.trip_imports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own trip_imports" ON public.trip_imports;
CREATE POLICY "Users can insert own trip_imports"
  ON public.trip_imports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own trip_imports" ON public.trip_imports;
CREATE POLICY "Users can update own trip_imports"
  ON public.trip_imports
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own trip_imports" ON public.trip_imports;
CREATE POLICY "Users can delete own trip_imports"
  ON public.trip_imports
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_trip_imports_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_trip_imports_updated_at ON public.trip_imports;
CREATE TRIGGER trg_trip_imports_updated_at
  BEFORE UPDATE ON public.trip_imports
  FOR EACH ROW
  EXECUTE FUNCTION public.set_trip_imports_updated_at();

-- ============================================================================
-- ROLLBACK SQL (manual execution only if reverting migration 010)
-- ============================================================================
-- DROP TRIGGER IF EXISTS trg_trip_imports_updated_at ON public.trip_imports;
-- DROP FUNCTION IF EXISTS public.set_trip_imports_updated_at();
-- DROP POLICY IF EXISTS "Users can delete own trip_imports" ON public.trip_imports;
-- DROP POLICY IF EXISTS "Users can update own trip_imports" ON public.trip_imports;
-- DROP POLICY IF EXISTS "Users can insert own trip_imports" ON public.trip_imports;
-- DROP POLICY IF EXISTS "Users can select own trip_imports" ON public.trip_imports;
-- DROP INDEX IF EXISTS idx_trip_imports_linked_trip;
-- DROP INDEX IF EXISTS idx_trip_imports_user_status;
-- DROP TABLE IF EXISTS public.trip_imports;
