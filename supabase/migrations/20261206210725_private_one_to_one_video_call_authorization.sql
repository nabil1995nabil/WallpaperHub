-- Authorize only the two members of a direct conversation to join its private video-call channel.
create or replace function private.can_access_private_video_call_topic()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and (select realtime.topic()) like 'private-video-call:%'
    and exists (
      select 1
      from public.private_conversations as conversation
      where conversation.id::text = split_part((select realtime.topic()), ':', 2)
        and (
          conversation.user_one_id = (select auth.uid())
          or conversation.user_two_id = (select auth.uid())
        )
    );
$function$;

revoke all on function private.can_access_private_video_call_topic() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.can_access_private_video_call_topic() to authenticated;

drop policy if exists "Direct conversation members can receive private video signals" on realtime.messages;
create policy "Direct conversation members can receive private video signals"
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and (select realtime.topic()) like 'private-video-call:%'
  and (select private.can_access_private_video_call_topic())
);

drop policy if exists "Direct conversation members can send private video signals" on realtime.messages;
create policy "Direct conversation members can send private video signals"
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and (select realtime.topic()) like 'private-video-call:%'
  and (select private.can_access_private_video_call_topic())
);
