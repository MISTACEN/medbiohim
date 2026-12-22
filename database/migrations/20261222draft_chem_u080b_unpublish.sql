-- =============================================================================
-- У-080b / pack-281 (волна 32, 2026-12-22): Химия dvgmu-2016-p1-3.1:48 и 3.1:49
-- снять с публикации (архив), как 3.1:50 (archived 2026-12-13).
-- Причина: ключ ответа — только рисунок (проекция Ньюмена, стр. 115 скана);
-- текстового эталона нет, прикреплять рисунок к вопросу нельзя (раскрывает ответ).
-- explanation у обеих строк уже совпадает с 3.1:50 (установлен ранее) — не меняем.
-- Файл идемпотентен: guard is_published = true and archived_at is null.
-- Применение: 2 UPDATE (rowCount 1/1), в конце rollback; → commit; после ревью.
-- =============================================================================

begin;

-- preflight
select id, source_key, is_published, archived_at, answer_status
  from public.questions
 where source_key in ('dvgmu-2016-p1-3.1:48', 'dvgmu-2016-p1-3.1:49')
 order by source_key;

-- 1/2: 3.1:48 — проекционная формула скошенной конформации бутана
update public.questions
   set is_published = false,
       archived_at = now()
 where id = '2c331a8b-909c-47ac-acf7-e6592f3d6cc1'::uuid
   and source_key = 'dvgmu-2016-p1-3.1:48'
   and is_published = true
   and archived_at is null
   and btrim(coalesce(answer, '')) like 'проекция Ньюмена%';

-- 2/2: 3.1:49 — проекционная формула заторможенной конформации бутана
update public.questions
   set is_published = false,
       archived_at = now()
 where id = '06ba230a-15f4-48e6-9165-72bf9c22b05b'::uuid
   and source_key = 'dvgmu-2016-p1-3.1:49'
   and is_published = true
   and archived_at is null
   and btrim(coalesce(answer, '')) like 'проекция Ньюмена%';

-- postflight (в транзакции)
select source_key, is_published, archived_at is not null as archived
  from public.questions
 where source_key in ('dvgmu-2016-p1-3.1:48', 'dvgmu-2016-p1-3.1:49')
 order by source_key;

select count(*)::int as published_in_test_3_1 from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  join public.questions q on q.id = tq.question_id
 where q.source_key in ('dvgmu-2016-p1-3.1:48', 'dvgmu-2016-p1-3.1:49')
   and q.is_published = true;

rollback;
