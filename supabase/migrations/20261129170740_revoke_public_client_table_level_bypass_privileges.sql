-- RLS protects row-level operations, but TRUNCATE is not governed by RLS.
-- Browser-facing roles never need to create triggers or add foreign keys either.
-- Remove these elevated table privileges throughout the exposed public schema.
-- Keep service_role and database-owner capabilities unchanged.
revoke truncate, references, trigger
on all tables in schema public
from public, anon, authenticated;
