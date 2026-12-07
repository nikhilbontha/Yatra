-- NIKDHARA V2.0 — Multi-User Preferences, Encrypted Media Objects, Community & Scale Indexes

-- 1. User Onboarding Preferences & Profile Privacy
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  interests TEXT[] DEFAULT ARRAY['temples']::TEXT[],
  primary_region TEXT DEFAULT 'temples',
  preferred_states TEXT[] DEFAULT ARRAY[]::TEXT[],
  travel_style TEXT DEFAULT 'Family',
  budget_tier TEXT DEFAULT 'Balanced',
  preferred_transport TEXT[] DEFAULT ARRAY['Train']::TEXT[],
  preferred_stay TEXT DEFAULT 'Hotel',
  preferred_duration TEXT DEFAULT '4-7 Days',
  accessibility_needs TEXT DEFAULT '',
  is_public_profile BOOLEAN DEFAULT FALSE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can CRUD their own preferences"
  ON user_preferences
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. End-to-End Encrypted Private Media Metadata
CREATE TABLE IF NOT EXISTS encrypted_media_objects (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  note_id UUID,
  storage_path TEXT NOT NULL,
  iv_base64 TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  original_size_bytes BIGINT DEFAULT 0,
  compressed_size_bytes BIGINT DEFAULT 0,
  sha256_hash TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE encrypted_media_objects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can CRUD their own encrypted media"
  ON encrypted_media_objects
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Private Storage Bucket for E2EE Media (only owner folder readable)
INSERT INTO storage.buckets (id, name, public)
VALUES ('nikdhara-private-media', 'nikdhara-private-media', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users can manage their own private media folder"
  ON storage.objects
  FOR ALL
  USING (bucket_id = 'nikdhara-private-media' AND auth.uid()::text = (storage.foldername(name))[1])
  WITH CHECK (bucket_id = 'nikdhara-private-media' AND auth.uid()::text = (storage.foldername(name))[1]);

-- 3. Travel Community (Strictly Opt-In Public Posts — Never Exposes Private Trips/Memories)
CREATE TABLE IF NOT EXISTS community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  region TEXT NOT NULL,
  state_name TEXT,
  location TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  cover_url TEXT,
  shared_itinerary_json JSONB,
  is_public BOOLEAN DEFAULT TRUE,
  likes_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE community_posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read public community posts"
  ON community_posts
  FOR SELECT
  USING (is_public = TRUE OR auth.uid() = user_id);

CREATE POLICY "Users can insert/update/delete their own community posts"
  ON community_posts
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS community_likes (
  post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE community_likes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view likes and toggle their own"
  ON community_likes
  FOR ALL
  USING (TRUE)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS community_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE community_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read comments and manage their own"
  ON community_comments
  FOR SELECT
  USING (TRUE);

CREATE POLICY "Users can insert/delete own comments"
  ON community_comments
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS community_follows (
  follower_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id)
);

ALTER TABLE community_follows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own follows"
  ON community_follows
  FOR ALL
  USING (auth.uid() = follower_id)
  WITH CHECK (auth.uid() = follower_id);

CREATE TABLE IF NOT EXISTS community_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_post_id UUID REFERENCES community_posts(id) ON DELETE CASCADE,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE community_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can submit and view their own reports"
  ON community_reports
  FOR ALL
  USING (auth.uid() = reporter_id)
  WITH CHECK (auth.uid() = reporter_id);

-- 4. High-Scale Performance Indexes
CREATE INDEX IF NOT EXISTS idx_trips_user_updated ON trips (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_days_trip_num ON itinerary_days (trip_id, day_number);
CREATE INDEX IF NOT EXISTS idx_expenses_trip_date ON expenses (trip_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_notes_trip_created ON trip_notes (trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_region_created ON community_posts (region, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_encrypted_media_user_trip ON encrypted_media_objects (user_id, trip_id);
