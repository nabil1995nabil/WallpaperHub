begin;

create table if not exists public.site_maintenance_settings (
    id smallint primary key default 1 check (id = 1),
    site_enabled boolean not null default false,
    site_starts_at timestamptz,
    site_ends_at timestamptz,
    site_title text not null default 'صيانة مجدولة',
    site_message text not null default 'نعمل على تحسين WallpaperHub. سنعود إليكم قريباً.',
    server_paused boolean not null default false,
    server_starts_at timestamptz,
    server_ends_at timestamptz,
    page_rules jsonb not null default '[]'::jsonb,
    updated_by uuid references auth.users(id) on delete set null,
    updated_at timestamptz not null default now(),
    constraint site_maintenance_page_rules_array_check
      check (jsonb_typeof(page_rules) = 'array')
);

insert into public.site_maintenance_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.site_maintenance_settings enable row level security;
revoke all privileges on table public.site_maintenance_settings from public, anon, authenticated;
grant all privileges on table public.site_maintenance_settings to service_role;

alter table public.notifications
  add column if not exists maintenance_target text;

comment on table public.site_maintenance_settings is
  'Server-only global, server-service and per-page maintenance controls for WallpaperHub.';
comment on column public.notifications.maintenance_target is
  'Validated internal path opened by a site maintenance notification.';

commit;
