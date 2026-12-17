begin;

alter table public.notifications
  add column if not exists maintenance_notice_id bigint;

create unique index if not exists notifications_maintenance_notice_recipient_uidx
  on public.notifications (maintenance_notice_id,user_id)
  where maintenance_notice_id is not null and user_id is not null;

comment on column public.notifications.maintenance_notice_id is
  'Idempotency key linking a maintenance notification to its scheduled queue item.';

commit;
