-- 20261223draft_question_answers_minor.sql
-- Q-OTHER-MISSING (pack-291, волна 33, 23.12.2026): 12 вопросов мелких предметов без эталона
-- Физика 7 / история 3 / неорганика 1 / БАВ 1 — БД не применять, только чтение и черновик.
-- Принято 0 вопросов: ни один источник не даёт готового эталона (см. docs/QUESTION-ANSWERS-MINOR-2026-12-23.md).
-- Проверено: 11 из 12 — ровно те пункты, у которых в билетных банках пуст answer
-- (physics 7 из 119, history 3 из 85, inorganic_chemistry 1 из 161); 12-й — E2E-фикстура БАВ
-- (is_published=false), её по инвентарю 2026-12-05 снимают с публикации и не заполняют.
--
-- Выборка (scratch/cycle33/questions-empty.json, answer_status='missing'):
--   физика 95a82e82-42a7-4bdb-8694-9dddd0d7b4c1: 7 вопросов
--   история a8fb6e4f-cdc4-45a5-842f-41d5c71bcc9e: 3 вопроса
--   неорганика 11dd4339-8328-4c9c-b70f-f5818356ef4b: 1 вопрос
--   БАВ 247950dd-0024-4e5b-9670-10a8c5304527: 1 вопрос (E2E-фикстура, с публикации снят)
--
-- Если какой-то из вердиктов будет пересмотрен maintainer'ом, добавить
--   UPDATE public.questions SET answer = '...', answer_status = 'known'
--   WHERE id = '...' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';
-- и заменить rollback на commit (в отдельном решении, не в этом черновике).

begin;

rollback;
