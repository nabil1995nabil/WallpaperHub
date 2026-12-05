-- Server-authoritative AI content moderation for WallpaperHub.
-- Text and image screening is performed by the trusted server only.
create table if not exists public.content_moderation_settings (
  id boolean primary key default true check (id is true),
  enabled boolean not null default true,
  text_enabled boolean not null default true,
  image_enabled boolean not null default true,
  block_personal_photos boolean not null default true,
  auto_sanctions_enabled boolean not null default true,
  sanction_durations jsonb not null default '{"2":60,"3":360,"4":1440,"5":4320,"6":10080,"7":43200}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.content_moderation_settings (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.content_moderation_events (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null check (content_type in ('social_post','social_poll','social_comment','wallpaper_submission')),
  content_id text null,
  decision text not null check (decision in ('removed','warning','temporary_ban')),
  reason_code text not null,
  categories jsonb not null default '{}'::jsonb,
  confidence numeric(5,4) null,
  offense_count integer not null default 1 check (offense_count >= 1),
  sanction_level integer not null default 0 check (sanction_level >= 0),
  sanction_until timestamptz null,
  created_at timestamptz not null default now()
);
create index if not exists content_moderation_events_user_created_idx
  on public.content_moderation_events (user_id, created_at desc);
create index if not exists content_moderation_events_created_idx
  on public.content_moderation_events (created_at desc);

alter table public.content_moderation_settings enable row level security;
alter table public.content_moderation_events enable row level security;
revoke all on table public.content_moderation_settings from public, anon, authenticated;
revoke all on table public.content_moderation_events from public, anon, authenticated;
grant all on table public.content_moderation_settings to service_role;
grant all on table public.content_moderation_events to service_role;
grant usage, select on sequence public.content_moderation_events_id_seq to service_role;

-- Do not allow direct client inserts that could bypass AI screening.
-- The API server uses the service_role key after moderation succeeds.
drop policy if exists social_posts_insert on public.social_posts;
drop policy if exists social_posts_ai_moderation_server_only on public.social_posts;
drop policy if exists social_comments_insert on public.social_post_comments;
drop policy if exists social_comments_ai_moderation_server_only on public.social_post_comments;
revoke insert on table public.social_posts from anon, authenticated;
revoke insert on table public.social_post_comments from anon, authenticated;
grant insert on table public.social_posts to service_role;
grant insert on table public.social_post_comments to service_role;
