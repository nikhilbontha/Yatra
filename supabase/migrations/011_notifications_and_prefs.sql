-- ============================================================================
-- Migration 011: Notifications & Notification Preferences
-- DRAFT MIGRATION — DO NOT RUN AUTOMATICALLY AGAINST PRODUCTION WITHOUT REVIEW
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN (
      'trip_reminders',
      'itinerary_reminders',
      'transport_reminders',
      'booking_updates',
      'sync_alerts',
      'group_activity',
      'memories_sharing',
      'security_alerts'
    )
  ),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  trip_id UUID NULL REFERENCES public.trips(id) ON DELETE SET NULL,
  entity_id TEXT NULL,
  nav_destination TEXT NULL,
  idempotency_key TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_idempotency
  ON public.notifications (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users select own notifications" ON public.notifications;
CREATE POLICY "Users select own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own notifications" ON public.notifications;
CREATE POLICY "Users insert own notifications"
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  itinerary_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  transport_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  booking_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  sync_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  group_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  memories_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  security_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  local_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_start TEXT NOT NULL DEFAULT '22:00',
  quiet_end TEXT NOT NULL DEFAULT '07:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notification_preferences" ON public.notification_preferences;
CREATE POLICY "Users manage own notification_preferences"
  ON public.notification_preferences FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- ROLLBACK SQL (manual execution only)
-- ============================================================================
-- DROP POLICY IF EXISTS "Users manage own notification_preferences" ON public.notification_preferences;
-- DROP TABLE IF EXISTS public.notification_preferences;
-- DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
-- DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
-- DROP POLICY IF EXISTS "Users insert own notifications" ON public.notifications;
-- DROP POLICY IF EXISTS "Users select own notifications" ON public.notifications;
-- DROP INDEX IF EXISTS idx_notifications_user_created;
-- DROP INDEX IF EXISTS idx_notifications_user_idempotency;
-- DROP TABLE IF EXISTS public.notifications;
