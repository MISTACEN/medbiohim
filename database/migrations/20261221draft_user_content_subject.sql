-- OS-CAT-04 (21.12.2026): пользовательский контент → предмет / позиция плана (subject_id).
--
-- ЧЕРНОВИК. Не применён. Применять после ревью координатором.
--
-- Что уже есть в проде:
--   • public.workshop_items.subject_id uuid → subjects(id) — есть (20261031_workshop_and_governance.sql);
--   • site_content:lectures / site_content:user_questions — предмет лежит в JSON payload.items
--     (subject_slug; subject_id пишет API, DDL не нужен).
-- Чего нет:
--   • public.card_packs.subject_id — только subject_slug;
--   • public.own_quizzes.subject_id — нет вовсе.
-- Прод-проверка information_schema.columns (21.12.2026): card_packs.subject_id и
-- own_quizzes.subject_id отсутствуют, workshop_items.subject_id присутствует.
--
-- ВАЖНО: API (workers/api) уже пишет/читает subject_id в card_packs и own_quizzes,
-- поэтому миграцию нужно применить ДО деплоя воркера с этим кодом.

-- ── 1. card_packs ──────────────────────────────────────────────────────────
alter table public.card_packs
  add column if not exists subject_id uuid references public.subjects(id) on delete set null;

create index if not exists card_packs_subject_id_idx
  on public.card_packs(subject_id) where subject_id is not null;

-- Бэкфилл из слага: только когда активный subject со слагом ровно один
-- (дубли слагов не угадываем).
update public.card_packs cp
set subject_id = s.id
from public.subjects s
where cp.subject_id is null
  and cp.subject_slug is not null
  and s.slug = cp.subject_slug
  and s.is_active = true
  and (select count(*) from public.subjects s2
       where s2.slug = cp.subject_slug and s2.is_active = true) = 1;

-- ── 2. own_quizzes ─────────────────────────────────────────────────────────
alter table public.own_quizzes
  add column if not exists subject_id uuid references public.subjects(id) on delete set null;

create index if not exists own_quizzes_subject_id_idx
  on public.own_quizzes(subject_id) where subject_id is not null;

-- Бэкфилл не нужен: колонки-слага у own_quizzes нет, старых строк с предметом нет
-- (прод: own_quizzes пустая).

-- ── 3. site_content:lectures / :user_questions (JSON payload.items) ────────
-- DDL не требуется. Опциональный бэкфилл subject_id по subject_slug из payload:
-- выполнять отдельно и после проверки; условия те же — ровно один активный subject.
--
-- update public.site_content sc
-- set payload = jsonb_set(sc.payload, '{items}', coalesce((
--   select jsonb_agg(
--     case
--       when (item->>'subject_id') is null
--        and (item->>'subject_slug') is not null
--        and (select count(*) from public.subjects s
--             where s.slug = item->>'subject_slug' and s.is_active = true) = 1
--       then item || jsonb_build_object('subject_id', (
--         select s.id::text from public.subjects s
--         where s.slug = item->>'subject_slug' and s.is_active = true limit 1))
--       else item
--     end)
--   from jsonb_array_elements(sc.payload->'items') item
-- ), '[]'::jsonb), true),
--   updated_at = now()
-- where sc.key in ('lectures', 'user_questions')
--   and jsonb_typeof(sc.payload->'items') = 'array';
