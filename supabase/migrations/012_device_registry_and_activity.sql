-- NIKDHARA — Migration 012: One Permanent Device Record Per Installation + Login/Logout Activity History
-- Draft SQL: Inspect and apply to Supabase after verification.

-- 1. Extend public.user_device_sessions with login/logout & lifecycle status columns
ALTER TABLE public.user_device_sessions
  ADD COLUMN IF NOT EXISTS first_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_logout_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS active_session_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS platform TEXT;

-- Backfill existing rows safely without deleting any historical records
UPDATE public.user_device_sessions
SET
  first_login_at = COALESCE(first_login_at, last_login_at, first_registered_at, NOW()),
  current_status = CASE
    WHEN revoked_at IS NOT NULL THEN 'revoked'
    ELSE 'active'
  END,
  platform = COALESCE(platform, device_category)
WHERE first_login_at IS NULL OR platform IS NULL;

-- Idempotent status CHECK constraint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_device_sessions_status'
      AND conrelid = 'public.user_device_sessions'::regclass
  ) THEN
    ALTER TABLE public.user_device_sessions
      ADD CONSTRAINT chk_user_device_sessions_status
      CHECK (current_status IN ('active', 'inactive', 'revoked'));
  END IF;
END $$;

-- 2. Extend public.user_security_events with safe session reference & metadata
ALTER TABLE public.user_security_events
  ADD COLUMN IF NOT EXISTS session_reference TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_user_security_events_device_time
  ON public.user_security_events (user_id, device_id, event_timestamp DESC);

-- Note on existing duplicate records:
-- PRIMARY KEY (user_id, device_id) already prevents duplicate rows for the same installation_id.
-- Never merge historical rows by device_name alone, as two physical devices can share the same model/browser.

-- Rollback SQL (if needed):
-- ALTER TABLE public.user_device_sessions DROP CONSTRAINT IF EXISTS chk_user_device_sessions_status;
-- ALTER TABLE public.user_device_sessions
--   DROP COLUMN IF EXISTS first_login_at,
--   DROP COLUMN IF EXISTS last_logout_at,
--   DROP COLUMN IF EXISTS current_status,
--   DROP COLUMN IF EXISTS active_session_count,
--   DROP COLUMN IF EXISTS platform;
-- ALTER TABLE public.user_security_events
--   DROP COLUMN IF EXISTS session_reference,
--   DROP COLUMN IF EXISTS metadata;
