-- =============================================================================
-- SEC-007 / wave63 (26.12.2026): лишние permissive RLS-политики и InitPlan
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Файл выполнен begin … rollback; (при применении заменить
-- последнюю строку rollback; на commit;).
--
-- Замер (прод-БД, read-only, pg_policies, schemaname='public', 26.12.2026):
--   * 346 PERMISSIVE-политик на 159 таблицах; RLS включён у всех 174 таблиц public,
--     relforcerowsecurity=false; роли: authenticated 325, {anon,authenticated} 16,
--     {public} 4, {anon} 1;
--   * полностью идентичных по тексту qual/with_check пар нет (0);
--   * политик с «сырым» auth.uid() (InitPlan advisory): 40 на 23 таблицах
--     (33 поля qual, 22 поля with_check);
--   * «4–5 политик на таблицу» у study_plans/homeworks/tests/automation_rules/ai_* —
--     это, как правило, по одной политике на команду (SELECT/INSERT/UPDATE/DELETE),
--     а не дубли; проверены все 25 таблиц с >1 политикой на один cmd/ALL.
--
-- Что делает миграция (эффективные права не меняются):
--   1. Удаляет 11 политик, чей предикат целиком поглощается другой PERMISSIVE-политикой
--      той же таблицы, той же роли {authenticated} и того же/более широкого cmd:
--        study_plans: owner_delete/insert/select/update ⊂ study_plans_owner_all
--          (у всех пяти один предикат user_id = auth.uid(); OR из пяти одинаковых
--          предикатов = один предикат) — 20261114_study_plans.sql + 20261115_study_plans.sql;
--        test_attempts: insert_own, update_own ⊂ attempts_owner (ALL, user_id = auth.uid())
--          — 20261207140000_rls_holder_tables.sql (attempts_owner уже с (select auth.uid())
--          с 20260918_rls_initplan_hardening.sql);
--        group_library_blocks: select ⊂ write (ALL), предикат совпадает буквально —
--          20261217120000_group_library.sql;
--        group_join_requests: own (user_id = auth.uid()) ⊂ read_own
--          (user_id = auth.uid() OR is_starosta_of_group(group_id) OR admin) —
--          20261031_workshop_and_governance.sql + 20261108120000_block8_invites_sos.sql;
--        test_answers: owner_after_submit (EXISTS attempt user_id=uid AND status='submitted')
--          ⊂ select_own_or_teacher (тот же EXISTS без фильтра статуса) —
--          20261207_question_match_grading.sql + 20261207140000_rls_holder_tables.sql;
--        tests: tests_read (is_published = true) ⊂ tests_select_catalog_or_author
--          (is_published IS TRUE OR created_by = uid OR admin);
--        test_questions: test_questions_read (EXISTS tests t ... t.is_published = true)
--          ⊂ test_questions_select_published_or_author (тот же EXISTS с is_published IS TRUE
--          OR created_by = uid) OR admin.
--      «is_published = true» и «is_published IS TRUE» отбирают одни и те же строки (NULL не
--      проходит в обоих случаях), EXISTS монотонен по предикату ⇒ OR-объединение не меняется.
--   2. Заменяет «сырой» auth.uid() на (select auth.uid()) в тексте политик public, где вызов
--      не обёрнут в подзапрос: после шага 1 таких политик 36 (было 40; 4 удалены шагом 1 —
--      study_plans_owner_delete/insert/select/update). auth.uid() — STABLE, читает
--      request.jwt.claim(s); (select ...) — scalar sublink, вычисляется один раз (InitPlan),
--      результат выражения тот же. Динамический ALTER POLICY берёт ЖИВОЙ текст текущей
--      политики и меняет только обёртку вызова — определения не переписываются с нуля.
--      Уже обёрнутые «( SELECT auth.uid() AS uid)» не трогаются (регексп с lookahead
--      «(?! AS uid)»).
--
-- Гварды:
--   * шаг 1 идёт только если 11 удаляемых и 7 поглощающих политик совпадают с эталоном
--     замера (нормализованный текст qual/with_check, cmd, roles); иначе — exception;
--   * повторный запуск безопасен: удалённых политик нет → пропуск; обёрнутый auth.uid()
--     под регексп не попадает → шаг 2 ничего не меняет;
--   * финальный гвард: в public не осталось ни одного «сырого» auth.uid(), 11 политик удалены.
--
-- Что НЕ включено (только предложения — см. sec007-report.md):
--   * USING (true) у caption_points_read, reference_entries_read, workshop_settings_read,
--     content_links_select и xp_events_own (SELECT для {public} с auth.uid() = user_id) —
--     это осознанные публичные проекции / смена roles, без решения владельца не трогаем;
--   * перекрытие ALL-политики с более широкой SELECT-политикой (card_pack_items, test_answers,
--     test_assignments, test_assignment_students, workshop_items, questions, caption_points,
--     lab_templates, reference_entries, workshop_reports, group_library_managers,
--     group_join_requests_starosta vs read_own): удалять нечего, пока ALL-политика нужна;
--   * таблицы с 4–5 политиками по одной на команду (homeworks, tests, automation_rules,
--     ai_*, attendance_records…): OR законно расширяет доступ, это не дубли;
--   * схема pdfmentor (68 политик, 34 с ролью public, auth.uid() не используется) — вне SEC-007.
--
-- Откат: см. блок «ОТКАТ» в конце файла (create policy для 11 удалённых + обратная замена
-- обёртки, если нужно вернуть «сырой» auth.uid()).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Гвард: эталонные определения 11 удаляемых и 7 поглощающих политик
--    (нормализация: пробелы сжаты; ( SELECT auth.uid() AS uid) → auth.uid())
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  v_q text;
  v_w text;
  v_bad text := '';
  v_n int := 0;
begin
  for r in select * from (values
    ('absorbed', 'study_plans', 'study_plans_owner_delete', 'DELETE', '(user_id = auth.uid())', '', '{authenticated}'),
    ('absorbed', 'study_plans', 'study_plans_owner_insert', 'INSERT', '', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbed', 'study_plans', 'study_plans_owner_select', 'SELECT', '(user_id = auth.uid())', '', '{authenticated}'),
    ('absorbed', 'study_plans', 'study_plans_owner_update', 'UPDATE', '(user_id = auth.uid())', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbed', 'test_attempts', 'test_attempts_insert_own', 'INSERT', '', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbed', 'test_attempts', 'test_attempts_update_own', 'UPDATE', '(user_id = auth.uid())', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbed', 'group_library_blocks', 'group_library_blocks_select', 'SELECT', 'medbiohim_group_library_can_manage_access(material_id, auth.uid())', '', '{authenticated}'),
    ('absorbed', 'group_join_requests', 'group_join_requests_own', 'SELECT', '(user_id = auth.uid())', '', '{authenticated}'),
    ('absorbed', 'test_answers', 'test_answers_owner_after_submit', 'SELECT', '(EXISTS ( SELECT 1 FROM test_attempts a WHERE ((a.id = test_answers.attempt_id) AND (a.user_id = auth.uid()) AND (a.status = ''submitted''::attempt_status))))', '', '{authenticated}'),
    ('absorbed', 'tests', 'tests_read', 'SELECT', '(is_published = true)', '', '{authenticated}'),
    ('absorbed', 'test_questions', 'test_questions_read', 'SELECT', '(EXISTS ( SELECT 1 FROM tests t WHERE ((t.id = test_questions.test_id) AND (t.is_published = true))))', '', '{authenticated}'),
    ('absorbing', 'study_plans', 'study_plans_owner_all', 'ALL', '(user_id = auth.uid())', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbing', 'test_attempts', 'attempts_owner', 'ALL', '(user_id = auth.uid())', '(user_id = auth.uid())', '{authenticated}'),
    ('absorbing', 'group_library_blocks', 'group_library_blocks_write', 'ALL', 'medbiohim_group_library_can_manage_access(material_id, auth.uid())', 'medbiohim_group_library_can_manage_access(material_id, auth.uid())', '{authenticated}'),
    ('absorbing', 'group_join_requests', 'group_join_requests_read_own', 'SELECT', '((user_id = auth.uid()) OR is_starosta_of_group(group_id) OR (EXISTS ( SELECT 1 FROM (user_roles ur JOIN roles r ON ((r.id = ur.role_id))) WHERE ((ur.user_id = auth.uid()) AND (r.code = ''admin''::text)))))', '', '{authenticated}'),
    ('absorbing', 'test_answers', 'test_answers_select_own_or_teacher', 'SELECT', '((EXISTS ( SELECT 1 FROM test_attempts a WHERE ((a.id = test_answers.attempt_id) AND ((a.user_id = auth.uid()) OR (private.has_app_role(auth.uid(), ''teacher''::text) AND ((EXISTS ( SELECT 1 FROM tests t WHERE ((t.id = a.test_id) AND (t.created_by = auth.uid())))) OR (EXISTS ( SELECT 1 FROM test_assignments ta WHERE ((ta.test_id = a.test_id) AND (ta.teacher_id = auth.uid())))))))))) OR private.has_app_role(auth.uid(), ''admin''::text))', '', '{authenticated}'),
    ('absorbing', 'tests', 'tests_select_catalog_or_author', 'SELECT', '((is_published IS TRUE) OR (created_by = auth.uid()) OR private.has_app_role(auth.uid(), ''admin''::text))', '', '{authenticated}'),
    ('absorbing', 'test_questions', 'test_questions_select_published_or_author', 'SELECT', '((EXISTS ( SELECT 1 FROM tests t WHERE ((t.id = test_questions.test_id) AND ((t.is_published IS TRUE) OR (t.created_by = auth.uid()))))) OR private.has_app_role(auth.uid(), ''admin''::text))', '', '{authenticated}')
  ) as v(kind, tbl, pol, cmd, exp_q, exp_w, roles)
  loop
    select regexp_replace(regexp_replace(coalesce(pp.qual, ''), '\s+', ' ', 'g'), '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)', 'auth.uid()', 'gi'),
           regexp_replace(regexp_replace(coalesce(pp.with_check, ''), '\s+', ' ', 'g'), '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)', 'auth.uid()', 'gi')
      into v_q, v_w
      from pg_policies pp
     where pp.schemaname = 'public' and pp.tablename = r.tbl and pp.policyname = r.pol;
    if not found then
      if r.kind = 'absorbing' then
        v_bad := v_bad || format('%s.%s (поглощающая) отсутствует; ', r.tbl, r.pol);
      end if;
      continue; -- удалённая политика на повторном запуске — норма
    end if;
    v_n := v_n + 1;
    if v_q is distinct from r.exp_q or v_w is distinct from r.exp_w
       or not exists (select 1 from pg_policies pp
                       where pp.schemaname = 'public' and pp.tablename = r.tbl and pp.policyname = r.pol
                         and pp.cmd = r.cmd and pp.roles::text = r.roles) then
      v_bad := v_bad || format('%s.%s изменилась (q=%.80s w=%.80s); ', r.tbl, r.pol, v_q, v_w);
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'SEC-007 guard (эталон): %', v_bad;
  end if;
  raise notice 'SEC-007 pre-guard ok: % эталонных политик совпали со снимком', v_n;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Удаление поглощённых политик (эффективное OR-объединение не меняется)
-- -----------------------------------------------------------------------------
drop policy if exists study_plans_owner_delete on public.study_plans;
drop policy if exists study_plans_owner_insert on public.study_plans;
drop policy if exists study_plans_owner_select on public.study_plans;
drop policy if exists study_plans_owner_update on public.study_plans;
drop policy if exists test_attempts_insert_own on public.test_attempts;
drop policy if exists test_attempts_update_own on public.test_attempts;
drop policy if exists group_library_blocks_select on public.group_library_blocks;
drop policy if exists group_join_requests_own on public.group_join_requests;
drop policy if exists test_answers_owner_after_submit on public.test_answers;
drop policy if exists tests_read on public.tests;
drop policy if exists test_questions_read on public.test_questions;

-- -----------------------------------------------------------------------------
-- 3. InitPlan: «сырой» auth.uid() → (select auth.uid()) в живом тексте политик public
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  v_q text;
  v_w text;
  v_sql text;
  v_n int := 0;
begin
  for r in
    select tablename, policyname, qual, with_check
      from pg_policies
     where schemaname = 'public'
     order by tablename, policyname
  loop
    v_q := regexp_replace(r.qual, 'auth\.uid\(\)(?! AS uid\))', '(select auth.uid())', 'gi');
    v_w := regexp_replace(r.with_check, 'auth\.uid\(\)(?! AS uid\))', '(select auth.uid())', 'gi');
    if coalesce(v_q, '') <> coalesce(r.qual, '') or coalesce(v_w, '') <> coalesce(r.with_check, '') then
      v_sql := format('alter policy %I on public.%I', r.policyname, r.tablename);
      if coalesce(v_q, '') <> coalesce(r.qual, '') then
        v_sql := v_sql || format(' using (%s)', v_q);
      end if;
      if coalesce(v_w, '') <> coalesce(r.with_check, '') then
        v_sql := v_sql || format(' with check (%s)', v_w);
      end if;
      execute v_sql;
      v_n := v_n + 1;
    end if;
  end loop;
  if v_n not in (0, 36) then
    raise exception 'SEC-007 guard (initplan): обёрнуто % политик, ожидалось 36 (или 0 при повторе)', v_n;
  end if;
  raise notice 'SEC-007 initplan: auth.uid() обёрнут в % политиках', v_n;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Финальный гвард
-- -----------------------------------------------------------------------------
do $$
declare
  v_raw int;
  v_left text;
begin
  select count(*) into v_raw
    from pg_policies
   where schemaname = 'public'
     and ( coalesce(qual, '') <> regexp_replace(coalesce(qual, ''), 'auth\.uid\(\)(?! AS uid\))', '(select auth.uid())', 'gi')
        or coalesce(with_check, '') <> regexp_replace(coalesce(with_check, ''), 'auth\.uid\(\)(?! AS uid\))', '(select auth.uid())', 'gi') );
  if v_raw <> 0 then
    raise exception 'SEC-007 guard: осталось % политик(и) с сырым auth.uid()', v_raw;
  end if;

  select string_agg(v.t || '.' || v.p, ', ') into v_left
    from (values
      ('study_plans', 'study_plans_owner_delete'),
      ('study_plans', 'study_plans_owner_insert'),
      ('study_plans', 'study_plans_owner_select'),
      ('study_plans', 'study_plans_owner_update'),
      ('test_attempts', 'test_attempts_insert_own'),
      ('test_attempts', 'test_attempts_update_own'),
      ('group_library_blocks', 'group_library_blocks_select'),
      ('group_join_requests', 'group_join_requests_own'),
      ('test_answers', 'test_answers_owner_after_submit'),
      ('tests', 'tests_read'),
      ('test_questions', 'test_questions_read')
    ) as v(t, p)
   where exists (select 1 from pg_policies pp
                  where pp.schemaname = 'public' and pp.tablename = v.t and pp.policyname = v.p);
  if v_left is not null then
    raise exception 'SEC-007 guard: удаляемые политики на месте: %', v_left;
  end if;
  raise notice 'SEC-007 post-guard ok: в public 0 «сырых» auth.uid(), 11 поглощённых политик удалены';
end $$;

-- ЧЕРНОВИК: при применении заменить строку ниже на commit;
rollback;

-- =============================================================================
-- ОТКАТ (выполнить вручную, если после применения что-то пошло не так)
-- =============================================================================
-- 1) Вернуть 11 удалённых политик (текст 1:1 из pg_policies на 26.12.2026):
--   create policy study_plans_owner_delete on public.study_plans for delete to authenticated using ((user_id = auth.uid()));
--   create policy study_plans_owner_insert on public.study_plans for insert to authenticated with check ((user_id = auth.uid()));
--   create policy study_plans_owner_select on public.study_plans for select to authenticated using ((user_id = auth.uid()));
--   create policy study_plans_owner_update on public.study_plans for update to authenticated using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
--   create policy test_attempts_insert_own on public.test_attempts for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));
--   create policy test_attempts_update_own on public.test_attempts for update to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));
--   create policy group_library_blocks_select on public.group_library_blocks for select to authenticated using (medbiohim_group_library_can_manage_access(material_id, ( SELECT auth.uid() AS uid)));
--   create policy group_join_requests_own on public.group_join_requests for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
--   create policy test_answers_owner_after_submit on public.test_answers for select to authenticated using ((EXISTS ( SELECT 1 FROM test_attempts a WHERE ((a.id = test_answers.attempt_id) AND (a.user_id = ( SELECT auth.uid() AS uid)) AND (a.status = 'submitted'::attempt_status)))));
--   create policy tests_read on public.tests for select to authenticated using ((is_published = true));
--   create policy test_questions_read on public.test_questions for select to authenticated using ((EXISTS ( SELECT 1 FROM tests t WHERE ((t.id = test_questions.test_id) AND (t.is_published = true)))));
--
-- 2) Вернуть «сырой» auth.uid() в 36 политиках (необязательно — обёртка эквивалентна).
--    Выполнить под begin; … commit; осознанно; до применения этот блок не запускать:
--     do $$
--     declare r record; v_q text; v_w text; v_sql text;
--     begin
--       for r in select tablename, policyname, qual, with_check from pg_policies
--                 where schemaname = 'public'
--                   and (coalesce(qual,'') ~* '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)'
--                     or coalesce(with_check,'') ~* '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)') loop
--         v_q := regexp_replace(r.qual, '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)', 'auth.uid()', 'gi');
--         v_w := regexp_replace(r.with_check, '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\)', 'auth.uid()', 'gi');
--         v_sql := format('alter policy %I on public.%I', r.policyname, r.tablename);
--         if coalesce(v_q,'') <> coalesce(r.qual,'') then v_sql := v_sql || format(' using (%s)', v_q); end if;
--         if coalesce(v_w,'') <> coalesce(r.with_check,'') then v_sql := v_sql || format(' with check (%s)', v_w); end if;
--         execute v_sql;
--       end loop;
--     end $$;
-- =============================================================================
