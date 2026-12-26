-- Forum message id is bigint; the client optimistic id is a uuid and must
-- live in its own column so inserts stop failing and retries stay idempotent.
alter table public.community_room_messages
  add column if not exists client_message_id uuid;

create unique index if not exists community_room_messages_client_message_id_key
  on public.community_room_messages (client_message_id)
  where client_message_id is not null;
