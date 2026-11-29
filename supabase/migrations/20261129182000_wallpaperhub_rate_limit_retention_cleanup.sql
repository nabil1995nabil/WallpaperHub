-- Keep the shared rate-limit store bounded over time.
create index if not exists wh_api_rate_limits_updated_at_idx
  on public.wh_api_rate_limits (updated_at);

create or replace function public.wh_consume_api_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_hits integer;
begin
  if p_bucket_key is null
     or length(p_bucket_key) < 32
     or length(p_bucket_key) > 128
     or p_window_seconds is null
     or p_window_seconds < 1
     or p_window_seconds > 86400
     or p_max_requests is null
     or p_max_requests < 1
     or p_max_requests > 10000 then
    raise exception 'Invalid rate limit parameters';
  end if;

  -- Opportunistic retention cleanup keeps storage bounded without requiring
  -- a scheduled job or an extra paid service.
  if random() < 0.01 then
    delete from public.wh_api_rate_limits
    where updated_at < statement_timestamp() - interval '2 days';
  end if;

  insert into public.wh_api_rate_limits as current_bucket
    (bucket_key, window_started_at, hit_count, updated_at)
  values
    (p_bucket_key, statement_timestamp(), 1, statement_timestamp())
  on conflict (bucket_key) do update
  set
    hit_count = case
      when current_bucket.window_started_at <=
           statement_timestamp() - make_interval(secs => p_window_seconds)
        then 1
      else current_bucket.hit_count + 1
    end,
    window_started_at = case
      when current_bucket.window_started_at <=
           statement_timestamp() - make_interval(secs => p_window_seconds)
        then statement_timestamp()
      else current_bucket.window_started_at
    end,
    updated_at = statement_timestamp()
  returning hit_count into v_hits;

  return v_hits <= p_max_requests;
end;
$function$;

revoke all on function public.wh_consume_api_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.wh_consume_api_rate_limit(text, integer, integer)
  to service_role;
