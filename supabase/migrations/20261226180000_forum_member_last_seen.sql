alter table public.community_room_members
  add column if not exists last_seen_at timestamptz;

create or replace function public.touch_community_room_presence(p_room_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  update public.community_room_members
     set last_seen_at = v_now
   where room_id = p_room_id
     and user_id = auth.uid()
     and status = 'active';
  return v_now;
end;
$$;

revoke all on function public.touch_community_room_presence(uuid) from public;
grant execute on function public.touch_community_room_presence(uuid) to authenticated;
