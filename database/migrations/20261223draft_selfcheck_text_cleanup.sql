-- =============================================================================
-- SELFCHECK-TEXT-CLEAN / pack-302 (волна 37, 2026-12-23): в 6 вопросах самопроверки
-- физхимии вклеен текст решения «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ…» (методичка Яргаевой).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. В конце файла rollback; — заменить на commit; только
-- после ревью и сверки preflight/postflight. Применяет координатор.
--
-- Найдено: QA pack-299 (`docs/QA-SELF-CHECK-LIVE-2026-12-23.md`, §«Осталось» п. 6);
-- сверено координатором 23.12 (скрипт + SELECT по прод-БД `public.questions`,
-- answer_status='self_check').
--
-- Что делаем (5 строк — обрезка text до собственно вопроса):
--   * portal_mc:physchem-selfcheck-1:PC1-30 (f0332fc1-0f1f-46d2-957a-952c54a5c5b7): 11564 -> 52 знаков;
--   * portal_mc:physchem-selfcheck-2:PC2-15 (5c8b477f-b930-4f38-b957-9c70bebca27f): 14214 -> 104 знаков;
--   * portal_mc:physchem-selfcheck-3:PC3-30 (1f57fa60-4756-4667-9d7c-c673382deaf7): 9548 -> 169 знаков;
--   * portal_mc:physchem-selfcheck-3:PC3-136 (8def7292-7ac5-40a3-8df2-6c1e05367ecf): 26192 -> 289 знаков;
--   * portal_mc:physchem-selfcheck-4:PC4-25 (f15bb85c-2f9a-4ec3-a65c-c39dce6ec775): 2571 -> 123 знаков;
--     отрезано всё, что начиналось с маркера начала решения:
--     «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ» (PC1-30, PC2-15, PC3-30, PC4-25) и
--     «Р е ш е н и е» (PC3-136, разреженный маркер, другого нет).
--     Тексты 1:1 совпадают с обрезанными seeds (`seeds/content/portals/`,
--     mc-physchem-selfcheck-1..4.json) — сгенерированы из них скриптом.
--
-- Что делаем (1 строка — строка-артефакт, не вопрос):
--   * portal_mc:physchem-selfcheck-4:PC4-6#2 (4883dab0-edce-4245-a2e6-d2bce56684d5): text длиной 18509 — сплошной кусок
--     чужого решения («96 4 4 … Для остальных концентраций (табл. 18)…»);
--     в seeds это второй дубль id `PC4-6` (импорт дал ему суффикс `#2`:
--     tools/content/import_mc_tests.mjs:179). Вопросом не является —
--     снимаем с публикации и архивируем (как 20261222draft_chem_u080b_unpublish.sql).
--     Нормальный `portal_mc:physchem-selfcheck-4:PC4-6` (258 знаков) НЕ трогаем.
--
-- Идемпотентность: каждый update — guard по id + source_key + length(text) = старая
-- длина (для артефакта ещё is_published and archived_at is null); повторный прогон
-- даёт 0 строк. Тексты через $q$…$q$ — маркеров $q$ в них нет.
--
-- Rollback-инструкция: файл целиком в begin…rollback, в прод-БД ничего не
-- менялось. Откат применённых изменений вручную: вернуть text из git-версии
-- seeds (git show HEAD:seeds/content/portals/mc-physchem-selfcheck-N.json) тем же
-- update по id, для PC4-6#2 — set is_published = true, archived_at = null.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- PREFLIGHT (только чтение): ожидается 6 строк, len_matches = true у всех;
-- у 5 «текстовых» is_published = true и archived_at is null; у PC4-6#2 —
-- is_published = true, archived_at is null, длина 18509.
-- -----------------------------------------------------------------------------
with expected(source_key, len_old) as (values
  ('portal_mc:physchem-selfcheck-1:PC1-30', 11564),
  ('portal_mc:physchem-selfcheck-2:PC2-15', 14214),
  ('portal_mc:physchem-selfcheck-3:PC3-30', 9548),
  ('portal_mc:physchem-selfcheck-3:PC3-136', 26192),
  ('portal_mc:physchem-selfcheck-4:PC4-25', 2571),
  ('portal_mc:physchem-selfcheck-4:PC4-6#2', 18509)
)
select e.source_key,
       e.len_old,
       length(q.text)                                  as len_now,
       coalesce(length(q.text) = e.len_old, false)     as len_matches,
       q.is_published,
       q.archived_at is not null                       as archived
  from expected e
  left join public.questions q on q.source_key = e.source_key
 order by e.source_key;

-- -----------------------------------------------------------------------------
-- UPDATE 1–5: text = собственно вопрос, без вклеенного решения
-- -----------------------------------------------------------------------------

-- 1/5: PC1-30 — 11564 -> 52 знаков
update public.questions
   set text = $q$Каково практическое значение химического потенциала?$q$
 where id = 'f0332fc1-0f1f-46d2-957a-952c54a5c5b7'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-1:PC1-30'
   and length(text) = 11564;

-- 2/5: PC2-15 — 14214 -> 104 знаков
update public.questions
   set text = $q$Какими экспериментальными методами можно определить константу химического равновесия? Приведите примеры.$q$
 where id = '5c8b477f-b930-4f38-b957-9c70bebca27f'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-2:PC2-15'
   and length(text) = 14214;

-- 3/5: PC3-30 — 9548 -> 169 знаков
update public.questions
   set text = $q$Каковы количественные характеристики экстракции? Как следует проводить экстрагирование, чтобы достигнуть полноты извлечения вещества с определённым объёмом растворителя?$q$
 where id = '1f57fa60-4756-4667-9d7c-c673382deaf7'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-3:PC3-30'
   and length(text) = 9548;

-- 4/5: PC3-136 — 26192 -> 289 знаков
update public.questions
   set text = $q$Определите степень извлечения иода из водного раствора, содержащего в 0,5 л воды 0,2 г иода, 15-тью см3 хлороформа: а) при однократном извлечении (однократной экстракцией) всем объемом 15 см3 хлороформа; б) при трехкратном извлечении (трехкратной экстракцией) порциями по 5 см3 хлороформа.$q$
 where id = '8def7292-7ac5-40a3-8df2-6c1e05367ecf'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-3:PC3-136'
   and length(text) = 26192;

-- 5/5: PC4-25 — 2571 -> 123 знаков
update public.questions
   set text = $q$Что такое электролиз? Каковы количественные законы электролиза? Что называют выходом по току, какие факторы на него влияют?$q$
 where id = 'f15bb85c-2f9a-4ec3-a65c-c39dce6ec775'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-4:PC4-25'
   and length(text) = 2571;

-- -----------------------------------------------------------------------------
-- UPDATE 6: PC4-6#2 — строка-артефакт (решение вместо вопроса): снять с публикации
-- и в архив. Банк самопроверки отбрасывает вопросы с is_published <> true или
-- archived_at is not null (workers/api/src/routes/tests/03-banks.ts:65,208).
-- -----------------------------------------------------------------------------

-- 6/6: PC4-6#2 — 18509 знаков решения, вопросом не является
update public.questions
   set is_published = false,
       archived_at = now()
 where id = '4883dab0-edce-4245-a2e6-d2bce56684d5'::uuid
   and source_key = 'portal_mc:physchem-selfcheck-4:PC4-6#2'
   and is_published = true
   and archived_at is null
   and length(text) = 18509;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT (в транзакции): ожидается у 5 строк len_new = length(q.text),
-- text_md5 = md5_new, is_published = true, archived = false;
-- у PC4-6#2 — is_published = false, archived = true, md5 текста не изменился.
-- -----------------------------------------------------------------------------
with expected(source_key, len_new, md5_new) as (values
  ('portal_mc:physchem-selfcheck-1:PC1-30', 52, '05ae3e202e5697b96f61269f50dab67e'),
  ('portal_mc:physchem-selfcheck-2:PC2-15', 104, 'b38cb22566cd92b8641f6ee66f6ded6e'),
  ('portal_mc:physchem-selfcheck-3:PC3-30', 169, 'f7ab88f5b2eafd0785f77d129ff66239'),
  ('portal_mc:physchem-selfcheck-3:PC3-136', 289, '02801a36cd61a5179b3a6a7683d29b4f'),
  ('portal_mc:physchem-selfcheck-4:PC4-25', 123, '4f0302083fe415188e52fa4ccb222c55'),
  ('portal_mc:physchem-selfcheck-4:PC4-6#2', 18509, 'd737ee36561c6f705e8b170f77fd3816')
)
select e.source_key,
       e.len_new,
       length(q.text)                                  as len_now,
       coalesce(length(q.text) = e.len_new, false)     as len_ok,
       md5(q.text) = e.md5_new                         as md5_ok,
       q.is_published,
       q.archived_at is not null                       as archived
  from expected e
  left join public.questions q on q.source_key = e.source_key
 order by e.source_key;

-- контрольная сумма по банку: опубликованных в самопроверке 4 осталось 25,
-- в самопроверке 1/2/3 — 30/15/31 (как в seeds).
select split_part(source_key, ':', 2) as bank,
       count(*)::int                                   as total,
       count(*) filter (where is_published)::int       as published,
       count(*) filter (where archived_at is not null)::int as archived
  from public.questions
 where source_key like 'portal_mc:physchem-selfcheck-%'
 group by 1
 order by 1;

rollback;
