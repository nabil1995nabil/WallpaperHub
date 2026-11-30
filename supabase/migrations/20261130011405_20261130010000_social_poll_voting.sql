-- Public social feed polls. Poll metadata is server-written; votes are server-managed.
ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS post_type text NOT NULL DEFAULT 'post',
  ADD COLUMN IF NOT EXISTS poll_question text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_posts_post_type_check'
      AND conrelid = 'public.social_posts'::regclass
  ) THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT social_posts_post_type_check
      CHECK (post_type IN ('post','poll'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_posts_poll_fields_check'
      AND conrelid = 'public.social_posts'::regclass
  ) THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT social_posts_poll_fields_check
      CHECK (
        (post_type = 'post' AND poll_question IS NULL)
        OR
        (post_type = 'poll'
          AND poll_question IS NOT NULL
          AND char_length(btrim(poll_question)) BETWEEN 6 AND 180
          AND media_url IS NOT NULL
          AND media_type LIKE 'image/%')
      );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.social_post_votes (
  post_id uuid NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vote text NOT NULL CHECK (vote IN ('like','dislike')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id,user_id)
);

CREATE INDEX IF NOT EXISTS social_post_votes_post_vote_idx
  ON public.social_post_votes (post_id,vote);

ALTER TABLE public.social_post_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.social_post_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.social_post_votes TO service_role;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS social_post_id uuid
  REFERENCES public.social_posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS notifications_social_post_id_idx
  ON public.notifications (social_post_id)
  WHERE social_post_id IS NOT NULL;

-- Clients can display poll labels and questions, but only the server can write them.
GRANT SELECT (post_type,poll_question) ON TABLE public.social_posts TO anon, authenticated;
REVOKE INSERT (post_type,poll_question), UPDATE (post_type,poll_question)
  ON TABLE public.social_posts FROM anon, authenticated;
