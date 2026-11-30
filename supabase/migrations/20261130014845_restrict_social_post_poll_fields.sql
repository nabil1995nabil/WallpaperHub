-- Keep ordinary social-post creation available to members while making
-- poll classification server-only. Table-level INSERT overrides column
-- revocations, so revoke it first and re-grant only the ordinary post fields.
REVOKE INSERT ON TABLE public.social_posts FROM PUBLIC, anon, authenticated;
GRANT INSERT (user_id, author_name, author_avatar, body, media_url, media_type)
  ON TABLE public.social_posts TO authenticated;
