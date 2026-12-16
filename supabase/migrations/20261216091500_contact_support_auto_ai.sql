alter table public.community_appeal_messages
  add column if not exists ai_reply_to_message_id bigint,
  add column if not exists ai_reply_status text;

alter table public.community_appeal_messages
  drop constraint if exists community_appeal_messages_sender_role_check;

alter table public.community_appeal_messages
  add constraint community_appeal_messages_sender_role_check
  check (sender_role = any (array['user'::text,'owner'::text,'assistant'::text]));

alter table public.community_support_conversations
  drop constraint if exists community_support_conversations_last_message_sender_role_check;

alter table public.community_support_conversations
  add constraint community_support_conversations_last_message_sender_role_check
  check (last_message_sender_role = any (array['user'::text,'owner'::text,'assistant'::text]));

alter table public.community_appeal_messages
  drop constraint if exists community_appeal_messages_ai_reply_status_check;

alter table public.community_appeal_messages
  add constraint community_appeal_messages_ai_reply_status_check
  check (ai_reply_status is null or ai_reply_status = any (array['generating'::text,'sent'::text,'failed'::text]));

create unique index if not exists community_appeal_messages_ai_reply_to_message_uidx
  on public.community_appeal_messages (ai_reply_to_message_id)
  where ai_reply_to_message_id is not null;
