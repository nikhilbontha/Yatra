-- NIKDHARA Production Google Drive Backup & Restore System
-- Per-user OAuth connections (encrypted tokens), idempotent folder mappings,
-- backup job/file records, and user backup preferences.

CREATE TABLE IF NOT EXISTS public.gdrive_oauth_states (
  state TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  encrypted_code_verifier TEXT NOT NULL,
  verifier_iv TEXT NOT NULL,
  verifier_auth_tag TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'android')),
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gdrive_oauth_states_expires
  ON public.gdrive_oauth_states (expires_at);

ALTER TABLE public.gdrive_oauth_states ENABLE ROW LEVEL SECURITY;
-- Intentionally zero anon/authenticated policies on gdrive_oauth_states:
-- only server-side routes using SUPABASE_SERVICE_ROLE_KEY may create or consume OAuth states.

CREATE TABLE IF NOT EXISTS public.user_gdrive_connections (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  google_email TEXT NOT NULL,
  encrypted_refresh_token TEXT,
  encrypted_access_token TEXT NOT NULL,
  token_iv TEXT NOT NULL,
  token_auth_tag TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  scope TEXT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_sync_at TIMESTAMPTZ,
  backup_status TEXT NOT NULL DEFAULT 'idle',
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_gdrive_connections
  ADD COLUMN IF NOT EXISTS backup_status TEXT NOT NULL DEFAULT 'idle',
  ADD COLUMN IF NOT EXISTS last_error TEXT;

ALTER TABLE public.user_gdrive_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own gdrive connection" ON public.user_gdrive_connections;
CREATE POLICY "Users manage own gdrive connection"
  ON public.user_gdrive_connections
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.gdrive_folder_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  folder_key TEXT NOT NULL,
  folder_path TEXT NOT NULL,
  drive_folder_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, folder_key)
);

ALTER TABLE public.gdrive_folder_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own gdrive folders" ON public.gdrive_folder_mappings;
CREATE POLICY "Users manage own gdrive folders"
  ON public.gdrive_folder_mappings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.gdrive_backup_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_id TEXT,
  day_id TEXT,
  local_item_id TEXT,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  sha256_checksum TEXT,
  drive_file_id TEXT,
  drive_folder_id TEXT,
  drive_folder_path TEXT,
  encryption_mode TEXT NOT NULL DEFAULT 'none' CHECK (encryption_mode IN ('none', 'client_aes_256_gcm')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'uploading', 'paused', 'backed_up', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  uploaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gdrive_backup_records_user_status
  ON public.gdrive_backup_records (user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_gdrive_backup_records_checksum
  ON public.gdrive_backup_records (user_id, sha256_checksum);

ALTER TABLE public.gdrive_backup_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own gdrive backup records" ON public.gdrive_backup_records;
CREATE POLICY "Users manage own gdrive backup records"
  ON public.gdrive_backup_records
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.gdrive_backup_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_backup BOOLEAN NOT NULL DEFAULT FALSE,
  wifi_only BOOLEAN NOT NULL DEFAULT TRUE,
  allow_mobile_data BOOLEAN NOT NULL DEFAULT FALSE,
  include_photos BOOLEAN NOT NULL DEFAULT TRUE,
  include_videos BOOLEAN NOT NULL DEFAULT TRUE,
  include_documents BOOLEAN NOT NULL DEFAULT TRUE,
  backup_frequency TEXT NOT NULL DEFAULT 'manual' CHECK (backup_frequency IN ('manual', 'daily', 'on_wifi_idle')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.gdrive_backup_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own gdrive settings" ON public.gdrive_backup_settings;
CREATE POLICY "Users manage own gdrive settings"
  ON public.gdrive_backup_settings
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
