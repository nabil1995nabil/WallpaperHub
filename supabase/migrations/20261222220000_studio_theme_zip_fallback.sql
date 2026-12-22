-- Allow theme-pack ZIP uploads to the social-posts bucket so the studio
-- share fallback (when ImageKit upload fails) can store wallpaperhub-theme-*.zip
-- in the user's own folder. Existing RLS policies already restrict inserts
-- to authenticated users writing under their own uid folder.
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct mime)
  from unnest(coalesce(allowed_mime_types, array[]::text[]) || array['application/zip']) as mime
)
where id = 'social-posts'
  and not ('application/zip' = any (coalesce(allowed_mime_types, array[]::text[])));
