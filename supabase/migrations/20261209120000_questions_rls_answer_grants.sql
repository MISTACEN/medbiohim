-- QA-15 (P0): прямой PostgREST читает `answer` под ролью `authenticated`.
--
-- ЧТО ДЕЛАЕТ: отзывает чтение колонки `answer` у `anon` и `authenticated`,
-- оставляя остальные колонки. Студент не может выгрузить эталон запросом
-- `GET /rest/v1/questions?select=answer`.
--
-- ПОЧЕМУ НЕ ЧЕРЕЗ ПОЛИТИКУ: `questions_read` живёт только в прод-дашборде —
-- её нет ни в одной миграции репозитория, поэтому `drop policy questions_read`
-- мог снять не ту политику. А сужение политики до teacher/admin обнуляет
-- студенческие маршруты: они читают `questions` под клиентом пользователя.
--
-- ПОРЯДОК ВЫКАТА (обязательно):
--   1. Деплой Worker, где student-facing чтения вопросов идут сервисным
--      клиентом: `routes/questions.ts`, `tests/03-banks.ts` — уже сделано.
--   2. Довести до сервис-клиента остальные чтения, где `answer` попадает в
--      select под клиентом пользователя:
--        routes/ai/breakdown.ts            (объяснение ИИ)
--        routes/exam-questions.ts          (вопросы к экзамену)
--        routes/search/sources/questions.ts
--        routes/search/sources/tickets.ts
--        routes/srs/01-summary.ts
--        lib/exam-agent.ts
--        routes/admin/questions.ts         (teacher/admin — но грант колоночный)
--        routes/admin-parity/problem-center.ts
--   3. Только после шага 2 применить эту миграцию.
--
-- ПРОВЕРКА ПОСЛЕ: под студентом `GET /rest/v1/questions?select=id,answer&limit=1`
-- → 403/пусто; `/tests`, `?view=bank`, мини-квиз и лекции работают; под
-- teacher/admin разбор и банк работают как раньше.
--
-- ФАЙЛ НЕ ПРИМЕНЁН. Прод-SQL выполняет maintainer после шага 2.

revoke select on public.questions from anon;
revoke select on public.questions from authenticated;

-- Безопасный список колонок: всё, кроме `answer` и `explanation`.
-- `options` остаётся — в нём варианты, эталон лежит отдельной колонкой.
grant select (
  id, subject_id, module_id, topic_id, type, text, options, media, difficulty,
  is_published, created_at, archived_at, source, source_key, source_item_id,
  answer_status, stem, provenance_status, provenance_source, provenance_version,
  provenance_checked_at
) on public.questions to authenticated;
