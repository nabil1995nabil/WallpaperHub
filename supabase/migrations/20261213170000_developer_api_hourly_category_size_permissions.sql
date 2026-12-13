-- Developer API: fixed 20 wallpapers per rolling hour, per-key category and image-size permissions.
-- Existing keys retain access to all current categories and all output sizes.
alter table public.api_tokens
    add column if not exists hourly_requests integer not null default 0,
    add column if not exists hourly_window_start timestamptz,
    add column if not exists allowed_categories text[] not null default array['*']::text[],
    add column if not exists allowed_image_sizes text[] not null
        default array['small','medium','large','original']::text[];

update public.api_tokens
set daily_limit = 20
where daily_limit is distinct from 20;

create or replace function public.claim_developer_api_hourly_quota(
    p_token_id bigint,
    p_now timestamptz,
    p_max_items integer
)
returns table (
    granted integer,
    used integer,
    remaining integer,
    reset_at timestamptz
)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
    v_limit constant integer := 20;
    v_now timestamptz := coalesce(p_now, now());
    v_used integer := 0;
    v_window_start timestamptz;
    v_granted integer := 0;
begin
    if p_token_id is null or p_max_items is null or p_max_items < 0 then
        raise exception 'Invalid developer API hourly quota claim';
    end if;

    select
        greatest(coalesce(t.hourly_requests, 0), 0),
        t.hourly_window_start
    into v_used, v_window_start
    from public.api_tokens as t
    where t.id = p_token_id
      and t.active is true
    for update;

    if not found then
        return query select 0, 0, 0, v_now;
        return;
    end if;

    if v_window_start is null or v_now >= v_window_start + interval '1 hour' then
        v_window_start := v_now;
        v_used := 0;
    end if;

    v_used := least(v_used, v_limit);
    v_granted := least(greatest(p_max_items, 0), greatest(v_limit - v_used, 0));

    update public.api_tokens as t
    set hourly_requests = v_used + v_granted,
        hourly_window_start = v_window_start,
        last_used = case when v_granted > 0 then v_now else t.last_used end
    where t.id = p_token_id
      and t.active is true;

    return query
    select
        v_granted,
        v_used + v_granted,
        greatest(v_limit - (v_used + v_granted), 0),
        v_window_start + interval '1 hour';
end;
$function$;

revoke all on function public.claim_developer_api_hourly_quota(bigint, timestamptz, integer)
    from public, anon, authenticated;
grant execute on function public.claim_developer_api_hourly_quota(bigint, timestamptz, integer)
    to service_role;
