-- NIKDHARA Community — Notifications Table (Free Edition)
-- Safe, additive, idempotent migration. Does not alter existing trip tables.

CREATE TABLE IF NOT EXISTS public.community_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'like',
      'comment',
      'reply',
      'follow',
      'follow_request',
      'mention',
      'tag',
      'story',
      'message',
      'call',
      'trip_alert',
      'admin'
    )
  ),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  href TEXT NOT NULL DEFAULT '/community',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_notifications_user_created
  ON public.community_notifications (user_id, created_at DESC);

ALTER TABLE public.community_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own community notifications" ON public.community_notifications;
CREATE POLICY "Users read own community notifications"
  ON public.community_notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own community notifications" ON public.community_notifications;
CREATE POLICY "Users update own community notifications"
  ON public.community_notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users insert notifications for actors" ON public.community_notifications;
CREATE POLICY "Authenticated users insert notifications for actors"
  ON public.community_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = actor_id OR auth.uid() = user_id);
