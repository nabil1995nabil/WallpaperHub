-- The room role lookup is only used by authenticated room administration
-- and invite policies. Anonymous users should not be able to call the RPC.
revoke execute on function public.get_community_room_role(uuid) from public, anon;
grant execute on function public.get_community_room_role(uuid) to authenticated;
