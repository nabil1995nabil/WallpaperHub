-- WallpaperHub rewarded-ad points (0.50 per verified AdMob SSV callback).
-- Run once in Supabase SQL Editor before enabling ADMOB_REWARDED_AD_UNIT_ID.
-- Grants are idempotent per transaction, capped per UTC day, with cooldown.

begin;

alter table public.user_points_reward_events
    drop constraint if exists user_points_reward_events_reward_type_check;
alter table public.user_points_reward_events
    add constraint user_points_reward_events_reward_type_check
    check (reward_type in ('like','comment','active_time','referral','rewarded_ad'));

create or replace function public.award_wallpaperhub_rewarded_ad(
    p_user_id uuid,
    p_transaction_id text,
    p_session_nonce text,
    p_points numeric,
    p_daily_cap integer,
    p_cooldown_seconds integer
)
returns table(success boolean, awarded boolean, points numeric, daily_limit boolean, cooldown boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_today_count integer;
    v_last_at timestamptz;
begin
    if p_user_id is null
       or nullif(trim(p_transaction_id),'') is null
       or nullif(trim(p_session_nonce),'') is null
       or p_points is null or p_points <= 0 or p_points > 5 then
        raise exception 'Invalid rewarded-ad grant';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

    -- Duplicate Google callback for the same transaction: never pay twice.
    if exists (
        select 1 from public.user_points_reward_events e
        where e.user_id = p_user_id
          and e.event_key = 'rewarded_ad:' || p_transaction_id
    ) then
        return query select true, false, 0::numeric, false, false;
        return;
    end if;

    select count(*)::integer, max(e.created_at)
      into v_today_count, v_last_at
      from public.user_points_reward_events e
     where e.user_id = p_user_id
       and e.reward_type = 'rewarded_ad'
       and e.created_at >= date_trunc('day', now());

    if v_today_count >= greatest(1, coalesce(p_daily_cap, 10)) then
        return query select true, false, 0::numeric, true, false;
        return;
    end if;

    if v_last_at is not null
       and coalesce(p_cooldown_seconds,0) > 0
       and v_last_at > now() - make_interval(secs => p_cooldown_seconds) then
        return query select true, false, 0::numeric, false, true;
        return;
    end if;

    insert into public.user_points_reward_events
        (user_id, event_key, reward_type, points, reason, reference_id)
    values
        (p_user_id, 'rewarded_ad:' || p_transaction_id, 'rewarded_ad',
         p_points, 'rewarded_ad_completed', p_session_nonce)
    on conflict (user_id, event_key) do nothing;

    if not found then
        return query select true, false, 0::numeric, false, false;
        return;
    end if;

    return query select true, true, p_points, false, false;
end;
$$;

revoke all on function public.award_wallpaperhub_rewarded_ad(uuid,text,text,numeric,integer,integer)
    from public, anon, authenticated;
grant execute on function public.award_wallpaperhub_rewarded_ad(uuid,text,text,numeric,integer,integer)
    to service_role;

notify pgrst, 'reload schema';
commit;
