-- WallpaperHub prelaunch security hardening.
-- Adds a durable, service-role-only rate-limit store.
create table if not exists public.wh_api_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  hit_count integer not null check (hit_count >= 1),
  updated_at timestamptz not null default statement_timestamp()
);

alter table public.wh_api_rate_limits enable row level security;
revoke all on table public.wh_api_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.wh_api_rate_limits to service_role;

create or replace function public.wh_consume_api_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_hits integer;
begin
  if p_bucket_key is null
     or length(p_bucket_key) < 32
     or length(p_bucket_key) > 128
     or p_window_seconds is null
     or p_window_seconds < 1
     or p_window_seconds > 86400
     or p_max_requests is null
     or p_max_requests < 1
     or p_max_requests > 10000 then
    raise exception 'Invalid rate limit parameters';
  end if;

  insert into public.wh_api_rate_limits as current_bucket
    (bucket_key, window_started_at, hit_count, updated_at)
  values
    (p_bucket_key, statement_timestamp(), 1, statement_timestamp())
  on conflict (bucket_key) do update
  set
    hit_count = case
      when current_bucket.window_started_at <=
           statement_timestamp() - make_interval(secs => p_window_seconds)
        then 1
      else current_bucket.hit_count + 1
    end,
    window_started_at = case
      when current_bucket.window_started_at <=
           statement_timestamp() - make_interval(secs => p_window_seconds)
        then statement_timestamp()
      else current_bucket.window_started_at
    end,
    updated_at = statement_timestamp()
  returning hit_count into v_hits;

  return v_hits <= p_max_requests;
end;
$function$;

revoke all on function public.wh_consume_api_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.wh_consume_api_rate_limit(text, integer, integer)
  to service_role;

-- Prevent public clients from reading the private email field. Column-level
-- grants are completed by the following migration after revoking table-level SELECT.
revoke select (email) on table public.comments from public, anon, authenticated;

-- Trigger-only functions are not public RPC endpoints. Their triggers continue
-- to execute without granting callers permission to invoke them directly.
revoke all on function public.create_user_profile_sync() from public, anon, authenticated;
revoke all on function public.create_user_statistics() from public, anon, authenticated;
revoke all on function public.fill_community_room_message_author() from public, anon, authenticated;
revoke all on function public.social_change_comment_count() from public, anon, authenticated;
revoke all on function public.social_change_like_count() from public, anon, authenticated;
revoke all on function public.sync_community_room_member_profile() from public, anon, authenticated;

alter function public.set_user_admin_controls_updated_at() set search_path = '';
alter function public.set_user_profile_sync_updated_at() set search_path = '';
alter function public.set_user_statistics_updated_at() set search_path = '';

-- Authenticated-only mutators; each function already verifies auth.uid()
-- and enforces ownership/role in its own body.
revoke execute on function public.create_community_room(text, text, boolean) from public, anon;
grant execute on function public.create_community_room(text, text, boolean) to authenticated;

revoke execute on function public.decrement_my_user_stat(text, integer) from public, anon;
grant execute on function public.decrement_my_user_stat(text, integer) to authenticated;

revoke execute on function public.delete_community_room(uuid) from public, anon;
grant execute on function public.delete_community_room(uuid) to authenticated;

revoke execute on function public.increment_my_user_stat(text, integer) from public, anon;
grant execute on function public.increment_my_user_stat(text, integer) to authenticated;

revoke execute on function public.join_community_room(uuid, text) from public, anon;
grant execute on function public.join_community_room(uuid, text) to authenticated;

revoke execute on function public.join_community_room_by_code(text) from public, anon;
grant execute on function public.join_community_room_by_code(text) to authenticated;

revoke execute on function public.leave_community_room(uuid) from public, anon;
grant execute on function public.leave_community_room(uuid) to authenticated;

revoke execute on function public.remove_community_room_member(uuid, uuid) from public, anon;
grant execute on function public.remove_community_room_member(uuid, uuid) to authenticated;

revoke execute on function public.rotate_community_room_invite(uuid) from public, anon;
grant execute on function public.rotate_community_room_invite(uuid) to authenticated;

revoke execute on function public.set_community_room_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_community_room_member_role(uuid, uuid, text) to authenticated;

revoke execute on function public.toggle_comment_like(bigint) from public, anon;
grant execute on function public.toggle_comment_like(bigint) to authenticated;

revoke execute on function public.update_community_room(uuid, text, text, boolean) from public, anon;
grant execute on function public.update_community_room(uuid, text, text, boolean) to authenticated;

-- These two helpers are referenced by public-room RLS policies and are scoped
-- by auth.uid(), so anonymous read checks must remain available.
grant execute on function public.get_community_room_role(uuid) to anon, authenticated;
grant execute on function public.is_community_room_member(uuid) to anon, authenticated;

revoke execute on function public.is_community_room_manager(uuid) from public, anon;
grant execute on function public.is_community_room_manager(uuid) to authenticated;
