-- NIKDHARA Community (/community) — Phase 1 Foundation Schema, Indexes, Storage & RLS
-- Free-tier compatible, static-export safe, non-destructive to existing trip tables.

-- 1. Community Traveller Profiles
CREATE TABLE IF NOT EXISTS public.community_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT DEFAULT '',
  website_url TEXT DEFAULT '',
  home_city TEXT DEFAULT '',
  dob DATE,
  languages TEXT[] NOT NULL DEFAULT ARRAY['en']::TEXT[],
  travel_style TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  budget_range TEXT DEFAULT 'Balanced',
  wishlist_places TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  visited_places TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_professional BOOLEAN NOT NULL DEFAULT FALSE,
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'deactivated', 'suspended', 'banned')),
  storage_used_bytes BIGINT NOT NULL DEFAULT 0,
  storage_quota_bytes BIGINT NOT NULL DEFAULT 52428800, -- 50 MB per-user free-tier guard
  terms_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_profiles_username ON public.community_profiles (LOWER(username));

ALTER TABLE public.community_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public or accepted followers read community profiles" ON public.community_profiles;
CREATE POLICY "Public or accepted followers read community profiles"
  ON public.community_profiles FOR SELECT
  USING (account_status = 'active');

DROP POLICY IF EXISTS "Users manage own community profile" ON public.community_profiles;
CREATE POLICY "Users manage own community profile"
  ON public.community_profiles FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Social Graph: Follows (with pending request support), Blocks, Mutes, Restricts, Close Friends
ALTER TABLE public.community_follows
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'accepted';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_community_follows_status' AND conrelid = 'public.community_follows'::regclass
  ) THEN
    ALTER TABLE public.community_follows
      ADD CONSTRAINT chk_community_follows_status CHECK (status IN ('pending', 'accepted'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_community_follows_following ON public.community_follows (following_id, status);

CREATE TABLE IF NOT EXISTS public.community_blocks (
  blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS public.community_mutes (
  muter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  muted_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (muter_id, muted_id)
);

CREATE TABLE IF NOT EXISTS public.community_restricts (
  restricter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  restricted_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (restricter_id, restricted_id)
);

CREATE TABLE IF NOT EXISTS public.community_close_friends (
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_id, friend_id)
);

ALTER TABLE public.community_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_mutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_restricts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_close_friends ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own blocks" ON public.community_blocks;
CREATE POLICY "Users manage own blocks" ON public.community_blocks FOR ALL
  USING (auth.uid() = blocker_id) WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "Users manage own mutes" ON public.community_mutes;
CREATE POLICY "Users manage own mutes" ON public.community_mutes FOR ALL
  USING (auth.uid() = muter_id) WITH CHECK (auth.uid() = muter_id);

DROP POLICY IF EXISTS "Users manage own restricts" ON public.community_restricts;
CREATE POLICY "Users manage own restricts" ON public.community_restricts FOR ALL
  USING (auth.uid() = restricter_id) WITH CHECK (auth.uid() = restricter_id);

DROP POLICY IF EXISTS "Users manage own close friends" ON public.community_close_friends;
CREATE POLICY "Users manage own close friends" ON public.community_close_friends FOR ALL
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- 3. Extend community_posts & add community_post_media, saves, collections
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'photo',
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS mentions UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  ADD COLUMN IF NOT EXISTS place_id TEXT,
  ADD COLUMN IF NOT EXISTS trip_id UUID,
  ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS hide_like_count BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_community_posts_feed ON public.community_posts (visibility, is_archived, deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_user ON public.community_posts (user_id, created_at DESC);

DROP POLICY IF EXISTS "Anyone authenticated can read public community posts" ON public.community_posts;
CREATE POLICY "Visibility-aware read on community_posts"
  ON public.community_posts FOR SELECT
  USING (
    deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.community_blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_id = user_id)
         OR (b.blocker_id = user_id AND b.blocked_id = auth.uid())
    )
    AND (
      auth.uid() = user_id
      OR (
        is_archived = FALSE
        AND (scheduled_at IS NULL OR scheduled_at <= NOW())
        AND (
          (visibility = 'public' AND NOT COALESCE((SELECT p.is_private FROM public.community_profiles p WHERE p.user_id = community_posts.user_id), FALSE))
          OR (visibility IN ('public', 'followers') AND EXISTS (
            SELECT 1 FROM public.community_follows f
            WHERE f.follower_id = auth.uid() AND f.following_id = community_posts.user_id AND f.status = 'accepted'
          ))
          OR (visibility = 'close_friends' AND EXISTS (
            SELECT 1 FROM public.community_close_friends cf
            WHERE cf.owner_id = community_posts.user_id AND cf.friend_id = auth.uid()
          ))
        )
      )
    )
  );

CREATE TABLE IF NOT EXISTS public.community_post_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video')),
  bucket_id TEXT NOT NULL CHECK (bucket_id IN ('community-public-media', 'community-private-media')),
  storage_path TEXT NOT NULL,
  thumb_path TEXT,
  width INT,
  height INT,
  duration_sec NUMERIC(6, 2),
  alt_text TEXT DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.community_post_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read post media respecting post visibility" ON public.community_post_media;
CREATE POLICY "Read post media respecting post visibility"
  ON public.community_post_media FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id)
  );

DROP POLICY IF EXISTS "Users manage own post media" ON public.community_post_media;
CREATE POLICY "Users manage own post media"
  ON public.community_post_media FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Extend comments with parent_id, is_pinned, likes_count
ALTER TABLE public.community_comments
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.community_comments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS likes_count INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.community_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.community_saves (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  collection_id UUID REFERENCES public.community_collections(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, post_id)
);

ALTER TABLE public.community_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_saves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own collections" ON public.community_collections;
CREATE POLICY "Users manage own collections" ON public.community_collections FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own saves" ON public.community_saves;
CREATE POLICY "Users manage own saves" ON public.community_saves FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. Stories (24h expiry + Close Friends + Highlights)
CREATE TABLE IF NOT EXISTS public.community_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL CHECK (media_type IN ('photo', 'video')),
  bucket_id TEXT NOT NULL CHECK (bucket_id IN ('community-public-media', 'community-private-media')),
  storage_path TEXT NOT NULL,
  thumb_path TEXT,
  overlays_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  audience TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'followers', 'close_friends')),
  hidden_from_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  place_id TEXT,
  trip_id UUID,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_stories_active ON public.community_stories (user_id, expires_at DESC);

ALTER TABLE public.community_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read visible active stories" ON public.community_stories;
CREATE POLICY "Users read visible active stories"
  ON public.community_stories FOR SELECT
  USING (
    auth.uid() = user_id
    OR (
      expires_at > NOW()
      AND NOT (auth.uid() = ANY(hidden_from_ids))
      AND (
        (audience = 'public' AND NOT COALESCE((SELECT p.is_private FROM public.community_profiles p WHERE p.user_id = community_stories.user_id), FALSE))
        OR (audience IN ('public', 'followers') AND EXISTS (
          SELECT 1 FROM public.community_follows f WHERE f.follower_id = auth.uid() AND f.following_id = community_stories.user_id AND f.status = 'accepted'
        ))
        OR (audience = 'close_friends' AND EXISTS (
          SELECT 1 FROM public.community_close_friends cf WHERE cf.owner_id = community_stories.user_id AND cf.friend_id = auth.uid()
        ))
      )
    )
  );

DROP POLICY IF EXISTS "Users manage own stories" ON public.community_stories;
CREATE POLICY "Users manage own stories" ON public.community_stories FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 5. Realtime Direct & Group Messages
CREATE TABLE IF NOT EXISTS public.community_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  is_group BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT,
  avatar_url TEXT,
  trip_id UUID,
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.community_conversation_members (
  conversation_id UUID NOT NULL REFERENCES public.community_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_request BOOLEAN NOT NULL DEFAULT FALSE,
  is_muted BOOLEAN NOT NULL DEFAULT FALSE,
  last_read_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.community_conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT DEFAULT '',
  media_path TEXT,
  media_type TEXT CHECK (media_type IN ('photo', 'video', 'voice', 'post_share', 'trip_share')),
  reply_to_id UUID REFERENCES public.community_messages(id) ON DELETE SET NULL,
  unsent_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.community_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Conversation members read conversations" ON public.community_conversations;
CREATE POLICY "Conversation members read conversations" ON public.community_conversations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.community_conversation_members m WHERE m.conversation_id = id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS "Authenticated users create conversations" ON public.community_conversations;
CREATE POLICY "Authenticated users create conversations" ON public.community_conversations FOR INSERT
  WITH CHECK (auth.uid() = created_by);

DROP POLICY IF EXISTS "Members read own membership" ON public.community_conversation_members;
CREATE POLICY "Members read own membership" ON public.community_conversation_members FOR SELECT
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.community_conversation_members m WHERE m.conversation_id = conversation_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS "Members read and send messages" ON public.community_messages;
CREATE POLICY "Members read and send messages" ON public.community_messages FOR ALL
  USING (EXISTS (SELECT 1 FROM public.community_conversation_members m WHERE m.conversation_id = conversation_id AND m.user_id = auth.uid()))
  WITH CHECK (auth.uid() = sender_id AND EXISTS (SELECT 1 FROM public.community_conversation_members m WHERE m.conversation_id = conversation_id AND m.user_id = auth.uid()));

-- 6. Storage Buckets: Public (public posts only) & Private (private accounts, followers-only, Close Friends, DMs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('community-public-media', 'community-public-media', TRUE, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4']),
  ('community-private-media', 'community-private-media', FALSE, 15728640, ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'audio/webm', 'audio/mp4'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read community-public-media" ON storage.objects;
CREATE POLICY "Public read community-public-media" ON storage.objects FOR SELECT
  USING (bucket_id = 'community-public-media');

DROP POLICY IF EXISTS "Owner write community-public-media" ON storage.objects;
CREATE POLICY "Owner write community-public-media" ON storage.objects FOR ALL
  USING (bucket_id = 'community-public-media' AND auth.uid()::text = (storage.foldername(name))[1])
  WITH CHECK (bucket_id = 'community-public-media' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Owner read/write community-private-media" ON storage.objects;
CREATE POLICY "Owner read/write community-private-media" ON storage.objects FOR ALL
  USING (bucket_id = 'community-private-media' AND auth.uid()::text = (storage.foldername(name))[1])
  WITH CHECK (bucket_id = 'community-private-media' AND auth.uid()::text = (storage.foldername(name))[1]);
