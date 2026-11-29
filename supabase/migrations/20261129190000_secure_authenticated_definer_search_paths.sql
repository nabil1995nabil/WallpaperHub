-- SECURITY DEFINER room/stat/comment RPCs intentionally remain callable by
-- authenticated users because the application uses them. Every function checks
-- auth.uid(); pg_temp is explicitly last so temp objects cannot shadow trusted
-- public/auth objects during a SECURITY DEFINER call.
alter function public.create_community_room(text, text, boolean)
  set search_path = public, auth, pg_temp;
alter function public.decrement_my_user_stat(text, integer)
  set search_path = public, pg_temp;
alter function public.delete_community_room(uuid)
  set search_path = public, auth, pg_temp;
alter function public.increment_my_user_stat(text, integer)
  set search_path = public, pg_temp;
alter function public.join_community_room(uuid, text)
  set search_path = public, auth, pg_temp;
alter function public.join_community_room_by_code(text)
  set search_path = public, auth, pg_temp;
alter function public.leave_community_room(uuid)
  set search_path = public, auth, pg_temp;
alter function public.remove_community_room_member(uuid, uuid)
  set search_path = public, auth, pg_temp;
alter function public.rotate_community_room_invite(uuid)
  set search_path = public, auth, pg_temp;
alter function public.set_community_room_member_role(uuid, uuid, text)
  set search_path = public, auth, pg_temp;
alter function public.toggle_comment_like(bigint)
  set search_path = public, auth, pg_temp;
alter function public.update_community_room(uuid, text, text, boolean)
  set search_path = public, auth, pg_temp;
