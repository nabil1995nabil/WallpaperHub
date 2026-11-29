-- These legacy client-callable SECURITY DEFINER functions have no live
-- application call sites. Keep service_role access for controlled server use,
-- but prevent browser sessions from forging profile counters or legacy likes.
revoke execute on function public.increment_my_user_stat(text, integer)
  from public, anon, authenticated;
revoke execute on function public.decrement_my_user_stat(text, integer)
  from public, anon, authenticated;
revoke execute on function public.toggle_comment_like(bigint)
  from public, anon, authenticated;

grant execute on function public.increment_my_user_stat(text, integer)
  to service_role;
grant execute on function public.decrement_my_user_stat(text, integer)
  to service_role;
grant execute on function public.toggle_comment_like(bigint)
  to service_role;
