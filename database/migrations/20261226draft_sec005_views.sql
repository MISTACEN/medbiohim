-- =============================================================================
-- SEC-005 (волна 63, 26.12.2026): ЧЕРНОВИК — SECURITY DEFINER views public
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Файл обёрнут в begin … rollback; (при применении
-- заменить последний rollback на commit). Прод-БД в рамках wave63-B не
-- менялась: только read-only SELECT-пробы в transaction rollback (26.12).
--
-- Замер прод-БД 26.12 (pg_class/pg_policies/probes под set local role):
--   * test_curriculum_map: owner postgres (rolsuper=f, rolbypassrls=t),
--     reloptions=null → де-факто SECURITY DEFINER; ACL
--     {postgres=arwdDxtm, anon=arwdDxtm, authenticated=arwdDxtm, service_role=arwdDxtm}
--     — у anon/authenticated ВСЕ права (arwdDxtm), а не только SELECT.
--     Под anon: 18 строк (18 active subjects), под authenticated: 18 строк.
--     Базовые таблицы: subjects/modules/topics/questions/tests — RLS вкл.;
--     authenticated имеет SELECT и RLS-политики, покрывающие тело view
--     (subjects/modules/topics — USING true; questions/tests — is_published=true,
--     тело view само фильтрует is_published и archived_at is null).
--     Прогон тела view под authenticated поверх RLS: 18 строк,
--     EXCEPT view↔тело в обе стороны = 0/0 → security_invoker=true поведение
--     для authenticated НЕ меняет.
--     Под anon: subjects без anon-гранта/политики → invoker-режим даёт 42501
--     (что и нужно: anon не вызывает — роут /tests/curriculum-map под requireAuth).
--     Колонки: subject_id, subject_name, unclassified_questions, modules(jsonb) —
--     PII/ответов/непубличных строк нет (только active subjects, published
--     modules/topics и счётчики published-вопросов/тестов).
--
--   * trainer_feed_cards_public: owner postgres (rolbypassrls=t),
--     reloptions={security_barrier=true} → де-факто SECURITY DEFINER;
--     ACL {postgres=arwdDxtm, service_role=arwdDxtm, anon=r, authenticated=r}.
--     Под anon: 0 строк; authenticated без JWT-claim: 0 строк; участник mbh-группы
--     (request.jwt.claim.sub): 241 строка. Строк с ключами ответов
--     (explanation/answer/correct/...) в выводе — 0 (под anon/auth/member).
--     Все 241 published неархивной карточки — histology/mbh (public_scope=0),
--     поэтому anon видит 0.
--
--   РЕШЕНИЕ (разное для двух view):
--   1) test_curriculum_map → security_invoker=true + least-privilege grants.
--      Причина: определителю здесь нечего скрывать; тело читает только
--      опубликованный каталог, а authenticated уже имеет нужные SELECT/RLS.
--      Гранты сужаем до SELECT authenticated/service_role; anon снимаем
--      (он не вызывается кодом и упирается в отсутствие anon-гранта на subjects).
--   2) trainer_feed_cards_public → оставляем SECURITY DEFINER как
--      ЗАДОКУМЕНТИРОВАННОЕ ИСКЛЮЧЕНИЕ (allowlist SEC-005), security_invoker
--      НЕ выставляем. Причина: базовые trainer_feed_cards закрыты
--      (REVOKE ALL у anon/authenticated; authenticated имеет лишь колоночные
--      гранты на id,is_published,mode_set,preparation,subject_slug,tags — без
--      question/specialty_slug/hotspots/plan_*), а фильтр области видимости
--      (EXISTS по group_memberships/groups) под invoker не прошёл бы RLS
--      group_memberships. security_invoker=true сломал бы и anon, и
--      authenticated (проверено: 42501 под invoker-режимом).
--      Ограничения исключения: фиксированный список колонок (20, ответы
--      вырезаны из question/options), WHERE is_published=true AND
--      is_archived=false AND (не histology/mbh OR service_role OR mbh-member),
--      security_barrier=true, гранты только SELECT для anon/authenticated/
--      service_role.
--
-- Callers (rg 26.12):
--   * test_curriculum_map: workers/api/src/routes/tests/01-catalog.ts:137
--     (GET /tests/curriculum-map, requireAuth, user-клиент c.get("supabase")).
--     integrations/, tools/, scripts/, src/ — вызовов нет.
--   * trainer_feed_cards_public: legacy integrations/cloudflare-api/src/
--     {trainer-feed.js:191,221, supabase-auth.js:809, trainer-file.js:58}
--     (+ его тесты integrations/cloudflare-api/test/*). В workers/api/src и src
--     вызовов нет (там trainer_feed_cards читается через service/table-путь).
--
-- Проверка после применения (commit):
--   select relname, reloptions from pg_class
--    where oid in ('public.test_curriculum_map'::regclass,
--                  'public.trainer_feed_cards_public'::regclass);
--   -- ожидается: test_curriculum_map → {security_invoker=true};
--   --            trainer_feed_cards_public → {security_barrier=true}
--   select relname, relacl::text from pg_class
--    where oid in ('public.test_curriculum_map'::regclass,
--                  'public.trainer_feed_cards_public'::regclass);
--   -- ожидается: у test_curriculum_map anon отсутствует, authenticated=r;
--   --            у trainer_feed_cards_public anon=r, authenticated=r
--   -- прогон: GET /tests/curriculum-map под студентом → 18 предметов, как до;
--   -- trainer-карточки под mbh-студентом → 241, под anon → 0,
--   -- вопрос без ключей ответа.
-- =============================================================================

begin;

-- preflight 1: оба объекта существуют и являются view
do $$
declare
  r record;
begin
  for r in
    select v.relname, c.relkind
    from (values ('test_curriculum_map'), ('trainer_feed_cards_public')) v(relname)
    left join pg_class c on c.oid = to_regclass('public.' || v.relname)
  loop
    if r.relkind is null then
      raise exception 'SEC-005 preflight: public.% не найден', r.relname;
    end if;
    if r.relkind <> 'v' then
      raise exception 'SEC-005 preflight: public.% не является view (relkind=%)', r.relname, r.relkind;
    end if;
  end loop;
end $$;

-- preflight 2: для test_curriculum_map под invoker у authenticated должен быть
-- SELECT на все базовые таблицы (иначе view начнёт отдавать ошибку прав)
do $$
begin
  if not (
    has_table_privilege('authenticated', 'public.subjects',  'SELECT') and
    has_table_privilege('authenticated', 'public.modules',   'SELECT') and
    has_table_privilege('authenticated', 'public.topics',    'SELECT') and
    has_table_privilege('authenticated', 'public.questions', 'SELECT') and
    has_table_privilege('authenticated', 'public.tests',     'SELECT')
  ) then
    raise exception 'SEC-005 preflight: authenticated не имеет SELECT на базовые таблицы test_curriculum_map';
  end if;
end $$;

-- 1. test_curriculum_map: invoker-режим + минимальные гранты ----------------
alter view public.test_curriculum_map set (security_invoker = true);

revoke all on table public.test_curriculum_map from public, anon, authenticated, service_role;
grant select on table public.test_curriculum_map to authenticated, service_role;

comment on view public.test_curriculum_map is
  'Меню тестов: предмет → раздел → тема занятия со счётчиками вопросов и тестов. '
  'SEC-005 (26.12.2026): security_invoker=true; SELECT только authenticated/service_role '
  '(anon не вызывается; базовые таблицы subjects/modules/topics/questions/tests читаются с RLS вызывающего).';

-- 2. trainer_feed_cards_public: allowlist SECURITY DEFINER (без invoker) -----
-- security_barrier сохраняем; security_invoker принудительно сбрасываем,
-- чтобы исключение было явным и не «утекло» в invoker-режим правкой опций.
alter view public.trainer_feed_cards_public set (security_barrier = true);
alter view public.trainer_feed_cards_public reset (security_invoker);

revoke all on table public.trainer_feed_cards_public from public, anon, authenticated, service_role;
grant select on table public.trainer_feed_cards_public to anon, authenticated, service_role;

comment on view public.trainer_feed_cards_public is
  'ALLOWLIST SEC-005 (26.12.2026): контролируемая публичная проекция карточек '
  '(owner postgres, намеренно SECURITY DEFINER + security_barrier=true). '
  'Ключи ответов вырезаны из question/options; WHERE is_published=true AND is_archived=false '
  'AND (не histology/mbh OR service_role OR участник mbh-группы). Колонки ограничены 20 полями. '
  'security_invoker=true применять нельзя: trainer_feed_cards закрыт REVOKE ALL для anon/authenticated '
  '(у authenticated только колоночные гранты на 6 колонок), EXISTS по group_memberships/groups '
  'под invoker не проходит RLS. Гранты: SELECT anon/authenticated/service_role.';

-- postflight (внутри транзакции; при применении commit — проверки пройдут до коммита)
do $$
declare
  v_opts text[];
begin
  select reloptions into v_opts from pg_class where oid = 'public.test_curriculum_map'::regclass;
  if not coalesce(v_opts @> array['security_invoker=true'], false) then
    raise exception 'SEC-005 postflight: test_curriculum_map без security_invoker=true (reloptions=%)', v_opts;
  end if;
  if has_table_privilege('anon', 'public.test_curriculum_map', 'SELECT') then
    raise exception 'SEC-005 postflight: anon всё ещё имеет SELECT на test_curriculum_map';
  end if;
  if not has_table_privilege('authenticated', 'public.test_curriculum_map', 'SELECT') then
    raise exception 'SEC-005 postflight: authenticated потерял SELECT на test_curriculum_map';
  end if;
  if has_table_privilege('authenticated', 'public.test_curriculum_map', 'DELETE')
     or has_table_privilege('authenticated', 'public.test_curriculum_map', 'INSERT')
     or has_table_privilege('authenticated', 'public.test_curriculum_map', 'UPDATE') then
    raise exception 'SEC-005 postflight: у authenticated лишние DML-права на test_curriculum_map';
  end if;

  select reloptions into v_opts from pg_class where oid = 'public.trainer_feed_cards_public'::regclass;
  if not coalesce(v_opts @> array['security_barrier=true'], false) then
    raise exception 'SEC-005 postflight: trainer_feed_cards_public без security_barrier=true (reloptions=%)', v_opts;
  end if;
  if coalesce('security_invoker=true' = any(v_opts), false) then
    raise exception 'SEC-005 postflight: trainer_feed_cards_public неожиданно с security_invoker=true';
  end if;
  if has_table_privilege('anon', 'public.trainer_feed_cards_public', 'INSERT')
     or has_table_privilege('anon', 'public.trainer_feed_cards_public', 'UPDATE')
     or has_table_privilege('anon', 'public.trainer_feed_cards_public', 'DELETE')
     or has_table_privilege('authenticated', 'public.trainer_feed_cards_public', 'INSERT')
     or has_table_privilege('authenticated', 'public.trainer_feed_cards_public', 'UPDATE')
     or has_table_privilege('authenticated', 'public.trainer_feed_cards_public', 'DELETE') then
    raise exception 'SEC-005 postflight: у anon/authenticated лишние DML-права на trainer_feed_cards_public';
  end if;
  if not has_table_privilege('anon', 'public.trainer_feed_cards_public', 'SELECT')
     or not has_table_privilege('authenticated', 'public.trainer_feed_cards_public', 'SELECT') then
    raise exception 'SEC-005 postflight: anon/authenticated потеряли SELECT на trainer_feed_cards_public';
  end if;
end $$;

notify pgrst, 'reload schema';

-- ЧЕРНОВИК: при применении заменить строку ниже на commit;
rollback;
