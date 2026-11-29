-- Split public room visibility from membership-only visibility.
-- Anonymous visitors can see public rooms without calling a SECURITY DEFINER
-- membership helper. Authenticated members retain access to their private rooms.
drop policy if exists community_rooms_read on public.community_rooms;

create policy community_rooms_public_read
  on public.community_rooms
  for select
  to anon
  using (is_private = false);

create policy community_rooms_member_read
  on public.community_rooms
  for select
  to authenticated
  using ((is_private = false) or public.is_community_room_member(id));

revoke execute on function public.is_community_room_member(uuid) from public, anon;
grant execute on function public.is_community_room_member(uuid) to authenticated;

alter function public.get_community_room_role(uuid) set search_path = '';
alter function public.is_community_room_member(uuid) set search_path = '';
alter function public.is_community_room_manager(uuid) set search_path = '';
