-- Private aggregate signals for learning each member's wallpaper interests.
-- Matches Supabase migration 20261209032220_create_user_wallpaper_interest.

create table if not exists public.user_wallpaper_interest (
    user_id uuid not null references auth.users(id) on delete cascade,
    wallpaper_id bigint not null references public.wallpapers(id) on delete cascade,
    category text not null default 'other',
    view_count integer not null default 0 check (view_count >= 0),
    active_seconds bigint not null default 0 check (active_seconds >= 0),
    last_viewed_at timestamptz,
    last_engaged_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, wallpaper_id)
);

create index if not exists user_wallpaper_interest_user_last_viewed_idx
    on public.user_wallpaper_interest (user_id, last_viewed_at desc);

create index if not exists user_wallpaper_interest_user_category_idx
    on public.user_wallpaper_interest (user_id, category);

alter table public.user_wallpaper_interest enable row level security;
revoke all on table public.user_wallpaper_interest from public, anon, authenticated;
grant all on table public.user_wallpaper_interest to service_role;

comment on table public.user_wallpaper_interest is
    'Private per-user wallpaper interest aggregates used only by the recommendation engine.';

create or replace function public.record_user_wallpaper_interest(
    p_user_id uuid,
    p_wallpaper_id bigint,
    p_count_view boolean default false,
    p_active_seconds integer default 0
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
    v_category text;
    v_seconds integer;
    v_view_increment integer;
begin
    if p_user_id is null or p_wallpaper_id is null or p_wallpaper_id <= 0 then
        raise exception 'invalid wallpaper interest reference';
    end if;

    select lower(coalesce(nullif(btrim(w.category), ''), 'other'))
      into v_category
      from public.wallpapers as w
     where w.id = p_wallpaper_id;

    if not found then
        raise exception 'wallpaper not found';
    end if;

    v_seconds := least(180, greatest(0, coalesce(p_active_seconds, 0)));
    v_view_increment := case when coalesce(p_count_view, false) then 1 else 0 end;

    if v_view_increment = 0 and v_seconds = 0 then
        return;
    end if;

    insert into public.user_wallpaper_interest (
        user_id,
        wallpaper_id,
        category,
        view_count,
        active_seconds,
        last_viewed_at,
        last_engaged_at,
        updated_at
    )
    values (
        p_user_id,
        p_wallpaper_id,
        v_category,
        v_view_increment,
        v_seconds,
        case when v_view_increment > 0 then now() else null end,
        case when v_seconds > 0 then now() else null end,
        now()
    )
    on conflict (user_id, wallpaper_id) do update
       set category = excluded.category,
           view_count = public.user_wallpaper_interest.view_count + excluded.view_count,
           active_seconds = least(
               1000000,
               public.user_wallpaper_interest.active_seconds + excluded.active_seconds
           ),
           last_viewed_at = case
               when excluded.view_count > 0 then now()
               else public.user_wallpaper_interest.last_viewed_at
           end,
           last_engaged_at = case
               when excluded.active_seconds > 0 then now()
               else public.user_wallpaper_interest.last_engaged_at
           end,
           updated_at = now();
end;
$function$;

revoke all on function public.record_user_wallpaper_interest(uuid, bigint, boolean, integer)
    from public, anon, authenticated;
grant execute on function public.record_user_wallpaper_interest(uuid, bigint, boolean, integer)
    to service_role;
