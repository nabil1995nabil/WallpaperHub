-- Remove inherited direct Data API privileges from legacy server-owned tables.
-- RLS without policies blocks row access, but does not block TRUNCATE.
-- All application reads/writes for these tables go through the trusted
-- Express server using the service_role key; retain service_role privileges.
revoke all privileges on table
  public.admin_audit_logs,
  public.announcements,
  public.community_appeal_messages,
  public.community_message_reactions,
  public.community_message_reports,
  public.community_pinned_messages,
  public.likes,
  public.medal_definitions,
  public.mentions,
  public.user_admin_controls,
  public.user_admin_warnings,
  public.user_announcement_reads,
  public.user_follows,
  public.user_medals,
  public.user_section_read_state,
  public.wallpaper_submissions
from public, anon, authenticated;
