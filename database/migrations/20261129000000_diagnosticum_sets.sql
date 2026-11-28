-- Наборы диагностикума: «Первая диагностика» и другие списки позиций.
--
-- Зачем: сейчас набор зашит в `workers/api/src/routes/diagnosticum/sets.ts`,
-- поэтому любое изменение состава (добавить препарат, поменять порядок) требует
-- правки кода и деплоя. Таблица переносит состав в базу: админка сможет править
-- набор, а API — читать его с фолбэком на код.
--
-- Чтение: `select` разрешён authenticated, чтобы обзор диагностикума показывал
-- раздел без service-ключа. Запись: только service-role — политик insert/update
-- для пользователей нет, поэтому браузер не может переписать набор.

begin;

create table if not exists public.diagnosticum_sets (
  id text primary key,
  title text not null,
  items jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

alter table public.diagnosticum_sets enable row level security;

drop policy if exists diagnosticum_sets_read on public.diagnosticum_sets;
create policy diagnosticum_sets_read on public.diagnosticum_sets
  for select to authenticated using (true);

grant select on public.diagnosticum_sets to authenticated;
grant select, insert, update, delete on public.diagnosticum_sets to service_role;

-- Сид текущего набора: 19 позиций из концепции §8, порядок как в sets.ts.
insert into public.diagnosticum_sets (id, title, items)
values (
  'first',
  'Первая диагностика',
  '[
    {"exam": "1.1", "key": "cytology-fat-inclusions"},
    {"exam": "1.2", "key": "cytology-mitosis"},
    {"exam": "2.1", "key": "embryology-sperm"},
    {"exam": "2.2", "key": "embryology-egg"},
    {"exam": "2.3", "key": "embryology-axial-organs"},
    {"exam": "3.1", "key": "epithelium-columnar-intestine"},
    {"exam": "3.2", "key": "epithelium-ciliated-trachea"},
    {"exam": "3.3", "key": "epithelium-nonkeratinized-cornea"},
    {"exam": "3.4", "key": "epithelium-transitional-bladder"},
    {"exam": "4.1", "key": "ct-blood-smear"},
    {"exam": "4.2", "key": "ct-tendon"},
    {"exam": "4.3", "key": "ct-hyaline-cartilage"},
    {"exam": "4.4", "key": "ct-elastic-cartilage"},
    {"exam": "5.1", "key": "bone-tubular"},
    {"exam": "5.2", "key": "bone-development"},
    {"exam": "5.3", "key": "muscle-striated"},
    {"exam": "6.1", "key": "nerve-myelin"},
    {"exam": "6.2", "key": "nerve-astrocytes"},
    {"exam": "6.3", "key": "nerve-pacinian"}
  ]'::jsonb
)
on conflict (id) do nothing;

commit;
