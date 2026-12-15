alter table public.community_appeal_messages
  add column if not exists attachments jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'community_appeal_messages_attachments_array_check'
      and conrelid = 'public.community_appeal_messages'::regclass
  ) then
    alter table public.community_appeal_messages
      add constraint community_appeal_messages_attachments_array_check
      check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 4);
  end if;
end
$$;

create table if not exists public.community_support_conversations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  category text not null default 'general'
    check (category in ('general','technical','account','wallpaper','idea','report','other')),
  subject text not null default 'طلب دعم',
  status text not null default 'open'
    check (status in ('open','waiting_user','resolved')),
  priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz,
  last_message_preview text not null default '',
  last_message_sender_role text not null default 'user'
    check (last_message_sender_role in ('user','owner')),
  owner_unread boolean not null default false,
  user_unread boolean not null default false
);

alter table public.community_support_conversations enable row level security;
revoke all on table public.community_support_conversations from public, anon, authenticated;

create index if not exists community_support_conversations_status_updated_idx
  on public.community_support_conversations(status, updated_at desc);

create index if not exists community_appeal_messages_conversation_created_idx
  on public.community_appeal_messages(conversation_user_id, created_at desc);

with latest as (
  select distinct on (conversation_user_id)
    conversation_user_id, sender_role, message, created_at
  from public.community_appeal_messages
  order by conversation_user_id, created_at desc, id desc
),
firsts as (
  select conversation_user_id, min(created_at) as first_message_at
  from public.community_appeal_messages
  group by conversation_user_id
)
insert into public.community_support_conversations (
  user_id, category, subject, status, priority,
  created_at, updated_at, last_message_at, last_message_preview,
  last_message_sender_role, owner_unread, user_unread
)
select
  latest.conversation_user_id,
  'general',
  'محادثة سابقة',
  case when latest.sender_role = 'owner' then 'waiting_user' else 'open' end,
  'normal',
  firsts.first_message_at,
  latest.created_at,
  latest.created_at,
  left(coalesce(nullif(latest.message, ''), 'تم إرسال مرفق'), 180),
  case when latest.sender_role = 'owner' then 'owner' else 'user' end,
  latest.sender_role <> 'owner',
  latest.sender_role = 'owner'
from latest
join firsts using (conversation_user_id)
on conflict (user_id) do nothing;
