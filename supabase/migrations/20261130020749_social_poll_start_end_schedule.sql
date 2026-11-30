ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS poll_starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS poll_ends_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'social_posts_poll_schedule_check'
      AND conrelid = 'public.social_posts'::regclass
  ) THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT social_posts_poll_schedule_check
      CHECK (
        (post_type = 'post' AND poll_starts_at IS NULL AND poll_ends_at IS NULL)
        OR
        (post_type = 'poll' AND (
          (poll_starts_at IS NULL AND poll_ends_at IS NULL)
          OR
          (poll_starts_at IS NOT NULL AND poll_ends_at IS NOT NULL AND poll_ends_at > poll_starts_at)
        ))
      );
  END IF;
END
$$;

GRANT SELECT (poll_starts_at, poll_ends_at)
  ON TABLE public.social_posts TO anon, authenticated;
REVOKE INSERT (poll_starts_at, poll_ends_at), UPDATE (poll_starts_at, poll_ends_at)
  ON TABLE public.social_posts FROM PUBLIC, anon, authenticated;
