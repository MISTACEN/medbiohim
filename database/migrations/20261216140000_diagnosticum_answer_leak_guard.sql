-- P-132 / Пак 1: утечка эталона диагностикума через прямые PostgREST-гранты.
--
-- Контекст (проверено на живой БД 2026-12-16):
--   1. Резервная таблица `diagnosticum_feedback_backup_20261205`, созданная
--      миграцией 20261205_diagnosticum_feedback_grant.sql, осталась БЕЗ RLS и с
--      полными правами `anon`/`authenticated`. Запрос анонимным ключом
--      `GET /rest/v1/diagnosticum_feedback_backup_20261205?select=*` вернул 200
--      и старые эталоны (`parts`, `guide_key`, `explanation`).
--   2. У `authenticated` оставался SELECT на колонки `diagnosticum_attempts`:
--      `guide_key`, `card_id`, `question` (внутри `image_card_id`), `correct`.
--      Во время экзаменационной серии студент мог прочитать свою строку
--      напрямую и узнать препарат до ответа.
--   3. `authenticated` имел INSERT на все колонки попытки, включая `correct`,
--      `score`, `feedback`, `hints` — можно было вписать себе балл.
--   4. У `diagnosticum_sessions` оставались REFERENCES/TRIGGER/TRUNCATE от
--      дефолтных грантов Supabase.
--
-- Что делает миграция: закрывает резервную таблицу, оставляет у пользователя
-- только безопасные колонки чтения и минимальный набор колонок для старта
-- попытки. Серверные маршруты читают/пишут попытки service-клиентом, поэтому
-- им эти гранты не нужны.
--
-- ФАЙЛ НЕ ПРИМЕНЁН (правило кампании). Применять после деплоя правки
-- `/diagnosticum/mistakes` (service-клиент + фильтр user_id) и
-- `/diagnosticum/stats` (без колонки guide_key).
-- Откат: вернуть гранты из 20261205_diagnosticum_feedback_grant.sql.

begin;

-- 1. Резервная копия P-132 не должна читаться никем, кроме service_role.
alter table public.diagnosticum_feedback_backup_20261205 enable row level security;
revoke all on public.diagnosticum_feedback_backup_20261205 from anon, authenticated;

-- 2. Попытки диагностикума: чтение без эталона, запись без полей результата.
revoke all on public.diagnosticum_attempts from anon;
revoke select, insert, update, delete, truncate, references, trigger
  on public.diagnosticum_attempts from authenticated;

grant select (
  id, user_id, mode, section, hints, hints_used, correct, score,
  created_at, answered_at, session_id
) on public.diagnosticum_attempts to authenticated;

-- Старт попытки из браузера (`/diagnosticum/start`, `labels-start`).
grant insert (
  user_id, mode, section, guide_key, card_id, question, answers, session_id
) on public.diagnosticum_attempts to authenticated;

-- 3. Сессии: пользователю остаётся только чтение своих строк (RLS).
revoke insert, update, delete, truncate, references, trigger
  on public.diagnosticum_sessions from anon, authenticated;
grant select on public.diagnosticum_sessions to authenticated;

commit;

-- Проверка после применения (read-only):
--   select grantee, privilege_type, column_name
--     from information_schema.column_privileges
--    where table_name = 'diagnosticum_attempts'
--      and grantee in ('anon', 'authenticated')
--      and privilege_type = 'SELECT'
--    order by column_name;
--   -- не должно быть card_id, guide_key, question, answers, feedback
--
--   -- под студентом (anon-ключ) резервная таблица должна отвечать 401/403:
--   -- GET /rest/v1/diagnosticum_feedback_backup_20261205?select=id&limit=1
