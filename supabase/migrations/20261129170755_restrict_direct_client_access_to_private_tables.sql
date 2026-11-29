-- Private messaging is served through authenticated server endpoints.
-- Keep only the SELECT grant required by authenticated Realtime subscribers
-- on private_messages; row visibility remains constrained by the membership RLS policy.
revoke all privileges on table public.private_conversations
  from public, anon, authenticated;

revoke all privileges on table public.private_messages
  from public, anon, authenticated;
grant select on table public.private_messages to authenticated;

-- Push subscriptions contain endpoint and key material and are server-managed.
revoke all privileges on table public.push_subscriptions
  from public, anon, authenticated;
