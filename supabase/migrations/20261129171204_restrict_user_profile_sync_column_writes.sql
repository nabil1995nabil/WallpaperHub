-- Users may maintain their own editable profile data, but must never be able
-- to self-verify or rewrite server-managed verification/audit timestamps.
-- RLS still restricts the row to auth.uid(); column grants now restrict fields.
revoke insert, update on table public.user_profile_sync
  from public, anon, authenticated;

grant insert (
  user_id,
  full_name,
  username,
  avatar_url,
  cover_url,
  bio,
  join_date,
  favorite_ids,
  download_ids,
  view_ids,
  cover_history,
  social_links
) on table public.user_profile_sync to authenticated;

grant update (
  full_name,
  username,
  avatar_url,
  cover_url,
  bio,
  join_date,
  favorite_ids,
  download_ids,
  view_ids,
  cover_history,
  social_links
) on table public.user_profile_sync to authenticated;
