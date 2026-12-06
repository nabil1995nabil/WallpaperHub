-- Allow authenticated conversation partners to join the recipient's inbox for insert-only signaling.
-- Actual broadcast payloads are still checked against sender, recipient and conversation ID.
create or replace function private.can_send_private_video_inbox_signal(p_topic text, p_payload jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and p_topic like 'private-video-inbox:%'
    and (
      (
        (p_payload is null or not (p_payload ? 'from'))
        and exists (
          select 1
          from public.private_conversations as conversation
          where
            (conversation.user_one_id = (select auth.uid()) and conversation.user_two_id::text = split_part(p_topic, ':', 2))
            or
            (conversation.user_two_id = (select auth.uid()) and conversation.user_one_id::text = split_part(p_topic, ':', 2))
        )
      )
      or
      (
        p_payload ->> 'from' = (select auth.uid())::text
        and p_payload ->> 'to' = split_part(p_topic, ':', 2)
        and exists (
          select 1
          from public.private_conversations as conversation
          where conversation.id::text = p_payload ->> 'conversationId'
            and (
              (conversation.user_one_id = (select auth.uid()) and conversation.user_two_id::text = p_payload ->> 'to')
              or
              (conversation.user_two_id = (select auth.uid()) and conversation.user_one_id::text = p_payload ->> 'to')
            )
        )
      )
    );
$function$;

revoke all on function private.can_send_private_video_inbox_signal(text, jsonb) from public, anon;
grant execute on function private.can_send_private_video_inbox_signal(text, jsonb) to authenticated;
