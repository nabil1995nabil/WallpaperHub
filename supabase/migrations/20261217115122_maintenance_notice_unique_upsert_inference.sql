begin;

drop index if exists public.notifications_maintenance_notice_recipient_uidx;

create unique index if not exists notifications_maintenance_notice_recipient_uidx
  on public.notifications (maintenance_notice_id,user_id);

commit;
