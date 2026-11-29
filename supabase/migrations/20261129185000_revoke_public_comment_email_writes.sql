-- No public client needs to insert or modify the private email field on comments.
revoke insert (email), update (email)
  on table public.comments
  from public, anon, authenticated;
