-- P-132 / волна 6: эталон не должен читаться из `diagnosticum_attempts.feedback`
-- клиентским токеном.
--
-- Контекст. Код давно не пишет разбор в `feedback` для `mode='exam'` (там только
-- `{score, parts_correct}`), но колонка осталась в грантах, а в старых строках
-- лежит `{parts, guide_key, text}`. Пока `authenticated` имеет SELECT на колонку,
-- студент читает разбор своих попыток через PostgREST напрямую (RLS пускает
-- только свои строки — этого достаточно, чтобы увидеть эталон).
--
-- Что делает миграция:
--   1. сохраняет копию старых `feedback` для разбора (backup-таблица);
--   2. вычищает из экзаменационных строк `parts`/`guide_key`/`text`,
--      оставляя только отметки `parts_correct`/`score`;
--   3. отзывает табличный SELECT и выдаёт колонки без `feedback`.
--
-- Серверный код от этого не зависит: `loadAttempt()` читает попытку
-- service-клиентом (см. `workers/api/src/routes/diagnosticum/shared.ts`), поэтому
-- разбор учебных попыток и повторная доставка ответа продолжают работать.
--
-- Аддитивная и обратимая: данные не удаляются (backup), гранты можно вернуть.
-- Применять только с разрешения владельца и после проверки на копии БД.

begin;

-- 1. Резервная копия: только строки, где в feedback есть что скрывать.
create table if not exists public.diagnosticum_feedback_backup_20261205 as
select id, user_id, mode, feedback, now() as backed_up_at
from public.diagnosticum_attempts
where feedback is not null
  and jsonb_typeof(feedback) = 'object'
  and (feedback ? 'parts' or feedback ? 'guide_key' or feedback ? 'text');

-- 2. Убираем разбор из экзаменационных строк, сохраняя отметки по частям.
update public.diagnosticum_attempts
set feedback = feedback - 'parts' - 'guide_key' - 'text'
where mode = 'exam'
  and feedback is not null
  and jsonb_typeof(feedback) = 'object'
  and (feedback ? 'parts' or feedback ? 'guide_key' or feedback ? 'text');

-- 3. Гранты: табличный SELECT отзываем, колонки выдаём поимённо, без feedback.
revoke select on public.diagnosticum_attempts from authenticated;
revoke select on public.diagnosticum_attempts from anon;

grant select (
  id, user_id, mode, section, guide_key, card_id, question,
  hints, hints_used, correct, score, created_at, answered_at, session_id
) on public.diagnosticum_attempts to authenticated;

-- Запись остаётся как была: `/diagnosticum/start` создаёт попытку клиентом,
-- а проверка ответа пишет service-ролью.
grant insert on public.diagnosticum_attempts to authenticated;

commit;

-- Проверка после применения (вручную, под service-ролью):
--   select grantee, column_name
--     from information_schema.column_privileges
--    where table_name = 'diagnosticum_attempts' and privilege_type = 'SELECT';
--   -- в списке не должно быть feedback
--
-- Откат (если понадобится вернуть прежнее поведение):
--   grant select on public.diagnosticum_attempts to authenticated;
--   -- и восстановить строки из public.diagnosticum_feedback_backup_20261205
