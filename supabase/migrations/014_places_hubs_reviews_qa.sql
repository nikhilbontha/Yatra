-- NIKDHARA Community — Phase 4: Destination Hubs, Reviews, Q&A & Place Follows
-- Non-destructive draft SQL.

CREATE TABLE IF NOT EXISTS public.place_follows (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, place_id)
);

ALTER TABLE public.place_follows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own place follows" ON public.place_follows;
CREATE POLICY "Users manage own place follows" ON public.place_follows FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.place_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT DEFAULT '',
  body TEXT NOT NULL,
  visited_month TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_place_reviews_place ON public.place_reviews (place_id, created_at DESC);
ALTER TABLE public.place_reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone reads place reviews" ON public.place_reviews;
CREATE POLICY "Anyone reads place reviews" ON public.place_reviews FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "Users manage own place reviews" ON public.place_reviews;
CREATE POLICY "Users manage own place reviews" ON public.place_reviews FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.place_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  question TEXT NOT NULL,
  best_answer_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_place_questions_place ON public.place_questions (place_id, created_at DESC);
ALTER TABLE public.place_questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone reads place questions" ON public.place_questions;
CREATE POLICY "Anyone reads place questions" ON public.place_questions FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "Users manage own place questions" ON public.place_questions;
CREATE POLICY "Users manage own place questions" ON public.place_questions FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.place_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.place_questions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  answer TEXT NOT NULL,
  upvotes INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.place_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anyone reads place answers" ON public.place_answers;
CREATE POLICY "Anyone reads place answers" ON public.place_answers FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "Users manage own place answers" ON public.place_answers;
CREATE POLICY "Users manage own place answers" ON public.place_answers FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.place_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  suggestion TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'applied')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.place_corrections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users submit and view own corrections" ON public.place_corrections;
CREATE POLICY "Users submit and view own corrections" ON public.place_corrections FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
