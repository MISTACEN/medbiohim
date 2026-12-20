-- 20261217 · Библиотека группы: материалы, публикация в группы, личное
-- распространение, доступ и права (пак 13, стр. 83–87).
--
-- ЧЕРНОВИК. Ничего не применять без ревью: миграция не проверялась на живой БД.
-- Правила доступа продублированы чистым кодом:
--   workers/api/src/lib/group-library-rules.ts (сервер, источник истины)
--   src/lib/groupLibrary.ts                   (клиент, паритет проверяется тестом)
-- При изменении правил ниже менять и оба модуля.
--
-- Решения модели:
--  - материал принадлежит автору (owner_id) и публикуется в 1..N групп
--    (group_library_material_groups); домашняя группа — самая ранняя запись;
--  - личное распространение — строки group_library_shares (видит только
--    получатель и управляющие);
--  - listing = 'recipients' скрывает материал от группы: видят только
--    получатели, автор, староста группы публикации, преподаватель/админ;
--  - download_policy = 'managers' запрещает скачивание рядовым участникам;
--  - group_library_blocks сильнее любого разрешения (кроме прав автора);
--  - group_library_managers = соуправляющие: редактируют и распространяют,
--    но не меняют правила доступа и не удаляют;
--  - староста группы публикации управляет материалом этой группы.

create table if not exists public.group_library_materials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  file_id uuid references public.files(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 240),
  listing text not null default 'group' check (listing in ('group', 'recipients')),
  download_policy text not null default 'viewers' check (download_policy in ('viewers', 'managers')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists group_library_materials_owner_idx
  on public.group_library_materials (owner_id) where deleted_at is null;
create index if not exists group_library_materials_file_idx
  on public.group_library_materials (file_id);

-- Публикация в одну или сразу несколько групп: одна строка на пару
-- «материал × группа». Публикация партии — один insert ... on conflict do nothing.
create table if not exists public.group_library_material_groups (
  material_id uuid not null references public.group_library_materials(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default now(),
  primary key (material_id, group_id)
);

create index if not exists group_library_material_groups_group_idx
  on public.group_library_material_groups (group_id, material_id);

-- Личное распространение: получатель видит материал, даже если он не
-- опубликован в его группу.
create table if not exists public.group_library_shares (
  material_id uuid not null references public.group_library_materials(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  shared_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (material_id, recipient_id)
);

create index if not exists group_library_shares_recipient_idx
  on public.group_library_shares (recipient_id, material_id);

-- Соуправляющие (соавторы): правят описание и распространяют материал.
create table if not exists public.group_library_managers (
  material_id uuid not null references public.group_library_materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (material_id, user_id)
);

-- Запрет доступа конкретному человеку (сильнее разрешений).
create table if not exists public.group_library_blocks (
  material_id uuid not null references public.group_library_materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (material_id, user_id)
);

-- Автор не может быть в списке запрета и соуправляющих (CHECK с подзапросом
-- PostgreSQL не допускает) — инвариант закрыт триггерами ниже.

create or replace function public.medbiohim_group_library_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists group_library_materials_touch on public.group_library_materials;
create trigger group_library_materials_touch
  before update on public.group_library_materials
  for each row execute function public.medbiohim_group_library_touch();

-- Инварианты строк: автор не блокируется и не становится соуправляющим.
create or replace function public.medbiohim_group_library_guard_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.group_library_materials where id = new.material_id;
  if v_owner is not null and new.user_id = v_owner then
    raise exception 'owner cannot be blocked or co-managed' using errcode = '23514';
  end if;
  return new;
end;
$function$;

drop trigger if exists group_library_blocks_guard_owner on public.group_library_blocks;
create trigger group_library_blocks_guard_owner
  before insert or update on public.group_library_blocks
  for each row execute function public.medbiohim_group_library_guard_owner();

drop trigger if exists group_library_managers_guard_owner on public.group_library_managers;
create trigger group_library_managers_guard_owner
  before insert or update on public.group_library_managers
  for each row execute function public.medbiohim_group_library_guard_owner();

-- Запрет сильнее соуправления: забаненный выпадает из соуправляющих.
create or replace function public.medbiohim_group_library_drop_blocked_manager()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  delete from public.group_library_managers
   where material_id = new.material_id and user_id = new.user_id;
  return new;
end;
$function$;

drop trigger if exists group_library_blocks_drop_manager on public.group_library_blocks;
create trigger group_library_blocks_drop_manager
  after insert on public.group_library_blocks
  for each row execute function public.medbiohim_group_library_drop_blocked_manager();

-- —— Проверки доступа (аналог canManageMaterial / canViewMaterial) ——

create or replace function public.medbiohim_is_staff(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = p_user and lower(r.code) in ('admin', 'teacher')
  );
$function$;

create or replace function public.medbiohim_is_active_group_member(p_user uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.group_memberships gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = p_user and gm.group_id = p_group
      and gm.is_active = true and coalesce(g.is_active, true) = true
  );
$function$;

create or replace function public.medbiohim_is_group_starosta(p_user uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.group_memberships gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = p_user and gm.group_id = p_group
      and gm.is_active = true and lower(coalesce(gm.role_in_group::text, '')) = 'starosta'
      and coalesce(g.is_active, true) = true
  );
$function$;

create or replace function public.medbiohim_group_library_can_manage(p_material uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.group_library_materials m
    where m.id = p_material and m.deleted_at is null and p_user is not null
      and (
        m.owner_id = p_user
        or public.medbiohim_is_staff(p_user)
        or (
          not exists (select 1 from public.group_library_blocks b where b.material_id = m.id and b.user_id = p_user)
          and (
            exists (select 1 from public.group_library_managers mg where mg.material_id = m.id and mg.user_id = p_user)
            or exists (
              select 1 from public.group_library_material_groups gg
              where gg.material_id = m.id and public.medbiohim_is_group_starosta(p_user, gg.group_id)
            )
          )
        )
      )
  );
$function$;

create or replace function public.medbiohim_group_library_can_manage_access(p_material uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.group_library_materials m
    where m.id = p_material and m.deleted_at is null and p_user is not null
      and (
        m.owner_id = p_user
        or public.medbiohim_is_staff(p_user)
        or (
          not exists (select 1 from public.group_library_blocks b where b.material_id = m.id and b.user_id = p_user)
          and exists (
            select 1 from public.group_library_material_groups gg
            where gg.material_id = m.id and public.medbiohim_is_group_starosta(p_user, gg.group_id)
          )
        )
      )
  );
$function$;

create or replace function public.medbiohim_group_library_can_view(p_material uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.group_library_materials m
    where m.id = p_material and m.deleted_at is null and p_user is not null
      and (
        m.owner_id = p_user
        or public.medbiohim_group_library_can_manage(p_material, p_user)
        or (
          not exists (select 1 from public.group_library_blocks b where b.material_id = m.id and b.user_id = p_user)
          and (
            exists (select 1 from public.group_library_shares s where s.material_id = m.id and s.recipient_id = p_user)
            or (
              m.listing = 'group'
              and exists (
                select 1 from public.group_library_material_groups gg
                where gg.material_id = m.id and public.medbiohim_is_active_group_member(p_user, gg.group_id)
              )
            )
          )
        )
      )
  );
$function$;

-- Загружать (создавать материал) может любой участник группы или staff:
-- проверка используется в триггере вставки и в маршруте POST /group-library.
create or replace function public.medbiohim_group_library_can_upload(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user is not null and (
    public.medbiohim_is_staff(p_user)
    or public.medbiohim_is_active_group_member(p_user, p_group)
  );
$function$;

-- —— RLS ——

alter table public.group_library_materials enable row level security;
alter table public.group_library_material_groups enable row level security;
alter table public.group_library_shares enable row level security;
alter table public.group_library_managers enable row level security;
alter table public.group_library_blocks enable row level security;

drop policy if exists group_library_materials_select on public.group_library_materials;
create policy group_library_materials_select
  on public.group_library_materials for select to authenticated
  using (public.medbiohim_group_library_can_view(id, (select auth.uid())));

drop policy if exists group_library_materials_insert on public.group_library_materials;
create policy group_library_materials_insert
  on public.group_library_materials for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists group_library_materials_update on public.group_library_materials;
create policy group_library_materials_update
  on public.group_library_materials for update to authenticated
  using (public.medbiohim_group_library_can_manage(id, (select auth.uid())))
  with check (public.medbiohim_group_library_can_manage(id, (select auth.uid())));

-- Удаление (мягкое — deleted_at) — только автор, преподаватель, админ.
drop policy if exists group_library_materials_delete on public.group_library_materials;
create policy group_library_materials_delete
  on public.group_library_materials for delete to authenticated
  using (
    owner_id = (select auth.uid())
    or public.medbiohim_is_staff((select auth.uid()))
  );

drop policy if exists group_library_material_groups_select on public.group_library_material_groups;
create policy group_library_material_groups_select
  on public.group_library_material_groups for select to authenticated
  using (public.medbiohim_group_library_can_view(material_id, (select auth.uid())));

drop policy if exists group_library_material_groups_insert on public.group_library_material_groups;
create policy group_library_material_groups_insert
  on public.group_library_material_groups for insert to authenticated
  with check (
    public.medbiohim_group_library_can_manage(material_id, (select auth.uid()))
    and public.medbiohim_group_library_can_upload(group_id, (select auth.uid()))
  );

drop policy if exists group_library_material_groups_delete on public.group_library_material_groups;
create policy group_library_material_groups_delete
  on public.group_library_material_groups for delete to authenticated
  using (public.medbiohim_group_library_can_manage(material_id, (select auth.uid())));

drop policy if exists group_library_shares_select on public.group_library_shares;
create policy group_library_shares_select
  on public.group_library_shares for select to authenticated
  using (
    recipient_id = (select auth.uid())
    or public.medbiohim_group_library_can_manage(material_id, (select auth.uid()))
  );

drop policy if exists group_library_shares_insert on public.group_library_shares;
create policy group_library_shares_insert
  on public.group_library_shares for insert to authenticated
  with check (public.medbiohim_group_library_can_manage(material_id, (select auth.uid())));

drop policy if exists group_library_shares_delete on public.group_library_shares;
create policy group_library_shares_delete
  on public.group_library_shares for delete to authenticated
  using (public.medbiohim_group_library_can_manage(material_id, (select auth.uid())));

drop policy if exists group_library_managers_select on public.group_library_managers;
create policy group_library_managers_select
  on public.group_library_managers for select to authenticated
  using (public.medbiohim_group_library_can_view(material_id, (select auth.uid())));

drop policy if exists group_library_managers_write on public.group_library_managers;
create policy group_library_managers_write
  on public.group_library_managers for all to authenticated
  using (public.medbiohim_group_library_can_manage_access(material_id, (select auth.uid())))
  with check (public.medbiohim_group_library_can_manage_access(material_id, (select auth.uid())));

drop policy if exists group_library_blocks_select on public.group_library_blocks;
create policy group_library_blocks_select
  on public.group_library_blocks for select to authenticated
  using (public.medbiohim_group_library_can_manage_access(material_id, (select auth.uid())));

drop policy if exists group_library_blocks_write on public.group_library_blocks;
create policy group_library_blocks_write
  on public.group_library_blocks for all to authenticated
  using (public.medbiohim_group_library_can_manage_access(material_id, (select auth.uid())))
  with check (public.medbiohim_group_library_can_manage_access(material_id, (select auth.uid())));

grant select, insert, update, delete on public.group_library_materials to authenticated;
grant select, insert, update, delete on public.group_library_material_groups to authenticated;
grant select, insert, update, delete on public.group_library_shares to authenticated;
grant select, insert, update, delete on public.group_library_managers to authenticated;
grant select, insert, update, delete on public.group_library_blocks to authenticated;
grant execute on function public.medbiohim_group_library_can_view(uuid, uuid) to authenticated;
grant execute on function public.medbiohim_group_library_can_manage(uuid, uuid) to authenticated;
grant execute on function public.medbiohim_group_library_can_manage_access(uuid, uuid) to authenticated;
grant execute on function public.medbiohim_group_library_can_upload(uuid, uuid) to authenticated;
