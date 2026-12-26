-- =============================================================================
-- SEC-006 (волна 63, 26.12.2026): ЧЕРНОВИК — pin search_path у 5 функций
--   app.current_user_id(), app.is_service_user(),
--   public.caption_points_touch(), public.medbiohim_question_text_key(text),
--   public.tests_fill_variant_number()
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Файл обёрнут в begin … rollback; (при применении
-- заменить последний rollback на commit). Прод-БД в рамках wave63-B не
-- менялась: только read-only SELECT-пробы в transaction rollback (26.12).
--
-- Замер прод-БД 26.12 (pg_proc):
--   все 5: proconfig = null (search_path не закреплён), proisstrict=f,
--          prosrc без таблиц/схемных объектов; prosecdef=f (не SECURITY DEFINER).
--   * app.current_user_id()  — SQL STABLE, owner postgres, acl=null
--     (EXECUTE через PUBLIC); тело: nullif(current_setting('app.user_id',true),'')::uuid.
--     Вызывается ТОЛЬКО RLS-политиками схемы pdfmentor (68 политик:
--     pdfmentor.projects/ai_providers/blocks/... — owner_id = app.current_user_id()).
--     В public/коде (workers/api/src, src, tools, scripts) вызовов нет.
--   * app.is_service_user() — SQL STABLE, acl=null (PUBLIC); тело:
--     current_user in ('pdfmentor_svc','postgres'). Вызывается 34 RLS-политиками
--     pdfmentor (service_access). В public/коде вызовов нет.
--     ВАЖНО: гранты этим двум НЕ меняем — их зовут RLS-политики pdfmentor;
--     схема app и так без USAGE у anon/authenticated/service_role (проверено
--     has_schema_privilege=false; у pdfmentor_svc — тоже false, но так уже есть).
--   * public.caption_points_touch() — plpgsql trigger, acl:
--     PUBLIC+anon+authenticated+service_role EXECUTE. Trigger-only:
--     caption_points_set_updated_at BEFORE UPDATE ON public.caption_points
--     (20261207170000_diagnosticum_caption_points.sql:43,56). В RLS/коде не
--     вызывается. Тело: new.updated_at := now() — только pg_catalog.
--   * public.medbiohim_question_text_key(text) — SQL IMMUTABLE PARALLEL SAFE,
--     acl: PUBLIC+anon+authenticated+service_role EXECUTE. В RLS/политиках/
--     view/index/generated-колонках НЕ используется (pg_depend пуст; индекс
--     questions_subject_text_key_idx — по md5(text_key), не по функции).
--     Вызовы: tools/questions/backfill_text_key.mjs:187 (SQL-выражение, запуск
--     от postgres/service) и миграции 20261219230100:41, 20261225draft:113,270,292,
--     20261222draft_chem_b277b_add.sql:101. Клиентских RPC-вызовов нет.
--     Тело: regexp_replace/replace/translate/normalize/coalesce — только pg_catalog.
--   * public.tests_fill_variant_number() — plpgsql trigger, acl:
--     PUBLIC+anon+authenticated+service_role EXECUTE. Trigger-only:
--     tests_fill_variant_number BEFORE INSERT OR UPDATE OF description ON
--     public.tests (20261214020000_test_variant_numbers.sql:15,32-34).
--     В RLS/коде не вызывается. Тело: regexp_match/coalesce — только pg_catalog.
--
-- Решение:
--   1) pin `set search_path = ''` всем 5 (pg_catalog ищется неявно всегда;
--      тела ссылаются только на pg_catalog-функции, таблиц/схемных объектов
--      в телах нет). Проверено пробой под `set local search_path=''`:
--      app.current_user_id()/is_service_user(), text_key('…'),
--      regexp_match/now() — работают без изменений результатов.
--   2) trigger-only public.caption_points_touch(), public.tests_fill_variant_number():
--      снять EXECUTE у PUBLIC, anon, authenticated (триггеру EXECUTE не нужен
--      при срабатывании; service_role/postgres сохраняют).
--   3) public.medbiohim_question_text_key(text): клиентских вызовов нет
--      (ни RLS, ни view, ни кода) → снять EXECUTE у PUBLIC, anon, authenticated;
--      service_role/postgres сохраняют (backfill-скрипт/миграции работают).
--   4) app.current_user_id()/app.is_service_user(): гранты не трогаем (RLS pdfmentor).
--
-- Проверка после применения (commit):
--   select p.oid::regprocedure, p.proconfig, p.proacl
--     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--    where (n.nspname='app' and p.proname in ('current_user_id','is_service_user'))
--       or (n.nspname='public' and p.proname in ('caption_points_touch',
--           'medbiohim_question_text_key','tests_fill_variant_number'));
--   -- ожидается: proconfig = {search_path=} у всех 5;
--   --            у 3 функций acl без PUBLIC/anon/authenticated.
--   -- Прогнать: RLS-тесты pdfmentor-политик/чтение проектов под pdfmentor_svc;
--   -- UPDATE caption_points (updated_at обновился); INSERT/UPDATE tests с
--   -- «Вариант: N/M» (variant_number/total заполнились); backfill-выражение
--   -- text_key; вызовы app.current_user_id()/is_service_user() из политик.
-- =============================================================================

begin;

-- preflight: все 5 сигнатур существуют (опечатка → ошибка, не тихий no-op)
do $$
declare
  v_sig text;
  v_oid oid;
begin
  foreach v_sig in array array[
    'app.current_user_id()',
    'app.is_service_user()',
    'public.caption_points_touch()',
    'public.medbiohim_question_text_key(text)',
    'public.tests_fill_variant_number()'
  ] loop
    v_oid := to_regprocedure(v_sig);
    if v_oid is null then
      raise exception 'SEC-006 preflight: функция % не найдена', v_sig;
    end if;
  end loop;
end $$;

-- 1. app.* helpers (RLS pdfmentor): только pin search_path, гранты не меняем
alter function app.current_user_id() set search_path = '';
alter function app.is_service_user() set search_path = '';

-- 2. trigger-only: pin search_path + снять клиентский EXECUTE
alter function public.caption_points_touch() set search_path = '';
revoke execute on function public.caption_points_touch() from public, anon, authenticated;

alter function public.tests_fill_variant_number() set search_path = '';
revoke execute on function public.tests_fill_variant_number() from public, anon, authenticated;

-- 3. SQL-хелпер text_key: pin search_path + снять клиентский EXECUTE
--    (вызовы только из backfill-скрипта/миграций от postgres/service)
alter function public.medbiohim_question_text_key(text) set search_path = '';
revoke execute on function public.medbiohim_question_text_key(text) from public, anon, authenticated;

-- postflight (внутри транзакции; при применении commit — проверки до коммита)
do $$
declare
  v_sig text;
  v_oid oid;
  v_cfg text[];
  v_acl text;
begin
  -- pin search_path у всех 5
  foreach v_sig in array array[
    'app.current_user_id()',
    'app.is_service_user()',
    'public.caption_points_touch()',
    'public.medbiohim_question_text_key(text)',
    'public.tests_fill_variant_number()'
  ] loop
    v_oid := to_regprocedure(v_sig);
    select p.proconfig into v_cfg from pg_proc p where p.oid = v_oid;
    if v_cfg is null or not exists (
      select 1 from unnest(v_cfg) c where c like 'search_path=%'
    ) then
      raise exception 'SEC-006 postflight: у % не закреплён search_path (proconfig=%)', v_sig, v_cfg;
    end if;
  end loop;

  -- клиентские роли без EXECUTE у trigger-only и text_key
  foreach v_sig in array array[
    'public.caption_points_touch()',
    'public.medbiohim_question_text_key(text)',
    'public.tests_fill_variant_number()'
  ] loop
    v_oid := to_regprocedure(v_sig);
    if has_function_privilege('anon', v_oid, 'EXECUTE')
       or has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'SEC-006 postflight: у % остался EXECUTE у anon/authenticated', v_sig;
    end if;
    if not has_function_privilege('service_role', v_oid, 'EXECUTE') then
      raise exception 'SEC-006 postflight: у % потерян EXECUTE у service_role', v_sig;
    end if;
  end loop;

  -- app.* helpers по-прежнему доступны service_role/postgres (RLS pdfmentor)
  if not has_function_privilege('service_role', 'app.current_user_id()', 'EXECUTE')
     or not has_function_privilege('service_role', 'app.is_service_user()', 'EXECUTE') then
    raise exception 'SEC-006 postflight: app.* helpers потеряли EXECUTE у service_role';
  end if;
end $$;

notify pgrst, 'reload schema';

-- ЧЕРНОВИК: при применении заменить строку ниже на commit;
rollback;
