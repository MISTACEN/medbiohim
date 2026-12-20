-- =============================================================================
-- DRAFT 2026-12-21 — pack-228 (волна 23): OS-CAT-07 / OS-PERSONAL-SPACE —
-- «рабочие пространства» (workspaces): схема + RLS + индексы.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью и решения владельца.
-- Проект и границы модели: docs/WORKSPACES-DESIGN-2026-12-21.md
--
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного запуска). После сверки preflight/postflight и ревью
-- заменить `rollback;` на `commit;`.
--
-- Модель (минимальная, без дублей существующих сущностей — §9.2 Тома V):
--   * пространство — это НАБОР ССЫЛОК и настроек, а не копия заметок,
--     карточек, файлов, вопросов и лекций: сами объекты остаются в своих
--     таблицах (notes, srs_cards, files, questions, lectures);
--   * kinds: personal — личное (одно на пользователя),
--            subject  — учебное по предмету/позиции плана (subject_id /
--                       plan_position_id; одно на пару владелец+предмет),
--            group    — групповое (group_id; участники группы видят, пишет
--                       владелец/staff);
--   * workshop / study_plans / notes / favorites / files / card_packs /
--     srs_cards / own_quizzes НЕ дублируются и НЕ переписываются; workspace
--     только ссылается на их объекты через workspace_items(item_type,item_id);
--   * plan_position_id — uuid позиции учебного плана. Внешний ключ НЕ объявлен:
--     таблицы public.curriculum_plan в прод-БД ещё нет (она в черновике
--     20261220draft_curriculum_catalog.sql, pack-196). После её применения
--     добавить FK отдельной миграцией;
--   * RLS: владелец и staff (admin/teacher) читают и пишут; активные участники
--     группы читают групповое пространство; чужие личные/учебные пространства
--     не видны (RLS + явный фильтр в маршруте);
--   * вспомогательные функции самодостаточны (не зависят от неприменённого
--     черновика 20261217120000_group_library.sql): свои
--     medbiohim_workspace_is_staff / _is_group_member / _can_view / _can_edit.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Таблиц ещё нет (ожидается NULL и NULL).
select to_regclass('public.workspaces') as workspaces_before,
       to_regclass('public.workspace_items') as workspace_items_before;

-- 0.2. Опорные таблицы на месте (для ссылок и проверки членства):
--      ожидается по 1 строке в каждой.
select to_regclass('auth.users') as auth_users,
       to_regclass('public.users') as public_users,
       to_regclass('public.groups') as groups_table,
       to_regclass('public.group_memberships') as group_memberships_table,
       to_regclass('public.user_roles') as user_roles_table,
       to_regclass('public.roles') as roles_table,
       to_regclass('public.subjects') as subjects_table;

-- 0.3. Позиция учебного плана пока черновик: внешнего ключа не будет
--      (ожидается NULL; если таблица уже применена — см. примечание в шапке).
select to_regclass('public.curriculum_plan') as curriculum_plan_draft;

-- 0.4. Существующие активные группы (для информации; не меняются).
select count(*)::int as groups_total,
       count(*) filter (where coalesce(is_active, true)) ::int as groups_active
from public.groups;

-- 0.5. Существующие таблицы-источники для справки (числа до миграции; после
--      сверки должны совпасть с postflight 5.8 — миграция их не меняет).
select
  (select count(*)::int from public.notes) as notes_rows,
  (select count(*)::int from public.favorites) as favorites_rows,
  (select count(*)::int from public.files) as files_rows,
  (select count(*)::int from public.workshop_items) as workshop_items_rows,
  (select count(*)::int from public.study_plans) as study_plans_rows;

-- -----------------------------------------------------------------------------
-- 1. Таблицы
-- -----------------------------------------------------------------------------

create table if not exists public.workspaces (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users(id) on delete cascade,
  kind             text not null check (kind in ('personal', 'subject', 'group')),
  title            text not null check (char_length(btrim(title)) between 1 and 120),
  subject_id       uuid references public.subjects(id) on delete set null,
  -- uuid позиции public.curriculum_plan; FK не объявлен — таблица ещё черновик
  plan_position_id uuid,
  group_id         uuid references public.groups(id) on delete cascade,
  settings         jsonb not null default '{}'::jsonb
                   check (jsonb_typeof(settings) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint workspaces_kind_target_chk check (
    (kind = 'personal' and subject_id is null and plan_position_id is null and group_id is null)
    or (kind = 'subject' and (subject_id is not null or plan_position_id is not null) and group_id is null)
    or (kind = 'group' and group_id is not null and subject_id is null and plan_position_id is null)
  )
);

comment on table public.workspaces is
  'OS-CAT-07 / OS-PERSONAL-SPACE: рабочее пространство (ссылки и настройки). Не дублирует notes/favorites/files/workshop/study_plans — хранит только состав (workspace_items) и settings.';
comment on column public.workspaces.kind is
  'personal — личное (одно на владельца); subject — по предмету/позиции плана; group — групповое (видят активные участники группы).';
comment on column public.workspaces.plan_position_id is
  'uuid позиции public.curriculum_plan. Без FK: таблица плана ещё черновик (20261220draft_curriculum_catalog.sql); FK добавить после её применения.';
comment on column public.workspaces.settings is
  'Настройки пространства §9.1 (имя/состав блоков/экспорт), jsonb-объект, без секретов и чужих данных.';

create table if not exists public.workspace_items (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_type    text not null check (item_type in ('note', 'card', 'file', 'link', 'question', 'lecture')),
  -- ссылка на существующий объект (notes.id, srs_cards.id, files.id, questions.id, лекция/слаг);
  -- для item_type='link' не используется — там адрес в text
  item_id      text,
  -- для link — URL (http/https ≤ 2000); для остальных типов — необязательная подпись ≤ 2000
  text         text,
  sort_order   integer not null default 0 check (sort_order between 0 and 100000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint workspace_items_target_chk check (
    (item_type = 'link'
      and item_id is null
      and text is not null
      and char_length(btrim(text)) between 1 and 2000)
    or (item_type <> 'link'
      and item_id is not null
      and char_length(btrim(item_id)) between 1 and 200)
  ),
  constraint workspace_items_text_chk check (text is null or char_length(text) <= 2000)
);

comment on table public.workspace_items is
  'OS-CAT-07: элементы пространства — только ссылки (item_type,item_id) или URL (link), без копирования содержимого (§9.2).';
comment on column public.workspace_items.item_id is
  'Идентификатор существующего объекта (uuid строкой или слаг лекции), не копия. Ссылочная целостность к таблицам-источникам не декларируется: типы разные и объект может быть удалён независимо.';

-- -----------------------------------------------------------------------------
-- 2. Индексы (включая уникальность «одно пространство на владельца/предмет»)
-- -----------------------------------------------------------------------------

create index if not exists workspaces_owner_idx
  on public.workspaces (owner_id, created_at desc);
create index if not exists workspaces_group_idx
  on public.workspaces (group_id) where kind = 'group';
create index if not exists workspaces_subject_idx
  on public.workspaces (subject_id) where subject_id is not null;
create index if not exists workspaces_plan_position_idx
  on public.workspaces (plan_position_id) where plan_position_id is not null;

-- Одно личное пространство на пользователя.
create unique index if not exists workspaces_personal_uniq
  on public.workspaces (owner_id) where kind = 'personal';
-- Одно учебное пространство на пару «владелец × предмет».
create unique index if not exists workspaces_subject_uniq
  on public.workspaces (owner_id, subject_id)
  where kind = 'subject' and subject_id is not null;
-- Групповых пространств на группу может быть несколько (разные события/темы),
-- но ссылка на одну и ту же позицию плана у владельца не дублируется.
create unique index if not exists workspaces_owner_position_uniq
  on public.workspaces (owner_id, plan_position_id)
  where plan_position_id is not null;

-- Порядок элементов в пространстве.
create index if not exists workspace_items_workspace_idx
  on public.workspace_items (workspace_id, sort_order, created_at);
-- Один и тот же объект не попадает в пространство дважды.
create unique index if not exists workspace_items_ref_uniq
  on public.workspace_items (workspace_id, item_type, item_id)
  where item_id is not null;
-- Одна и та же ссылка не дублируется в пространстве.
create unique index if not exists workspace_items_link_uniq
  on public.workspace_items (workspace_id, lower(btrim(text)))
  where item_type = 'link';

-- -----------------------------------------------------------------------------
-- 3. Функции (самодостаточные; не зависят от черновика group_library)
-- -----------------------------------------------------------------------------

create or replace function public.medbiohim_workspace_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists workspaces_touch on public.workspaces;
create trigger workspaces_touch
  before update on public.workspaces
  for each row execute function public.medbiohim_workspace_touch();

drop trigger if exists workspace_items_touch on public.workspace_items;
create trigger workspace_items_touch
  before update on public.workspace_items
  for each row execute function public.medbiohim_workspace_touch();

-- staff = admin или teacher (роли из public.user_roles → public.roles).
create or replace function public.medbiohim_workspace_is_staff(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user is not null and exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = p_user and lower(r.code) in ('admin', 'teacher')
  );
$function$;

-- Активный участник активной группы.
create or replace function public.medbiohim_workspace_is_group_member(p_user uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user is not null and p_group is not null and exists (
    select 1
    from public.group_memberships gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = p_user and gm.group_id = p_group
      and gm.is_active = true and coalesce(g.is_active, true) = true
  );
$function$;

-- Чтение: владелец, staff или (для kind='group') активный участник группы.
create or replace function public.medbiohim_workspace_can_view(p_workspace uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user is not null and exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace
      and (
        w.owner_id = p_user
        or public.medbiohim_workspace_is_staff(p_user)
        or (
          w.kind = 'group'
          and w.group_id is not null
          and public.medbiohim_workspace_is_group_member(p_user, w.group_id)
        )
      )
  );
$function$;

-- Запись (правка/удаление/состав): только владелец или staff.
create or replace function public.medbiohim_workspace_can_edit(p_workspace uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user is not null and exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace
      and (w.owner_id = p_user or public.medbiohim_workspace_is_staff(p_user))
  );
$function$;

-- -----------------------------------------------------------------------------
-- 4. RLS
-- -----------------------------------------------------------------------------

alter table public.workspaces enable row level security;
alter table public.workspace_items enable row level security;

drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select
  on public.workspaces for select to authenticated
  using (public.medbiohim_workspace_can_view(id, (select auth.uid())));

drop policy if exists workspaces_insert on public.workspaces;
create policy workspaces_insert
  on public.workspaces for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      kind <> 'group'
      or public.medbiohim_workspace_is_staff((select auth.uid()))
      or public.medbiohim_workspace_is_group_member((select auth.uid()), group_id)
    )
  );

drop policy if exists workspaces_update on public.workspaces;
create policy workspaces_update
  on public.workspaces for update to authenticated
  using (public.medbiohim_workspace_can_edit(id, (select auth.uid())))
  with check (public.medbiohim_workspace_can_edit(id, (select auth.uid())));

drop policy if exists workspaces_delete on public.workspaces;
create policy workspaces_delete
  on public.workspaces for delete to authenticated
  using (public.medbiohim_workspace_can_edit(id, (select auth.uid())));

drop policy if exists workspace_items_select on public.workspace_items;
create policy workspace_items_select
  on public.workspace_items for select to authenticated
  using (public.medbiohim_workspace_can_view(workspace_id, (select auth.uid())));

drop policy if exists workspace_items_insert on public.workspace_items;
create policy workspace_items_insert
  on public.workspace_items for insert to authenticated
  with check (public.medbiohim_workspace_can_edit(workspace_id, (select auth.uid())));

drop policy if exists workspace_items_update on public.workspace_items;
create policy workspace_items_update
  on public.workspace_items for update to authenticated
  using (public.medbiohim_workspace_can_edit(workspace_id, (select auth.uid())))
  with check (public.medbiohim_workspace_can_edit(workspace_id, (select auth.uid())));

drop policy if exists workspace_items_delete on public.workspace_items;
create policy workspace_items_delete
  on public.workspace_items for delete to authenticated
  using (public.medbiohim_workspace_can_edit(workspace_id, (select auth.uid())));

grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert, update, delete on public.workspace_items to authenticated;
grant execute on function public.medbiohim_workspace_can_view(uuid, uuid) to authenticated;
grant execute on function public.medbiohim_workspace_can_edit(uuid, uuid) to authenticated;
grant execute on function public.medbiohim_workspace_is_staff(uuid) to authenticated;
grant execute on function public.medbiohim_workspace_is_group_member(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. POSTFLIGHT (сверка ожидаемых чисел; всё в той же транзакции)
-- -----------------------------------------------------------------------------

-- 5.1. Таблицы созданы (ожидается по 1 строке).
select to_regclass('public.workspaces') as workspaces_after,
       to_regclass('public.workspace_items') as workspace_items_after;

-- 5.2. RLS включена у обеих таблиц (ожидается 2 строки, true, true).
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('workspaces', 'workspace_items')
order by c.relname;

-- 5.3. Политики: 4 на workspaces + 4 на workspace_items = 8 (ожидается 8).
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('workspaces', 'workspace_items')
order by tablename, policyname;

-- 5.4. Индексы: 10 явных + 2 первичных ключа = 12 (ожидается 12).
select tablename, indexname
from pg_indexes
where schemaname = 'public'
  and tablename in ('workspaces', 'workspace_items')
order by tablename, indexname;

-- 5.5. Триггеры updated_at: 2 (ожидается 2).
select event_object_table as table_name, trigger_name
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in ('workspaces_touch', 'workspace_items_touch')
order by trigger_name;

-- 5.6. Функции созданы (ожидается 5 строк, все not null).
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'medbiohim_workspace_touch',
    'medbiohim_workspace_is_staff',
    'medbiohim_workspace_is_group_member',
    'medbiohim_workspace_can_view',
    'medbiohim_workspace_can_edit'
  )
order by p.proname;

-- 5.7. Строк в новых таблицах 0 (ожидается 0 и 0): миграция схему создаёт,
--      данные не переносит и существующие таблицы не трогает.
select (select count(*)::int from public.workspaces) as workspaces_rows,
       (select count(*)::int from public.workspace_items) as workspace_items_rows;

-- 5.8. Существующие таблицы не затронуты (контрольные числа до/после равны:
--      notes/favorites/files/workshop_items/study_plans — счётчики для сверки).
select
  (select count(*)::int from public.notes) as notes_rows,
  (select count(*)::int from public.favorites) as favorites_rows,
  (select count(*)::int from public.files) as files_rows,
  (select count(*)::int from public.workshop_items) as workshop_items_rows,
  (select count(*)::int from public.study_plans) as study_plans_rows;

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на `commit;` только после ревью
-- и сверки чисел выше.
rollback;
