-- Require server-side AI screening before avatar or cover images are saved.
-- Authenticated clients keep access to normal editable profile fields, but not media columns.
revoke insert (avatar_url, cover_url)
  on table public.user_profile_sync from authenticated;
revoke update (avatar_url, cover_url)
  on table public.user_profile_sync from authenticated;

-- Profile media decisions are stored in the same moderation audit stream.
alter table public.content_moderation_events
  drop constraint if exists content_moderation_events_content_type_check;
alter table public.content_moderation_events
  add constraint content_moderation_events_content_type_check
  check (content_type = any (array[
    'social_post'::text,
    'social_poll'::text,
    'social_comment'::text,
    'wallpaper_comment'::text,
    'wallpaper_submission'::text,
    'community_message'::text,
    'community_room_message'::text,
    'private_message'::text,
    'profile_media'::text
  ]));
