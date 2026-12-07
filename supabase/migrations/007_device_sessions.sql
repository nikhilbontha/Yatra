-- NIKDHARA — Cross-Device Session & Security Event Registry
CREATE TABLE IF NOT EXISTS public.user_device_sessions (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_category TEXT NOT NULL DEFAULT 'Web Browser',
  browser TEXT NOT NULL DEFAULT 'Browser',
  os TEXT NOT NULL DEFAULT 'Unknown OS',
  app_version TEXT NOT NULL DEFAULT 'Web 2.0',
  is_trusted BOOLEAN NOT NULL DEFAULT FALSE,
  first_registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_device_sessions_active
  ON public.user_device_sessions (user_id, last_active_at DESC);

ALTER TABLE public.user_device_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own device sessions" ON public.user_device_sessions;
CREATE POLICY "Users manage own device sessions"
  ON public.user_device_sessions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.user_security_events (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'revoked', 'alert'))
);

CREATE INDEX IF NOT EXISTS idx_user_security_events_user_time
  ON public.user_security_events (user_id, event_timestamp DESC);

ALTER TABLE public.user_security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read and write own security events" ON public.user_security_events;
CREATE POLICY "Users read and write own security events"
  ON public.user_security_events
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
