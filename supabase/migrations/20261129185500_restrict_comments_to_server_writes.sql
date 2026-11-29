-- Comments are now written only by the trusted server API. Browser clients
-- retain read-only access to approved public columns, never to private email or
-- to direct insert/update/delete privileges.
revoke all on table public.comments from public, anon, authenticated;
grant select (
  id, created_at, "user", avatar, text, "wallpaperId",
  likes, "likedBy", date, "time", "userId", "parentId"
) on table public.comments to anon, authenticated;
