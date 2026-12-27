-- Move privileged Drive queue processing out of the exposed public schema.
-- Keep the existing PostgREST RPC endpoint and argument names for drive.gs.
ALTER FUNCTION public.drive_sinkron(text,jsonb) SET SCHEMA pkh_private;

-- The public function is only an invoker wrapper; privileged work stays private.
GRANT USAGE ON SCHEMA pkh_private TO authenticated;

CREATE FUNCTION public.drive_sinkron(kunci text, opsi jsonb)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT pkh_private.drive_sinkron(kunci, opsi)
$function$;

REVOKE ALL ON FUNCTION pkh_private.drive_sinkron(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION pkh_private.drive_sinkron(text,jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.drive_sinkron(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.drive_sinkron(text,jsonb) TO authenticated;

-- Private queue tables have no direct client grants or client RLS policies.
ALTER TABLE pkh_private.drive ENABLE ROW LEVEL SECURITY;
ALTER TABLE pkh_private.kiriman ENABLE ROW LEVEL SECURITY;

COMMENT ON FUNCTION public.drive_sinkron(text,jsonb)
IS 'PostgREST invoker wrapper; privileged implementation is isolated in pkh_private.';
COMMENT ON FUNCTION pkh_private.drive_sinkron(text,jsonb)
IS 'Authenticated Drive connector worker; validates server-managed device metadata and per-device secret.';

NOTIFY pgrst, 'reload schema';
