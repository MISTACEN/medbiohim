-- =============================================================================
-- wave65-B / MEDOS-RLS-HELPER-GRANTS (27.12.2026)
-- RLS-политики вызывают функции, у которых нет EXECUTE у роли политики → 42501.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Выполняется в begin … rollback; (dry-run).
-- Для применения заменить последнюю строку rollback; на commit; — только после
-- отдельного разрешения на prod-DDL. Файл идемпотентен (гварды ниже).
--
-- Замер прод-БД (27.12.2026, read-only, pg_policies/pg_depend/pg_proc):
--   * 3 политики public под authenticated зовут SECURITY DEFINER helper'ы из
--     public, у которых EXECUTE у authenticated отозван (20260918):
--       comments.comments_insert_self                   (INSERT) → public.is_group_member(uuid)
--       community_posts.posts_insert_self               (INSERT) → public.is_group_member(uuid)
--       group_join_requests.group_join_requests_read_own (SELECT) → public.is_starosta_of_group(uuid)
--     Живые пробы под SET ROLE authenticated (BEGIN…ROLLBACK):
--       SELECT по group_join_requests → 42501 (даже на своей строке);
--       INSERT в community_posts (group_id NULL и NOT NULL) → 42501;
--       INSERT в comments по групповому посту → 42501.
--   * 2 политики public с ролью {public} зовут private.has_app_role(uuid,text),
--     у которого EXECUTE у authenticated есть, у anon — нет:
--       workshop_item_files.workshop_item_files_read          (SELECT)
--       workshop_item_questions.workshop_item_questions_read (SELECT)
--     anon не имеет SELECT-гранта на эти таблицы → 42501 по таблице раньше
--     политики; латентный разрыв, закрывается сужением роли до authenticated.
--
-- Почему не GRANT на public.* helper'ы:
--   public.is_group_member / public.is_starosta_of_group — SECURITY DEFINER с
--   проверкой auth.uid() в теле, но 20260918 намеренно отозвал их EXECUTE и завёл
--   эквивалентные private.is_member_of_group / private.is_starosta_of_group
--   (тела совпадают, EXECUTE у authenticated уже есть). Возвращать EXECUTE на
--   public-функции = расширять RPC-поверхность public-схемы (PostgREST); вместо
--   этого переписываем 3 политики на private.* (семантика идентична).
--   private.has_app_role для anon НЕ грантим: она SECURITY DEFINER и принимает
--   p_uid без проверки auth.uid(); вместо гранта сужаем 2 PUBLIC-политики до
--   authenticated (anon всё равно без табличного гранта; service_role BYPASSRLS,
--   postgres — superuser; других grantees на SELECT нет — гвард).
--
-- Что делает миграция (идемпотентно, с гвардами):
--   1. Guard: private.is_member_of_group(uuid), private.is_starosta_of_group(uuid),
--      private.has_app_role(uuid,text) существуют, SECURITY DEFINER, с search_path,
--      тела membership-хелперов проверяют auth.uid() (и role_in_group='starosta'
--      у starosta); EXECUTE у authenticated есть, USAGE на схему private есть.
--   2. Guard: anon НЕ имеет SELECT на workshop_item_files/questions; единственные
--      SELECT-grantees этих таблиц — authenticated/service_role/postgres;
--      service_role BYPASSRLS, postgres superuser (иначе сужение роли меняет доступ).
--   3. 3 политики: если выражение совпало с новым эталоном — skip (повторный запуск);
--      если со старым — ALTER POLICY на private.*; иначе — exception (schema drift).
--   4. 2 workshop-политики: roles={public} → ALTER POLICY … TO authenticated (qual не
--      меняется); roles={authenticated} → skip; иначе — exception.
--   5. Post-guard: в БД 0 пар (политика, роль) с отсутствующим EXECUTE на функцию
--      из public/private; 3 политики имеют новые определения; workshop-политики
--      roles={authenticated}; EXECUTE на public.* helper'ы у authenticated/anon
--      по-прежнему отозван (никаких новых грантов).
--
-- Откат (после применения; точное состояние до, 27.12.2026):
--   ALTER POLICY comments_insert_self ON public.comments
--     WITH CHECK ((author_id = (SELECT auth.uid())) AND (EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = comments.post_id AND (p.group_id IS NULL OR is_group_member(p.group_id)))));
--   ALTER POLICY posts_insert_self ON public.community_posts
--     WITH CHECK ((author_id = (SELECT auth.uid())) AND ((group_id IS NULL) OR is_group_member(group_id)));
--   ALTER POLICY group_join_requests_read_own ON public.group_join_requests
--     USING ((user_id = (SELECT auth.uid())) OR is_starosta_of_group(group_id) OR (EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = (SELECT auth.uid()) AND r.code = 'admin')));
--   ALTER POLICY workshop_item_files_read ON public.workshop_item_files TO PUBLIC;
--   ALTER POLICY workshop_item_questions_read ON public.workshop_item_questions TO PUBLIC;
--
-- Проверка после применения (read-only):
--   SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
--     FROM pg_policies
--    WHERE (tablename, policyname) IN (
--      ('comments','comments_insert_self'), ('community_posts','posts_insert_self'),
--      ('group_join_requests','group_join_requests_read_own'),
--      ('workshop_item_files','workshop_item_files_read'),
--      ('workshop_item_questions','workshop_item_questions_read'));
-- =============================================================================

begin;

do $wave65b$
declare
  v_rec record;
  v_src text;
  v_cmd text;
  v_perm text;
  v_roles text;
  v_q text;
  v_w text;
  v_n int;
  v_altered int := 0;
  v_skipped int := 0;
  v_bad text := '';
begin
  -- ---------------------------------------------------------------------------
  -- 1. Guard: функции-хелперы
  -- ---------------------------------------------------------------------------
  if to_regprocedure('private.is_member_of_group(uuid)') is null then
    raise exception 'wave65-B: private.is_member_of_group(uuid) не найдена';
  end if;
  if to_regprocedure('private.is_starosta_of_group(uuid)') is null then
    raise exception 'wave65-B: private.is_starosta_of_group(uuid) не найдена';
  end if;
  if to_regprocedure('private.has_app_role(uuid,text)') is null then
    raise exception 'wave65-B: private.has_app_role(uuid,text) не найдена';
  end if;

  for v_rec in
    select p.oid,
           n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as fname,
           p.prosecdef, p.proconfig, p.prosrc
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where p.oid in ('private.is_member_of_group(uuid)'::regprocedure,
                     'private.is_starosta_of_group(uuid)'::regprocedure,
                     'private.has_app_role(uuid,text)'::regprocedure)
  loop
    if not v_rec.prosecdef then
      raise exception 'wave65-B: % не SECURITY DEFINER', v_rec.fname;
    end if;
    if v_rec.proconfig is null
       or not exists (select 1 from unnest(v_rec.proconfig) c where c like 'search_path=%') then
      raise exception 'wave65-B: у % не задан search_path', v_rec.fname;
    end if;
  end loop;

  select prosrc into v_src from pg_proc where oid = 'private.is_member_of_group(uuid)'::regprocedure;
  if position('auth.uid()' in lower(v_src)) = 0
     or position('group_memberships' in lower(v_src)) = 0
     or position('user_id' in lower(v_src)) = 0 then
    raise exception 'wave65-B: тело private.is_member_of_group(uuid) не проверяет auth.uid() по group_memberships: %', v_src;
  end if;

  select prosrc into v_src from pg_proc where oid = 'private.is_starosta_of_group(uuid)'::regprocedure;
  if position('auth.uid()' in lower(v_src)) = 0
     or position('group_memberships' in lower(v_src)) = 0
     or position('user_id' in lower(v_src)) = 0
     or position('starosta' in lower(v_src)) = 0 then
    raise exception 'wave65-B: тело private.is_starosta_of_group(uuid) не проверяет auth.uid()+starosta: %', v_src;
  end if;

  if not has_function_privilege('authenticated', 'private.is_member_of_group(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'private.is_starosta_of_group(uuid)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'private.has_app_role(uuid,text)', 'EXECUTE') then
    raise exception 'wave65-B: у authenticated нет EXECUTE на один из private helper (миграция не даёт гранты, только переписывает политики)';
  end if;
  if not has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'wave65-B: у authenticated нет USAGE на схему private';
  end if;

  -- ---------------------------------------------------------------------------
  -- 2. Guard: сужение PUBLIC→authenticated для workshop_*_read не меняет доступ
  -- ---------------------------------------------------------------------------
  if has_table_privilege('anon', 'public.workshop_item_files', 'SELECT')
     or has_table_privilege('anon', 'public.workshop_item_questions', 'SELECT') then
    raise exception 'wave65-B: anon имеет SELECT на workshop_item_files/questions — сужение PUBLIC→authenticated изменило бы доступ; останов';
  end if;

  select count(*) into v_n
    from pg_class c
    cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    left join pg_roles r on r.oid = a.grantee
   where c.oid in ('public.workshop_item_files'::regclass, 'public.workshop_item_questions'::regclass)
     and a.privilege_type = 'SELECT'
     and a.grantee <> 0 -- PUBLIC отдельно покрыт проверкой anon выше
     and coalesce(r.rolname, '') <> 'authenticated'
     and coalesce(r.rolsuper, false) = false
     and coalesce(r.rolbypassrls, false) = false;
  if v_n <> 0 then
    raise exception 'wave65-B: у не-authenticated роли без BYPASSRLS/superuser есть SELECT на workshop_item_files/questions (%) — сужение роли изменило бы доступ', v_n;
  end if;

  -- ---------------------------------------------------------------------------
  -- 3. Три политики authenticated → private.* helper'ы
  --    (OLD/NEW — нормализованный deparse pg_policies, пробелы сжаты)
  -- ---------------------------------------------------------------------------
  for v_rec in
    select * from (values
      ('comments', 'comments_insert_self', 'INSERT', 'CHECK',
       $o$((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM community_posts p WHERE ((p.id = comments.post_id) AND ((p.group_id IS NULL) OR is_group_member(p.group_id))))))$o$,
       $n$((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM community_posts p WHERE ((p.id = comments.post_id) AND ((p.group_id IS NULL) OR private.is_member_of_group(p.group_id))))))$n$),
      ('community_posts', 'posts_insert_self', 'INSERT', 'CHECK',
       $o$((author_id = ( SELECT auth.uid() AS uid)) AND ((group_id IS NULL) OR is_group_member(group_id)))$o$,
       $n$((author_id = ( SELECT auth.uid() AS uid)) AND ((group_id IS NULL) OR private.is_member_of_group(group_id)))$n$),
      ('group_join_requests', 'group_join_requests_read_own', 'SELECT', 'QUAL',
       $o$((user_id = ( SELECT auth.uid() AS uid)) OR is_starosta_of_group(group_id) OR (EXISTS ( SELECT 1 FROM (user_roles ur JOIN roles r ON ((r.id = ur.role_id))) WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (r.code = 'admin'::text)))))$o$,
       $n$((user_id = ( SELECT auth.uid() AS uid)) OR private.is_starosta_of_group(group_id) OR (EXISTS ( SELECT 1 FROM (user_roles ur JOIN roles r ON ((r.id = ur.role_id))) WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (r.code = 'admin'::text)))))$n$)
    ) as t(tbl, pol, exp_cmd, field, old_expr, new_expr)
  loop
    select pp.cmd, pp.permissive, pp.roles::text,
           regexp_replace(coalesce(pp.qual, ''), '[[:space:]]+', ' ', 'g'),
           regexp_replace(coalesce(pp.with_check, ''), '[[:space:]]+', ' ', 'g')
      into v_cmd, v_perm, v_roles, v_q, v_w
      from pg_policies pp
     where pp.schemaname = 'public' and pp.tablename = v_rec.tbl and pp.policyname = v_rec.pol;
    if not found then
      raise exception 'wave65-B: политика public.%.% не найдена', v_rec.tbl, v_rec.pol;
    end if;
    if v_cmd <> v_rec.exp_cmd or v_perm <> 'PERMISSIVE' or v_roles <> '{authenticated}' then
      raise exception 'wave65-B: public.%.% неожиданное состояние (cmd=%, perm=%, roles=%)', v_rec.tbl, v_rec.pol, v_cmd, v_perm, v_roles;
    end if;

    if v_rec.field = 'QUAL' then
      if v_w <> '' then
        raise exception 'wave65-B: public.%.% неожиданный with_check: %', v_rec.tbl, v_rec.pol, v_w;
      end if;
      if v_q = v_rec.new_expr then
        v_skipped := v_skipped + 1;
        continue;
      elsif v_q <> v_rec.old_expr then
        raise exception 'wave65-B: public.%.% qual не совпал ни со старым, ни с новым эталоном: %', v_rec.tbl, v_rec.pol, v_q;
      end if;
    else
      if v_q <> '' then
        raise exception 'wave65-B: public.%.% неожиданный qual: %', v_rec.tbl, v_rec.pol, v_q;
      end if;
      if v_w = v_rec.new_expr then
        v_skipped := v_skipped + 1;
        continue;
      elsif v_w <> v_rec.old_expr then
        raise exception 'wave65-B: public.%.% with_check не совпал ни со старым, ни с новым эталоном: %', v_rec.tbl, v_rec.pol, v_w;
      end if;
    end if;

    if v_rec.tbl = 'comments' then
      execute $sql$alter policy comments_insert_self on public.comments
        with check ((author_id = (select auth.uid())) and (exists (select 1 from public.community_posts p where p.id = comments.post_id and (p.group_id is null or private.is_member_of_group(p.group_id)))))$sql$;
    elsif v_rec.tbl = 'community_posts' then
      execute $sql$alter policy posts_insert_self on public.community_posts
        with check ((author_id = (select auth.uid())) and ((group_id is null) or private.is_member_of_group(group_id)))$sql$;
    elsif v_rec.tbl = 'group_join_requests' then
      execute $sql$alter policy group_join_requests_read_own on public.group_join_requests
        using ((user_id = (select auth.uid())) or private.is_starosta_of_group(group_id) or (exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = (select auth.uid()) and r.code = 'admin')))$sql$;
    end if;
    v_altered := v_altered + 1;
  end loop;

  -- ---------------------------------------------------------------------------
  -- 4. Две PUBLIC-политики workshop_*_read → authenticated (латентный anon-разрыв)
  -- ---------------------------------------------------------------------------
  for v_rec in
    select * from (values
      ('workshop_item_files', 'workshop_item_files_read',
       $q$(EXISTS ( SELECT 1 FROM workshop_items wi WHERE ((wi.id = workshop_item_files.item_id) AND ((wi.status = 'published'::text) OR (wi.author_id = ( SELECT auth.uid() AS uid)) OR private.has_app_role(( SELECT auth.uid() AS uid), 'moderator'::text) OR private.has_app_role(( SELECT auth.uid() AS uid), 'admin'::text) OR private.has_app_role(( SELECT auth.uid() AS uid), 'teacher'::text)))))$q$),
      ('workshop_item_questions', 'workshop_item_questions_read',
       $q$(EXISTS ( SELECT 1 FROM workshop_items wi WHERE ((wi.id = workshop_item_questions.item_id) AND ((wi.status = 'published'::text) OR (wi.author_id = ( SELECT auth.uid() AS uid)) OR private.has_app_role(( SELECT auth.uid() AS uid), 'moderator'::text) OR private.has_app_role(( SELECT auth.uid() AS uid), 'admin'::text) OR private.has_app_role(( SELECT auth.uid() AS uid), 'teacher'::text)))))$q$)
    ) as t(tbl, pol, exp_qual)
  loop
    select pp.cmd, pp.permissive, pp.roles::text,
           regexp_replace(coalesce(pp.qual, ''), '[[:space:]]+', ' ', 'g'),
           regexp_replace(coalesce(pp.with_check, ''), '[[:space:]]+', ' ', 'g')
      into v_cmd, v_perm, v_roles, v_q, v_w
      from pg_policies pp
     where pp.schemaname = 'public' and pp.tablename = v_rec.tbl and pp.policyname = v_rec.pol;
    if not found then
      raise exception 'wave65-B: политика public.%.% не найдена', v_rec.tbl, v_rec.pol;
    end if;
    if v_cmd <> 'SELECT' or v_perm <> 'PERMISSIVE' or v_q <> v_rec.exp_qual or v_w <> '' then
      raise exception 'wave65-B: public.%.% неожиданное состояние (cmd=%, perm=%, with_check=%, qual=%)', v_rec.tbl, v_rec.pol, v_cmd, v_perm, v_w, v_q;
    end if;

    if v_roles = '{public}' then
      if v_rec.tbl = 'workshop_item_files' then
        execute $sql$alter policy workshop_item_files_read on public.workshop_item_files to authenticated$sql$;
      else
        execute $sql$alter policy workshop_item_questions_read on public.workshop_item_questions to authenticated$sql$;
      end if;
      v_altered := v_altered + 1;
    elsif v_roles = '{authenticated}' then
      v_skipped := v_skipped + 1;
    else
      raise exception 'wave65-B: public.%.% roles=% — ожидались {public} или {authenticated}', v_rec.tbl, v_rec.pol, v_roles;
    end if;
  end loop;

  -- ---------------------------------------------------------------------------
  -- 5. Post-guard: новых определений 3 + 2, 0 mismatches по всей БД, гранты не тронуты
  -- ---------------------------------------------------------------------------
  for v_rec in
    select * from (values
      ('comments', 'comments_insert_self', 'CHECK',
       $n$((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM community_posts p WHERE ((p.id = comments.post_id) AND ((p.group_id IS NULL) OR private.is_member_of_group(p.group_id))))))$n$),
      ('community_posts', 'posts_insert_self', 'CHECK',
       $n$((author_id = ( SELECT auth.uid() AS uid)) AND ((group_id IS NULL) OR private.is_member_of_group(group_id)))$n$),
      ('group_join_requests', 'group_join_requests_read_own', 'QUAL',
       $n$((user_id = ( SELECT auth.uid() AS uid)) OR private.is_starosta_of_group(group_id) OR (EXISTS ( SELECT 1 FROM (user_roles ur JOIN roles r ON ((r.id = ur.role_id))) WHERE ((ur.user_id = ( SELECT auth.uid() AS uid)) AND (r.code = 'admin'::text)))))$n$)
    ) as t(tbl, pol, field, exp_expr)
  loop
    select regexp_replace(coalesce(pp.qual, ''), '[[:space:]]+', ' ', 'g'),
           regexp_replace(coalesce(pp.with_check, ''), '[[:space:]]+', ' ', 'g')
      into v_q, v_w
      from pg_policies pp
     where pp.schemaname = 'public' and pp.tablename = v_rec.tbl and pp.policyname = v_rec.pol;
    if not found then
      raise exception 'wave65-B: post-guard — политика public.%.% исчезла', v_rec.tbl, v_rec.pol;
    end if;
    if (v_rec.field = 'QUAL' and v_q <> v_rec.exp_expr)
       or (v_rec.field = 'CHECK' and v_w <> v_rec.exp_expr) then
      raise exception 'wave65-B: post-guard — public.%.% не в новом состоянии (qual=%, check=%)', v_rec.tbl, v_rec.pol, v_q, v_w;
    end if;
  end loop;

  select count(*) into v_n
    from pg_policies pp
   where pp.schemaname = 'public'
     and (pp.tablename, pp.policyname) in (
       ('workshop_item_files', 'workshop_item_files_read'),
       ('workshop_item_questions', 'workshop_item_questions_read'))
     and pp.roles = '{authenticated}'::name[];
  if v_n <> 2 then
    raise exception 'wave65-B: post-guard — workshop_*_read roles={authenticated}: %, ожидалось 2', v_n;
  end if;

  select count(*) into v_n
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_depend d on d.classid = 'pg_policy'::regclass and d.objid = p.oid and d.refclassid = 'pg_proc'::regclass
    join pg_proc fp on fp.oid = d.refobjid
    join pg_namespace fn on fn.oid = fp.pronamespace
    cross join lateral (
      select unnest(case when p.polroles = '{0}'::oid[] then array['anon', 'authenticated']
                         else (select array_agg(rr.rolname) from pg_roles rr where rr.oid = any(p.polroles)) end) as rolname
    ) roles(rolname)
   where fn.nspname in ('public', 'private')
     and not has_function_privilege(roles.rolname, fp.oid, 'EXECUTE');
  if v_n <> 0 then
    raise exception 'wave65-B: post-guard — осталось % пар (политика, роль) без EXECUTE на функцию', v_n;
  end if;

  if has_function_privilege('authenticated', 'public.is_group_member(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.is_starosta_of_group(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.is_group_member(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.is_starosta_of_group(uuid)', 'EXECUTE') then
    raise exception 'wave65-B: post-guard — EXECUTE на public.* helper неожиданно выдан (миграция гранты не выдаёт)';
  end if;

  raise notice 'wave65-B OK: altered=%, skipped=%, mismatches=0', v_altered, v_skipped;
end
$wave65b$;

rollback;
