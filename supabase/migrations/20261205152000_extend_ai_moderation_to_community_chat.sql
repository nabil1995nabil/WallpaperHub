alter table public.content_moderation_events
  drop constraint if exists content_moderation_events_content_type_check;
alter table public.content_moderation_events
  add constraint content_moderation_events_content_type_check
  check (content_type in (
    'social_post','social_poll','social_comment','wallpaper_submission',
    'community_message','community_room_message'
  ));
revoke insert on table public.community_room_messages from anon, authenticated;
grant insert on table public.community_room_messages to service_role;
