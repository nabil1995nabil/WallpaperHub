-- A wallpaper like is one unique user_id per wallpaper_id. This repairs
-- counters without deleting duplicate legacy rows.
create or replace function public.get_wallpaper_like_count(p_wallpaper_id bigint)
returns bigint
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
    select count(distinct user_id)::bigint
    from public.likes
    where wallpaper_id = p_wallpaper_id
      and user_id is not null
      and btrim(user_id) <> '';
$function$;

revoke all on function public.get_wallpaper_like_count(bigint)
    from public, anon, authenticated;
grant execute on function public.get_wallpaper_like_count(bigint)
    to service_role;
