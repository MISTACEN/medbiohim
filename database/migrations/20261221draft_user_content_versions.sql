-- =============================================================================
-- DRAFT 2026-12-21 — pack-255 (волна 26): OS-CAT-06 — версии и сообщения об
-- ошибках для пользовательского контента (/my-lectures, /my-questions, /card-packs).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью координатором.
-- Описание и контракт API: docs/USER-CONTENT-VERSIONS-2026-12-21.md
--
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного запуска). После сверки preflight/postflight и ревью
-- заменить `rollback;` на `commit;`.
--
-- ── Что уже есть в проде (проверено SELECT 21.12.2026) ──────────────────────
--   • public.content_versions — ЖУРНАЛ ВЕРСИЙ УЖЕ СУЩЕСТВУЕТ
--     (database/migrations/20260922063000_content_archive_versions.sql):
--       id uuid, table_name text, row_key jsonb, version_no integer,
--       data jsonb, source text, actor_user_id uuid, created_at timestamptz,
--       note text (20261216020000_content_versions_note.sql);
--       unique(table_name, row_key, version_no);
--       RLS включена; единственная политика content_versions_admin_select —
--       SELECT для admin (пишет только service_role, он RLS обходит).
--     В проде 11 строк: questions 10, tests 1. Журнал читает админский аудит
--     (/admin/db/audit) и история версий вопроса (У-804).
--     ⇒ Вторую таблицу content_versions НЕ создаём: имя занято, форма
--       (table_name, row_key, version_no, data, source, actor_user_id, note)
--       уже покрывает «entity, entity_id, version_no, снимок, created_by, created_at».
--       Соответствие сущностей API → table_name:
--         lecture   → 'site_content:lectures'   (row_key = {"id":"lec-…"})
--         question  → 'site_content:user_questions' (row_key = {"id":"uq-…"})
--         card_pack → 'card_packs'              (row_key = {"id":"<uuid>"})
--       API (workers/api/src/lib/content-audit.ts) пишет версии СРАЗУ после
--       применения этой миграции не требует — журнал есть.
--       Оговорка: row_key у лекций/вопросов — не uuid (lec-…/uq-…), поэтому
--       /admin/db/audit/:id показывает их с rollback_supported=false, а фильтр
--       ?table= журнала знает только questions/tests/materials. Это не ломает
--       админку; расширение VERSION_FIELDS админки — отдельной задачей.
--
--   • public.content_reports — НЕТ (to_regclass = NULL). Создаём ниже.
--     Пока таблицы нет, API отвечает 503 REPORTS_UNAVAILABLE (graceful), а не 500.
--
-- ── Модель content_reports ──────────────────────────────────────────────────
--   • entity: 'lecture' | 'question' | 'card_pack' — что именно;
--   • entity_id text: id объекта в его хранилище (lec-…, uq-…, uuid пака) —
--     типы разные, поэтому text, без FK (объекты лежат в JSON site_content
--     и в card_packs; удаление объекта не должно каскадно терять историю жалоб);
--   • reporter_id → auth.users(id): автор жалобы (как question_reports.reporter_user_id);
--   • kind: error | outdated | duplicate | abuse | other (по умолчанию error);
--   • message: 3..2000 символов;
--   • status: open | resolved | dismissed (по умолчанию open);
--   • resolved_by / resolved_at — кто и когда разобрал (заполняет staff).
--   • Одна жалоба пользователя на объект: unique(entity, entity_id, reporter_id)
--     → API отвечает 409 ALREADY_REPORTED (как workshop_reports).
--
-- ── RLS ─────────────────────────────────────────────────────────────────────
--   • authenticated: SELECT — свой reporter_id; staff (admin/moderator) — все;
--   • INSERT — только reporter_id = auth.uid() и status='open' (без resolved_*);
--   • UPDATE — только staff (admin/moderator);
--   • API читает/пишет сервисным клиентом (service_role, RLS обходит) и сам
--     ограничивает выдачу: автор видит жалобы на СВОЙ контент (entity_id ∈ его
--     объектам) и свои жалобы; staff — все. Политики — второй барьер для
--     прямых PostgREST-запросов с anon/authenticated ключом.
--   • private.has_app_role(uuid,text) в проде есть (security definer,
--     execute для authenticated) — используется в политиках workshop_reports.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Журнал версий уже в проде (ожидается не NULL) и его колонки
--      (ожидается 8 строк: id, table_name, row_key, version_no, data, source,
--       actor_user_id, created_at, note — включая note from 20261216).
select to_regclass('public.content_versions') as content_versions_before;

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'content_versions'
order by ordinal_position;

-- 0.2. Уникальность журнала на месте (ожидается 1 строка).
select indexname
from pg_indexes
where schemaname = 'public' and tablename = 'content_versions'
  and indexname = 'content_versions_table_name_row_key_version_no_key';

-- 0.3. Политика журнала (ожидается content_versions_admin_select / SELECT).
select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'content_versions'
order by policyname;

-- 0.4. content_reports ещё нет (ожидается NULL).
select to_regclass('public.content_reports') as content_reports_before;

-- 0.5. Опорные таблицы на месте (ожидается 4 строки, все не NULL).
select to_regclass('auth.users') as auth_users,
       to_regclass('public.site_content') as site_content_table,
       to_regclass('public.card_packs') as card_packs_table,
       to_regclass('public.card_pack_items') as card_pack_items_table;

-- 0.6. Функция ролей для RLS в проде есть (ожидается 1 строка:
--      private.has_app_role(uuid,text), security definer, execute для authenticated).
select p.oid::regprocedure::text as signature, p.prosecdef as security_definer, p.proacl as acl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private' and p.proname = 'has_app_role';

-- 0.7. Счётчик журнала до миграции (после не должен измениться).
select count(*)::int as content_versions_rows_before from public.content_versions;

-- -----------------------------------------------------------------------------
-- 1. Журнал версий: только индекс (таблица уже есть, форму не меняем)
-- -----------------------------------------------------------------------------

-- Админский аудит читает последние снимки по table_name/created_at.
create index if not exists content_versions_table_created_idx
  on public.content_versions (table_name, created_at desc);

comment on column public.content_versions.source is
  'Откуда снимок: admin_ui / admin_rollback (админка), create / update / publish / restore / import (OS-CAT-06: /my-lectures, /my-questions, /card-packs).';

-- -----------------------------------------------------------------------------
-- 2. content_reports — сообщения об ошибках в пользовательском контенте
-- -----------------------------------------------------------------------------

create table if not exists public.content_reports (
  id          uuid primary key default gen_random_uuid(),
  entity      text not null check (entity in ('lecture', 'question', 'card_pack')),
  -- id объекта: 'lec-…' / 'uq-…' (JSON site_content) или uuid (card_packs.id).
  entity_id   text not null check (char_length(btrim(entity_id)) between 1 and 64),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  kind        text not null default 'error'
              check (kind in ('error', 'outdated', 'duplicate', 'abuse', 'other')),
  message     text not null check (char_length(btrim(message)) between 3 and 2000),
  status      text not null default 'open'
              check (status in ('open', 'resolved', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  constraint content_reports_uniq unique (entity, entity_id, reporter_id),
  constraint content_reports_resolved_chk check (
    (status = 'open' and resolved_by is null and resolved_at is null)
    or (status <> 'open' and (resolved_by is not null or resolved_at is not null))
  )
);

comment on table public.content_reports is
  'OS-CAT-06: сообщения об ошибках в пользовательском контенте (/my-lectures, /my-questions, /card-packs). Очередь staff; автор видит жалобы на свои объекты.';
comment on column public.content_reports.entity is
  'Что именно: lecture (site_content:lectures), question (site_content:user_questions), card_pack (card_packs).';
comment on column public.content_reports.entity_id is
  'Идентификатор объекта в его хранилище: lec-… / uq-… / uuid пака. Без FK: объекты лежат в JSON site_content и card_packs, история жалоб живёт отдельно.';
comment on column public.content_reports.reporter_id is
  'Кто сообщил об ошибке (auth.users.id = JWT sub). Одна жалоба пользователя на объект — content_reports_uniq.';
comment on column public.content_reports.status is
  'open → resolved | dismissed. resolved_by/resolved_at заполняет staff (admin/moderator).';

-- -----------------------------------------------------------------------------
-- 3. Индексы content_reports
-- -----------------------------------------------------------------------------

-- Очередь staff: новые жалобы по типу сущности.
create index if not exists content_reports_queue_idx
  on public.content_reports (entity, status, created_at desc);
-- «Мои сообщения» (reporter_id = я).
create index if not exists content_reports_reporter_idx
  on public.content_reports (reporter_id, created_at desc);
-- «Жалобы на мой объект» (entity_id ∈ моим объектам).
create index if not exists content_reports_entity_idx
  on public.content_reports (entity, entity_id, created_at desc);
-- Индекс уникальности (entity, entity_id, reporter_id) создаёт сам constraint content_reports_uniq.

-- -----------------------------------------------------------------------------
-- 4. RLS content_reports
-- -----------------------------------------------------------------------------

alter table public.content_reports enable row level security;

-- Чтение: своя жалоба; staff (admin/moderator) — все. Жалобы на свой объект
-- отдаёт API (service_role) по entity_id ∈ ownedIds — в RLS владельца
-- site_content.card_packs не вычислить без дублирования хранилищ.
drop policy if exists content_reports_select on public.content_reports;
create policy content_reports_select
  on public.content_reports for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  );

-- Создание: только от своего имени и только «свежая» open-жалоба.
drop policy if exists content_reports_insert on public.content_reports;
create policy content_reports_insert
  on public.content_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and resolved_by is null
    and resolved_at is null
  );

-- Разбор жалобы (status/resolved_*) — только staff.
drop policy if exists content_reports_staff_update on public.content_reports;
create policy content_reports_staff_update
  on public.content_reports for update to authenticated
  using (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  )
  with check (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  );

grant select, insert, update on public.content_reports to authenticated;

-- -----------------------------------------------------------------------------
-- 5. POSTFLIGHT (сверка ожидаемых чисел; всё в той же транзакции)
-- -----------------------------------------------------------------------------

-- 5.1. Таблица создана (ожидается 1 строка, не NULL).
select to_regclass('public.content_reports') as content_reports_after;

-- 5.2. RLS включена у обеих таблиц (ожидается 2 строки: true, true).
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('content_reports', 'content_versions')
order by c.relname;

-- 5.3. Политики content_reports: 3 (ожидается 3 строки: INSERT, SELECT, UPDATE).
--      Политики content_versions не менялись — остаётся content_versions_admin_select.
select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'content_reports'
order by policyname;

select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'content_versions'
order by policyname;

-- 5.4. Индексы content_reports: pkey + unique + 3 явных = 5 (ожидается 5).
select indexname
from pg_indexes
where schemaname = 'public' and tablename = 'content_reports'
order by indexname;

-- 5.5. Новый индекс журнала на месте (ожидается 1 строка).
select indexname
from pg_indexes
where schemaname = 'public' and tablename = 'content_versions'
  and indexname = 'content_versions_table_created_idx';

-- 5.6. Строк в content_reports 0; в content_versions столько же, сколько до
--      миграции (миграция данные не пишет и журнал не чистит).
select (select count(*)::int from public.content_reports) as content_reports_rows,
       (select count(*)::int from public.content_versions) as content_versions_rows;

-- 5.7. Форма журнала не изменилась: колонок 9 (id, table_name, row_key,
--      version_no, data, source, actor_user_id, created_at, note).
select count(*)::int as content_versions_columns
from information_schema.columns
where table_schema = 'public' and table_name = 'content_versions';

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на `commit;` только после ревью
-- и сверки чисел выше.
rollback;
