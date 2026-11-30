-- Track deduplicated wallpaper views without storing raw visitor identifiers.
create table if not exists public.wallpaper_view_events (
 wallpaper_id bigint not null references public.wallpapers(id) on delete cascade,
 visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
 last_viewed_at timestamptz not null default now(),
 primary key (wallpaper_id,visitor_hash)
);
create index if not exists wallpaper_view_events_last_viewed_at_idx on public.wallpaper_view_events(last_viewed_at);
alter table public.wallpaper_view_events enable row level security;
revoke all on table public.wallpaper_view_events from public,anon,authenticated;
grant all on table public.wallpaper_view_events to service_role;
create or replace function public.record_wallpaper_view(p_wallpaper_id bigint,p_visitor_hash text)
returns table(recorded boolean,total_views bigint)
language plpgsql security invoker set search_path=public,pg_temp
as $function$
declare changed_rows integer:=0;
begin
 if p_wallpaper_id is null or p_wallpaper_id<=0 then raise exception 'invalid wallpaper id'; end if;
 if p_visitor_hash is null or p_visitor_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid visitor hash'; end if;
 insert into public.wallpaper_view_events(wallpaper_id,visitor_hash,last_viewed_at) values(p_wallpaper_id,p_visitor_hash,now())
 on conflict(wallpaper_id,visitor_hash) do update set last_viewed_at=now()
 where public.wallpaper_view_events.last_viewed_at<=now()-interval '10 minutes';
 get diagnostics changed_rows=row_count;
 if changed_rows>0 then
  update public.wallpapers as w set views=coalesce(w.views,0)+1 where w.id=p_wallpaper_id returning w.views into total_views;
  if not found then raise exception 'wallpaper not found'; end if;
  recorded:=true;
 else
  select coalesce(w.views,0) into total_views from public.wallpapers as w where w.id=p_wallpaper_id;
  if not found then raise exception 'wallpaper not found'; end if;
  recorded:=false;
 end if;
 return next;
end;
$function$;
revoke all on function public.record_wallpaper_view(bigint,text) from public,anon,authenticated;
grant execute on function public.record_wallpaper_view(bigint,text) to service_role;
