-- 20261217 · У-270: один активный слаг предмета (страховка от дублей строк `subjects`).
--
-- ЧЕРНОВИК. Ничего не применять без ревью maintainer'а и бэкапа `subjects`:
-- миграция не проверялась на живой БД. Удаление/слияние строк не делается —
-- только запрет появления НОВЫХ активных дублей одного слага.
--
-- Что проверено read-only SELECT'ом 2026-12-17:
--   select slug, count(*) from subjects group by 1 having count(*) > 1;
--   -> дублей слагов нет; у `chemistry_organic_physical` ровно ОДНА строка
--      (is_active = true), остальные 97 «пустых» строк имеют slug = null и
--      is_active = false — они под индекс не попадают (slug is not null).
--   Резолв слага в SRS (`workers/api/src/routes/srs/01-summary.ts`) теперь
--   фильтрует `.eq("is_active", true)` — см. У-270.
--
-- Если индекс уже есть под другим именем — шаг 1 можно пропустить.
-- Откат: drop index if exists public.subjects_one_active_per_slug;

-- 1. Страховка: один активный слаг = одна строка.
create unique index if not exists subjects_one_active_per_slug
  on public.subjects (slug)
  where is_active and slug is not null;

-- 2. Контроль после применения (только чтение, безопасно запускать вручную):
-- select slug, count(*)::int as active_rows
--   from public.subjects
--  where is_active and slug is not null
--  group by 1
-- having count(*) > 1;
-- Ожидаемо: 0 строк.
