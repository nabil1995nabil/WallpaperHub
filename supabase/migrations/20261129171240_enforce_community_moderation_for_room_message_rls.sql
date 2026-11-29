-- Private SECURITY DEFINER helpers enforce community restrictions for direct
-- Supabase Realtime reads/writes. They stay outside the exposed public API.
grant usage on schema private to authenticated;
revoke usage on schema private from anon;

create or replace function private.can_read_community_room_message(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $function$
  select coalesce(
    auth.uid() is not null
    and public.is_community_room_member(p_room_id)
    and not exists (
      select 1
      from public.user_admin_controls c
      where c.user_id = auth.uid()
        and (
          coalesce(c.community_ban_permanent, false)
          or (c.community_ban_until is not null and c.community_ban_until > statement_timestamp())
        )
    ),
    false
  );
$function$;

create or replace function private.can_write_community_room_message(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $function$
  select coalesce(
    private.can_read_community_room_message(p_room_id)
    and not exists (
      select 1
      from public.user_admin_controls c
      where c.user_id = auth.uid()
        and (
          coalesce(c.community_chat_freeze_permanent, false)
          or (c.community_chat_freeze_until is not null and c.community_chat_freeze_until > statement_timestamp())
        )
    ),
    false
  );
$function$;

revoke all on function private.can_read_community_room_message(uuid) from public, anon, authenticated;
revoke all on function private.can_write_community_room_message(uuid) from public, anon, authenticated;
grant execute on function private.can_read_community_room_message(uuid) to authenticated;
grant execute on function private.can_write_community_room_message(uuid) to authenticated;

drop policy if exists community_room_messages_read on public.community_room_messages;
create policy community_room_messages_read
  on public.community_room_messages
  for select
  to authenticated
  using (private.can_read_community_room_message(room_id));

drop policy if exists community_room_messages_insert on public.community_room_messages;
create policy community_room_messages_insert
  on public.community_room_messages
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and private.can_write_community_room_message(room_id)
  );
