create table if not exists public.community_support_settings (
  id boolean primary key default true check (id is true),
  ai_enabled boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.community_support_settings (id, ai_enabled)
values (true, true)
on conflict (id) do nothing;

alter table public.community_support_settings enable row level security;

revoke all on table public.community_support_settings from public, anon, authenticated;
grant select, insert, update on table public.community_support_settings to service_role;
