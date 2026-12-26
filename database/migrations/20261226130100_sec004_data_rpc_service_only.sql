-- =============================================================================
-- SEC-004C (волна 61, 26.12.2026): data RPC → service-only
--
-- medbiohim_cases_for_questions(uuid[]) и questions_topic_closed_counts(uuid) —
-- data RPC без user-параметра (только published-проекции). По решению владельца
-- (26.12, вариант А) клиентским ролям они недоступны: EXECUTE только у
-- service_role. Часть A уже сняла public/anon; этот файл снимает authenticated.
--
-- В коде оба вызова переведены на createServiceClient (fail-closed):
--   * medbiohim_cases_for_questions — workers/api/src/lib/cases.ts
--   * questions_topic_closed_counts — workers/api/src/routes/me-next-step.ts
--
-- Additive, идемпотентная: revoke/grant можно выполнять повторно.
-- Источник: docs/SEC-GRANTS-INVENTORY-2026-12-26.md §3.1, §5(б), §6.
-- =============================================================================

begin;

revoke execute on function public.medbiohim_cases_for_questions(uuid[]) from public, anon, authenticated;
grant execute on function public.medbiohim_cases_for_questions(uuid[]) to service_role;

revoke execute on function public.questions_topic_closed_counts(uuid) from public, anon, authenticated;
grant execute on function public.questions_topic_closed_counts(uuid) to service_role;

-- guard: обе функции существуют, клиентские роли EXECUTE потеряли,
-- service_role EXECUTE сохранил.
do $$
declare
  v_sig text;
  v_bad text := '';
begin
  foreach v_sig in array array[
    'public.medbiohim_cases_for_questions(uuid[])',
    'public.questions_topic_closed_counts(uuid)'
  ] loop
    if to_regprocedure(v_sig) is null then
      v_bad := v_bad || v_sig || ' missing; ';
      continue;
    end if;
    if has_function_privilege('anon', v_sig::regprocedure, 'EXECUTE')
       or has_function_privilege('authenticated', v_sig::regprocedure, 'EXECUTE') then
      v_bad := v_bad || v_sig || ' still executable by anon/authenticated; ';
    end if;
    if not has_function_privilege('service_role', v_sig::regprocedure, 'EXECUTE') then
      v_bad := v_bad || v_sig || ' service_role lost EXECUTE; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'SEC-004C guard failed: %', v_bad;
  end if;
end $$;

commit;

-- Post-apply verification (ожидается false, false, true):
--   select has_function_privilege('anon', 'public.medbiohim_cases_for_questions(uuid[])', 'EXECUTE'),
--          has_function_privilege('authenticated', 'public.medbiohim_cases_for_questions(uuid[])', 'EXECUTE'),
--          has_function_privilege('service_role', 'public.medbiohim_cases_for_questions(uuid[])', 'EXECUTE');
--   select has_function_privilege('anon', 'public.questions_topic_closed_counts(uuid)', 'EXECUTE'),
--          has_function_privilege('authenticated', 'public.questions_topic_closed_counts(uuid)', 'EXECUTE'),
--          has_function_privilege('service_role', 'public.questions_topic_closed_counts(uuid)', 'EXECUTE');
--
-- Откат (как в прод-БД до миграции — после части A):
--   grant execute on function public.medbiohim_cases_for_questions(uuid[]) to authenticated;
--   grant execute on function public.questions_topic_closed_counts(uuid) to authenticated;
