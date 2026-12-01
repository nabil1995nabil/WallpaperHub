-- Post visibility: public, followers-only, or owner-only.
ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';

UPDATE public.social_posts
SET visibility = 'public'
WHERE visibility IS NULL OR visibility NOT IN ('public', 'followers', 'private');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.social_posts'::regclass
      AND conname = 'social_posts_visibility_check'
  ) THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT social_posts_visibility_check
      CHECK (visibility IN ('public', 'followers', 'private'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS social_posts_visibility_created_idx
  ON public.social_posts (visibility, created_at DESC)
  WHERE is_deleted = false;

-- Read only the follow relationships that involve the current member.
GRANT SELECT ON public.user_follows TO authenticated;
DROP POLICY IF EXISTS user_follows_select_own_relationships ON public.user_follows;
CREATE POLICY user_follows_select_own_relationships
  ON public.user_follows
  FOR SELECT
  TO authenticated
  USING (
    follower_id = (SELECT auth.uid())
    OR followed_id = (SELECT auth.uid())
  );

-- Public posts are public; followers posts are visible to followers and owner;
-- private posts are visible to the owner only.
DROP POLICY IF EXISTS social_posts_read ON public.social_posts;
CREATE POLICY social_posts_read
  ON public.social_posts
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_deleted = false
      AND (
        visibility = 'public'
        OR (
          (SELECT auth.uid()) IS NOT NULL
          AND user_id = (SELECT auth.uid())
        )
        OR (
          visibility = 'followers'
          AND (SELECT auth.uid()) IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.user_follows AS f
            WHERE f.follower_id = (SELECT auth.uid())
              AND f.followed_id = social_posts.user_id
          )
        )
      )
    )
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND user_id = (SELECT auth.uid())
    )
  );

-- Comments, likes, and saves inherit the parent post's visibility through RLS.
DROP POLICY IF EXISTS social_comments_read ON public.social_post_comments;
CREATE POLICY social_comments_read
  ON public.social_post_comments
  FOR SELECT
  TO anon, authenticated
  USING (
    is_deleted = false
    AND EXISTS (
      SELECT 1
      FROM public.social_posts AS p
      WHERE p.id = social_post_comments.post_id
        AND p.is_deleted = false
    )
  );

DROP POLICY IF EXISTS social_comments_insert ON public.social_post_comments;
CREATE POLICY social_comments_insert
  ON public.social_post_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND is_deleted = false
    AND char_length(trim(body)) BETWEEN 1 AND 1000
    AND EXISTS (
      SELECT 1
      FROM public.social_posts AS p
      WHERE p.id = social_post_comments.post_id
        AND p.is_deleted = false
    )
  );

DROP POLICY IF EXISTS social_likes_read ON public.social_post_likes;
CREATE POLICY social_likes_read
  ON public.social_post_likes
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.social_posts AS p
      WHERE p.id = social_post_likes.post_id
        AND p.is_deleted = false
    )
  );

DROP POLICY IF EXISTS social_likes_insert ON public.social_post_likes;
CREATE POLICY social_likes_insert
  ON public.social_post_likes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.social_posts AS p
      WHERE p.id = social_post_likes.post_id
        AND p.is_deleted = false
    )
  );

DROP POLICY IF EXISTS social_saves_insert ON public.social_post_saves;
CREATE POLICY social_saves_insert
  ON public.social_post_saves
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.social_posts AS p
      WHERE p.id = social_post_saves.post_id
        AND p.is_deleted = false
    )
  );

-- The UI can only set an allowed mode on its own new post.
GRANT INSERT (visibility) ON TABLE public.social_posts TO authenticated;
