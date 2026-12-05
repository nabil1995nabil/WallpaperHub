-- Close the remaining direct edit path: all user post text changes must pass AI moderation.
drop policy if exists social_posts_update_own_body on public.social_posts;
revoke update (body) on table public.social_posts from anon, authenticated;
