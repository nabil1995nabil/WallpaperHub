-- Count likes as unique (wallpaper_id, user_id) pairs without deleting legacy duplicate rows.
create index if not exists wallpapers_user_id_id_idx
    on public.wallpapers (user_id, id);

create index if not exists likes_wallpaper_user_id_idx
    on public.likes (wallpaper_id, user_id);

create or replace function public.get_wallpaper_owner_stats(p_owner_uid text)
returns table (
    wallpapers_published bigint,
    total_views bigint,
    total_downloads bigint,
    total_likes bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
    with owned_wallpapers as materialized (
        select
            id,
            greatest(coalesce(views, 0), 0)::bigint as views,
            greatest(coalesce(downloads, 0), 0)::bigint as downloads
        from public.wallpapers
        where user_id = p_owner_uid
    )
    select
        count(owned_wallpapers.id)::bigint,
        coalesce(sum(owned_wallpapers.views), 0)::bigint,
        coalesce(sum(owned_wallpapers.downloads), 0)::bigint,
        coalesce((
            select count(distinct (likes.wallpaper_id, likes.user_id))::bigint
            from public.likes as likes
            inner join owned_wallpapers
                on owned_wallpapers.id = likes.wallpaper_id
            where likes.user_id is not null
              and btrim(likes.user_id) <> ''
        ), 0)::bigint
    from owned_wallpapers;
$function$;

revoke all on function public.get_wallpaper_owner_stats(text)
    from public, anon, authenticated;
grant execute on function public.get_wallpaper_owner_stats(text)
    to service_role;
