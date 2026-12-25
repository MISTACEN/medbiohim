-- P0 SECURITY: the MA10 SECURITY DEFINER RPC must never be directly callable
-- by anon/authenticated. The API route performs its own CONTENT_MODERATORS
-- gate and calls this function only through a server-side service_role client.
--
-- Deployment order:
--   1. Deploy workers/api route using createServiceClient (fail-closed).
--   2. Verify the route works with the configured service-role secret.
--   3. Apply this migration to the intended Supabase project.
--   4. Verify authenticated PostgREST RPC calls are denied while the API route
--      continues to build complete variants.
--
-- This is intentionally additive. Do not edit the historical MA10 migration.

begin;

revoke all on function public.medbiohim_build_test_variants(
  uuid, text, uuid, uuid[], integer, integer, text, uuid, uuid, integer, integer, boolean
) from public, anon, authenticated;

grant execute on function public.medbiohim_build_test_variants(
  uuid, text, uuid, uuid[], integer, integer, text, uuid, uuid, integer, integer, boolean
) to service_role;

commit;

-- Post-apply verification:
--   select
--     has_function_privilege('anon',
--       'public.medbiohim_build_test_variants(uuid,text,uuid,uuid[],integer,integer,text,uuid,uuid,integer,integer,boolean)',
--       'EXECUTE') as anon_can_execute,
--     has_function_privilege('authenticated',
--       'public.medbiohim_build_test_variants(uuid,text,uuid,uuid[],integer,integer,text,uuid,uuid,integer,integer,boolean)',
--       'EXECUTE') as authenticated_can_execute,
--     has_function_privilege('service_role',
--       'public.medbiohim_build_test_variants(uuid,text,uuid,uuid[],integer,integer,text,uuid,uuid,integer,integer,boolean)',
--       'EXECUTE') as service_role_can_execute;
-- Expected: false, false, true.
