-- Public wallpaper comments are readable, but commenter email is private.
-- Remove table-wide SELECT, then explicitly grant only the public-safe columns.
revoke select on table public.comments from public, anon, authenticated;
grant select (
  id, created_at, "user", avatar, text, "wallpaperId",
  likes, "likedBy", date, "time", "userId", "parentId"
) on table public.comments to anon, authenticated;
