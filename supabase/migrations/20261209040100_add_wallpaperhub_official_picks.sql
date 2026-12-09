-- Owner-curated official WallpaperHub homepage recommendations.
-- The browser can read the public marker, but only the server-side publishing path can set it.

alter table public.wallpapers
    add column if not exists wallpaperhub_pick boolean not null default false;

create index if not exists wallpapers_wallpaperhub_pick_id_idx
    on public.wallpapers (id desc)
    where wallpaperhub_pick is true;

-- Direct browser writes to wallpapers are already revoked. Keep this column explicitly protected too.
revoke update (wallpaperhub_pick)
    on table public.wallpapers
    from public, anon, authenticated;

comment on column public.wallpapers.wallpaperhub_pick is
    'True only when the site owner explicitly curates this wallpaper as an official WallpaperHub pick.';
