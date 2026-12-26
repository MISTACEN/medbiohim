-- =============================================================================
-- SEC-004A / pack-368 (волна 52, 26.12.2026): ЧЕРНОВИК
--   Часть A: снять EXECUTE у anon (и PUBLIC) с 20 функций из §3.1 инвентаря
--            docs/SEC-GRANTS-INVENTORY-2026-12-26.md (ни одна не вызывается от anon).
--   Часть B: снять EXECUTE у authenticated с 4 «лишних» функций (2 trigger-only +
--            2 без вызовов) — ТОЛЬКО ПОСЛЕ РЕШЕНИЯ ВЛАДЕЛЬЦА.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Обёрнут в begin … rollback; (при применении заменить
-- последний rollback на commit). Прод-БД в рамках pack-368 не менялась (только
-- read-only pg_proc.proacl, 26.12).
--
-- Замер прод-БД 26.12 (pg_proc.proacl):
--   * у 19 из 20 функций §3.1 есть грант PUBLIC (`=X/postgres`): anon получает
--     EXECUTE и через него. Поэтому часть A снимает execute с public, anon
--     (у authenticated и service_role — свои прямые гранты X/postgres, они остаются;
--      у medbiohim_cases_for_questions PUBLIC-гранта нет — revoke from public no-op).
--   * medbiohim_question_provenance_counts: PUBLIC и anon уже сняты
--     (20261207_question_provenance.sql:116), есть только authenticated и service_role.
--   * у 4 функций части B (кроме provenance_counts) PUBLIC-грант тоже есть — снимаем
--     и его, иначе authenticated продолжил бы получать EXECUTE через PUBLIC.
--
-- Что НЕ включено (нужно решение владельца, §5(б)(3) инвентаря):
--   * 11 RLS-хелперов — authenticated нужен: их зовут RLS-политики от имени
--     authenticated (medbiohim_group_library_can_manage/_can_manage_access/_can_upload/
--     _can_view, medbiohim_is_active_group_member, medbiohim_is_group_starosta,
--     medbiohim_is_staff, medbiohim_workspace_can_edit, medbiohim_workspace_can_view,
--     medbiohim_workspace_is_group_member, medbiohim_workspace_is_staff).
--   * 4 user-param без сверки auth.uid(): me_streak, me_today, medbiohim_subject_outline,
--     questions_topic_progress — service-only ломает fallback `createServiceClient ?? supabase`
--     (me-next-step.ts:48, subjects.ts:115, questions.ts:129); нужна сверка auth.uid() либо
--     перевод вызовов на service-клиент.
--   * 2 data-RPC: medbiohim_cases_for_questions, questions_topic_closed_counts — после revoke
--     anon остаются доступны authenticated/service (как и задумано фильтрами is_published).
--
-- Часть B — «решение владельца, применять только после да»:
--   * medbiohim_group_library_drop_blocked_manager(), medbiohim_group_library_guard_owner() —
--     trigger-only (20261217120000_group_library.sql:124,129,148); EXECUTE триггер-функции
--     проверяется при CREATE TRIGGER, а не при срабатывании.
--   * medbiohim_confidence_levels(uuid, uuid) — вызовов нет (только определение и гранты
--     20261214232000_confidence_levels.sql:9,49,50).
--   * medbiohim_question_provenance_counts(uuid) — вызовов нет (только
--     20261207_question_provenance.sql:94,116,117).
--   Проверено rg 26.12 по workers/api/src, src, integrations: вызовов этих 4 нет.
--   service_role и postgres сохраняют EXECUTE.
--
-- Откат (вернуть права, как в прод-БД на 26.12): см. раздел ROLLBACK в конце файла
--   (grant execute ... to public; to anon — для 20 функций части A,
--    grant execute ... to authenticated (+public, где был) — для 4 части B).
--
-- Источник: docs/SEC-GRANTS-INVENTORY-2026-12-26.md §1, §2, §3.1, §3.2, §5(б).
-- =============================================================================

begin;

-- guard 1: все 24 сигнатуры существуют (опечатка в имени — ошибка, а не тихий no-op)
do $$
declare
  v_missing text := '';
  v_sig text;
begin
  foreach v_sig in array array[
    ---- Часть A (20)
    'public.me_streak(uuid)',
    'public.me_today(uuid)',
    'public.medbiohim_cases_for_questions(uuid[])',
    'public.medbiohim_confidence_levels(uuid, uuid)',
    'public.medbiohim_group_library_can_manage(uuid, uuid)',
    'public.medbiohim_group_library_can_manage_access(uuid, uuid)',
    'public.medbiohim_group_library_can_upload(uuid, uuid)',
    'public.medbiohim_group_library_can_view(uuid, uuid)',
    'public.medbiohim_group_library_drop_blocked_manager()',
    'public.medbiohim_group_library_guard_owner()',
    'public.medbiohim_is_active_group_member(uuid, uuid)',
    'public.medbiohim_is_group_starosta(uuid, uuid)',
    'public.medbiohim_is_staff(uuid)',
    'public.medbiohim_subject_outline(uuid, uuid)',
    'public.medbiohim_workspace_can_edit(uuid, uuid)',
    'public.medbiohim_workspace_can_view(uuid, uuid)',
    'public.medbiohim_workspace_is_group_member(uuid, uuid)',
    'public.medbiohim_workspace_is_staff(uuid)',
    'public.questions_topic_closed_counts(uuid)',
    'public.questions_topic_progress(uuid, uuid)',
    ---- Часть B (4)
    'public.medbiohim_group_library_drop_blocked_manager()',
    'public.medbiohim_group_library_guard_owner()',
    'public.medbiohim_confidence_levels(uuid, uuid)',
    'public.medbiohim_question_provenance_counts(uuid)'
  ] loop
    if to_regprocedure(v_sig) is null then
      v_missing := v_missing || v_sig || '; ';
    end if;
  end loop;
  if v_missing <> '' then
    raise exception 'SEC-004A: не найдены функции: %', v_missing;
  end if;
end $$;

-- =============================================================================
-- ЧАСТЬ A (безопасно): revoke execute у public, anon — 20 функций §3.1
-- =============================================================================
revoke execute on function public.me_streak(uuid) from public, anon;
revoke execute on function public.me_today(uuid) from public, anon;
revoke execute on function public.medbiohim_cases_for_questions(uuid[]) from public, anon;
revoke execute on function public.medbiohim_confidence_levels(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_group_library_can_manage(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_group_library_can_manage_access(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_group_library_can_upload(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_group_library_can_view(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_group_library_drop_blocked_manager() from public, anon;
revoke execute on function public.medbiohim_group_library_guard_owner() from public, anon;
revoke execute on function public.medbiohim_is_active_group_member(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_is_group_starosta(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_is_staff(uuid) from public, anon;
revoke execute on function public.medbiohim_subject_outline(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_workspace_can_edit(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_workspace_can_view(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_workspace_is_group_member(uuid, uuid) from public, anon;
revoke execute on function public.medbiohim_workspace_is_staff(uuid) from public, anon;
revoke execute on function public.questions_topic_closed_counts(uuid) from public, anon;
revoke execute on function public.questions_topic_progress(uuid, uuid) from public, anon;

-- =============================================================================
-- ЧАСТЬ B — РЕШЕНИЕ ВЛАДЕЛЬЦА, применять только после «да»
-- (2 trigger-only + 2 без вызовов; authenticated больше не сможет звать эти 4)
-- =============================================================================
revoke execute on function public.medbiohim_group_library_drop_blocked_manager() from public, authenticated;
revoke execute on function public.medbiohim_group_library_guard_owner() from public, authenticated;
revoke execute on function public.medbiohim_confidence_levels(uuid, uuid) from public, authenticated;
revoke execute on function public.medbiohim_question_provenance_counts(uuid) from authenticated;

-- guard 2: у anon не осталось EXECUTE ни на одной из 20 функций части A
do $$
declare
  v_left int := 0;
  v_sig text;
begin
  foreach v_sig in array array[
    'public.me_streak(uuid)',
    'public.me_today(uuid)',
    'public.medbiohim_cases_for_questions(uuid[])',
    'public.medbiohim_confidence_levels(uuid, uuid)',
    'public.medbiohim_group_library_can_manage(uuid, uuid)',
    'public.medbiohim_group_library_can_manage_access(uuid, uuid)',
    'public.medbiohim_group_library_can_upload(uuid, uuid)',
    'public.medbiohim_group_library_can_view(uuid, uuid)',
    'public.medbiohim_group_library_drop_blocked_manager()',
    'public.medbiohim_group_library_guard_owner()',
    'public.medbiohim_is_active_group_member(uuid, uuid)',
    'public.medbiohim_is_group_starosta(uuid, uuid)',
    'public.medbiohim_is_staff(uuid)',
    'public.medbiohim_subject_outline(uuid, uuid)',
    'public.medbiohim_workspace_can_edit(uuid, uuid)',
    'public.medbiohim_workspace_can_view(uuid, uuid)',
    'public.medbiohim_workspace_is_group_member(uuid, uuid)',
    'public.medbiohim_workspace_is_staff(uuid)',
    'public.questions_topic_closed_counts(uuid)',
    'public.questions_topic_progress(uuid, uuid)'
  ] loop
    if has_function_privilege('anon', v_sig::regprocedure, 'EXECUTE') then
      v_left := v_left + 1;
    end if;
  end loop;
  if v_left <> 0 then
    raise exception 'SEC-004A: у anon осталось EXECUTE у % функций', v_left;
  end if;
end $$;

-- guard 3: authenticated сохранил EXECUTE на 17 функциях части A (11 RLS-хелперов +
-- 4 user-param + 2 data-RPC) — RLS-политики и user-клиент не сломаны
do $$
declare
  v_broken int := 0;
  v_sig text;
begin
  foreach v_sig in array array[
    'public.me_streak(uuid)',
    'public.me_today(uuid)',
    'public.medbiohim_cases_for_questions(uuid[])',
    'public.medbiohim_group_library_can_manage(uuid, uuid)',
    'public.medbiohim_group_library_can_manage_access(uuid, uuid)',
    'public.medbiohim_group_library_can_upload(uuid, uuid)',
    'public.medbiohim_group_library_can_view(uuid, uuid)',
    'public.medbiohim_is_active_group_member(uuid, uuid)',
    'public.medbiohim_is_group_starosta(uuid, uuid)',
    'public.medbiohim_is_staff(uuid)',
    'public.medbiohim_subject_outline(uuid, uuid)',
    'public.medbiohim_workspace_can_edit(uuid, uuid)',
    'public.medbiohim_workspace_can_view(uuid, uuid)',
    'public.medbiohim_workspace_is_group_member(uuid, uuid)',
    'public.medbiohim_workspace_is_staff(uuid)',
    'public.questions_topic_closed_counts(uuid)',
    'public.questions_topic_progress(uuid, uuid)'
  ] loop
    if not has_function_privilege('authenticated', v_sig::regprocedure, 'EXECUTE') then
      v_broken := v_broken + 1;
    end if;
  end loop;
  if v_broken <> 0 then
    raise exception 'SEC-004A: authenticated потерял EXECUTE у % функций — не применять!', v_broken;
  end if;
end $$;

rollback;

-- =============================================================================
-- ROLLBACK (после commit — вернуть права как в прод-БД 26.12):
--   Часть A (20): grant execute on function public.<sig> to public; to anon;
--     (для public.medbiohim_cases_for_questions PUBLIC-гранта не было — только to anon)
--   Часть B (4):  grant execute on function public.<sig> to authenticated;
--     (для drop_blocked_manager(), guard_owner(), confidence_levels — ещё и to public)
--
--   Готовые операторы:
--     grant execute on function public.me_streak(uuid) to public, anon;
--     grant execute on function public.me_today(uuid) to public, anon;
--     grant execute on function public.medbiohim_cases_for_questions(uuid[]) to anon;
--     grant execute on function public.medbiohim_confidence_levels(uuid, uuid) to public, anon, authenticated;
--     grant execute on function public.medbiohim_group_library_can_manage(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_group_library_can_manage_access(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_group_library_can_upload(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_group_library_can_view(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_group_library_drop_blocked_manager() to public, anon, authenticated;
--     grant execute on function public.medbiohim_group_library_guard_owner() to public, anon, authenticated;
--     grant execute on function public.medbiohim_is_active_group_member(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_is_group_starosta(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_is_staff(uuid) to public, anon;
--     grant execute on function public.medbiohim_subject_outline(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_workspace_can_edit(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_workspace_can_view(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_workspace_is_group_member(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_workspace_is_staff(uuid) to public, anon;
--     grant execute on function public.questions_topic_closed_counts(uuid) to public, anon;
--     grant execute on function public.questions_topic_progress(uuid, uuid) to public, anon;
--     grant execute on function public.medbiohim_question_provenance_counts(uuid) to authenticated;
--
-- Проверка после commit (ожидается 0):
--   select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--   where n.nspname='public' and p.proname in (<20 имён §3.1>)
--     and has_function_privilege('anon', p.oid, 'EXECUTE');
-- =============================================================================
