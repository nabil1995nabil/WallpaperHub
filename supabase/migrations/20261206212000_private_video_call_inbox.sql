-- Per-user private video inbox: recipients listen only to their own topic.
create or replace function private.can_receive_private_video_inbox_topic()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and (select realtime.topic()) = 'private-video-inbox:' || (select auth.uid())::text;
$function$;

create or replace function private.can_send_private_video_inbox_signal()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and (select realtime.topic()) like 'private-video-inbox:%'
    and realtime.messages.extension = 'broadcast'
    and realtime.messages.payload ->> 'from' = (select auth.uid())::text
    and realtime.messages.payload ->> 'to' = split_part((select realtime.topic()), ':', 2)
    and exists (
      select 1
      from public.private_conversations as conversation
      where conversation.id::text = realtime.messages.payload ->> 'conversationId'
        and (
          (conversation.user_one_id = (select auth.uid()) and conversation.user_two_id::text = realtime.messages.payload ->> 'to')
          or
          (conversation.user_two_id = (select auth.uid()) and conversation.user_one_id::text = realtime.messages.payload ->> 'to')
        )
    );
$function$;

revoke all on function private.can_receive_private_video_inbox_topic() from public, anon;
revoke all on function private.can_send_private_video_inbox_signal() from public, anon;
grant execute on function private.can_receive_private_video_inbox_topic() to authenticated;
grant execute on function private.can_send_private_video_inbox_signal() to authenticated;

drop policy if exists "Users can receive signals on their private video inbox" on realtime.messages;
create policy "Users can receive signals on their private video inbox"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and (select private.can_receive_private_video_inbox_topic())
);

drop policy if exists "Conversation members can send signals to a private video inbox" on realtime.messages;
create policy "Conversation members can send signals to a private video inbox"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and (select private.can_send_private_video_inbox_signal())
);
