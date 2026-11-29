-- MAINTAIN is a PostgreSQL 17 table privilege and is not governed by RLS.
-- Browser-facing roles must not initiate maintenance operations on public tables.
-- Preserve service_role and owner privileges for trusted backend/database operations.
revoke maintain on all tables in schema public
from public, anon, authenticated;
