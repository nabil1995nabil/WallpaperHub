ALTER TABLE public.user_section_read_state
  DROP CONSTRAINT IF EXISTS user_section_read_state_section_key_check;

ALTER TABLE public.user_section_read_state
  ADD CONSTRAINT user_section_read_state_section_key_check
  CHECK (section_key = ANY (ARRAY['community'::text, 'contact'::text, 'notice'::text]));

CREATE OR REPLACE FUNCTION public.mark_user_section_read(p_user_id uuid, p_section_key text)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_read_at timestamptz;
BEGIN
  IF p_section_key IS NULL OR p_section_key NOT IN ('community', 'contact', 'notice') THEN
    RAISE EXCEPTION 'Invalid section key';
  END IF;

  INSERT INTO public.user_section_read_state (user_id, section_key, last_read_at)
  VALUES (p_user_id, p_section_key, pg_catalog.now())
  ON CONFLICT (user_id, section_key)
  DO UPDATE SET last_read_at = EXCLUDED.last_read_at
  RETURNING last_read_at INTO v_read_at;

  RETURN v_read_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_user_section_read(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_user_section_read(uuid, text) TO service_role;
