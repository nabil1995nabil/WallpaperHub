-- Remove inherited/public write privileges first. The public-facing reads are
-- re-granted explicitly below; RLS policies still decide which rows are visible.
revoke all privileges on table public.community_messages from public, anon;
revoke all privileges on table public.favorites from public, anon;
revoke all privileges on table public.notifications from public, anon;
revoke all privileges on table public.social_stories from public, anon;
revoke all privileges on table public.studio_designs from public, anon;
revoke all privileges on table public.user_islamic_preferences from public, anon;
revoke all privileges on table public.user_statistics from public, anon;
revoke all privileges on table public.wallpapers from public, anon;

-- Public reads only where the RLS policies intentionally allow them.
grant select on table public.community_messages to anon, authenticated;
grant select on table public.user_statistics to anon, authenticated;
grant select on table public.wallpapers to anon, authenticated;
grant select on table public.social_stories to anon, authenticated;
grant select on table public.studio_designs to anon, authenticated;

-- Authenticated user-owned client features retain only the CRUD access they use.
grant select, insert, update, delete on table public.favorites to authenticated;
grant select, insert, delete on table public.social_stories to authenticated;
grant select, insert, update, delete on table public.studio_designs to authenticated;
grant select, insert, update, delete on table public.user_islamic_preferences to authenticated;

-- These tables are read through the server API; clients may only subscribe/read
-- under their existing RLS policies and cannot bypass server-side moderation.
revoke all privileges on table public.community_messages from authenticated;
grant select on table public.community_messages to anon, authenticated;
revoke all privileges on table public.notifications from authenticated;
grant select on table public.notifications to authenticated;
revoke all privileges on table public.user_statistics from authenticated;
grant select on table public.user_statistics to anon, authenticated;
revoke all privileges on table public.wallpapers from authenticated;
grant select on table public.wallpapers to anon, authenticated;
