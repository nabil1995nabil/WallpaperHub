-- The function returns an OUT column named active_seconds. Qualify the
-- table-side reference in the UPDATE expression to avoid PL/pgSQL variable
-- ambiguity while preserving the existing heartbeat and reward calculation.
create or replace function public.record_wallpaperhub_active_time_reward(p_user_id uuid)
returns table(
    success boolean,
    awarded integer,
    points numeric,
    active_seconds bigint,
    seconds_to_next_reward integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_now timestamptz := clock_timestamp();
    v_state public.user_active_reward_state%rowtype;
    v_delta numeric;
    v_added integer := 0;
    v_old_cycles bigint;
    v_new_seconds bigint;
    v_new_cycles bigint;
    v_due integer := 0;
    v_cycle bigint;
begin
    if p_user_id is null then
        raise exception 'User is required';
    end if;

    insert into public.user_active_reward_state (user_id, last_heartbeat_at)
    values (p_user_id, v_now)
    on conflict (user_id) do nothing;

    select * into v_state
    from public.user_active_reward_state
    where user_id = p_user_id
    for update;

    v_delta := extract(epoch from (v_now - v_state.last_heartbeat_at));

    -- Heartbeats arrive about once per minute. Count only plausible intervals.
    -- Very short duplicate pings do not reset the baseline; long gaps do not earn time.
    if v_delta >= 35 and v_delta <= 125 then
        v_added := least(90, floor(v_delta)::integer);
        update public.user_active_reward_state as state
        set last_heartbeat_at = v_now,
            active_seconds = state.active_seconds + v_added,
            updated_at = v_now
        where state.user_id = p_user_id;
    elsif v_delta > 125 then
        update public.user_active_reward_state as state
        set last_heartbeat_at = v_now,
            updated_at = v_now
        where state.user_id = p_user_id;
    end if;

    select * into v_state
    from public.user_active_reward_state
    where user_id = p_user_id;

    v_new_seconds := v_state.active_seconds;
    v_old_cycles := v_state.awarded_cycles;
    v_new_cycles := floor(v_new_seconds / 600.0)::bigint;
    v_due := greatest(0, (v_new_cycles - v_old_cycles)::integer);

    if v_due > 0 then
        for v_cycle in (v_old_cycles + 1)..v_new_cycles loop
            insert into public.user_points_reward_events
                (user_id, event_key, reward_type, points, reason, reference_id)
            values
                (p_user_id, 'active_time:' || v_cycle::text, 'active_time',
                 0.25, 'active_time_10_minutes', v_cycle::text)
            on conflict (user_id, event_key) do nothing;
        end loop;

        update public.user_active_reward_state
        set awarded_cycles = v_new_cycles,
            updated_at = v_now
        where user_id = p_user_id;
    end if;

    return query
    select true,
           v_due,
           (v_due::numeric * 0.25)::numeric,
           v_new_seconds,
           (600 - (v_new_seconds % 600))::integer;
end;
$$;

notify pgrst, 'reload schema';
