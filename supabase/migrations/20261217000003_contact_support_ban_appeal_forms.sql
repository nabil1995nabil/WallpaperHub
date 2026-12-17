alter table public.community_appeal_messages
  add column if not exists message_type text not null default 'text',
  add column if not exists message_data jsonb not null default '{}'::jsonb,
  add column if not exists reply_to_message_id bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'community_appeal_messages_message_type_check'
      and conrelid = 'public.community_appeal_messages'::regclass
  ) then
    alter table public.community_appeal_messages
      add constraint community_appeal_messages_message_type_check
      check (message_type in ('text','form','form_submission'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'community_appeal_messages_message_data_object_check'
      and conrelid = 'public.community_appeal_messages'::regclass
  ) then
    alter table public.community_appeal_messages
      add constraint community_appeal_messages_message_data_object_check
      check (jsonb_typeof(message_data) = 'object');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'community_appeal_messages_reply_to_message_id_fkey'
      and conrelid = 'public.community_appeal_messages'::regclass
  ) then
    alter table public.community_appeal_messages
      add constraint community_appeal_messages_reply_to_message_id_fkey
      foreign key (reply_to_message_id)
      references public.community_appeal_messages(id)
      on delete set null;
  end if;
end
$$;

create unique index if not exists community_appeal_messages_single_form_submission_uidx
  on public.community_appeal_messages (reply_to_message_id)
  where message_type = 'form_submission' and reply_to_message_id is not null;
