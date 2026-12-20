-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-109 / волна 13, 2026-12-20)
-- У-022: эталоны по предметам без полного покрытия
-- (физика 7/119, математика 0/71, история 50/85, биология 114/180,
--  неорганика 1/161 — счётчики банковых JSON / public.content_collection_items).
-- Отчёт: docs/SUBJECT-ANSWERS-GAP-2026-12-20.md
-- Прод-БД: только SELECT (снимок 2026-12-20, DB_URL из .env.local);
-- ничего не применялось и не записывалось.
--
-- ЧТО ДЕЛАЕТ (4 блока, 164 строки, всё guarded по пустому answer):
--   1) ticket-bank:history  — 47 из 50 пустых строк (источник «history-t-*»);
--   2) ticket-bank:biology  — 114 из 114 пустых строк;
--   3) exam_questions       — 3 строки: 2 biology + 1 history
--      (biology: «Уровни организации живого…», «Гаструляция…»;
--       history: «Эпоха дворцовых переворотов (1725-1762).»);
--   В public.questions по этим 5 предметам пустых эталонов НЕ осталось после
--   прошлых заливок: физика 7/119, история 3/85, неорганика 1/161 — эти 11
--   тем без источника (см. отчёт), поэтому блоков UPDATE для questions нет.
--
-- ОТКУДА ТЕКСТ: public.questions этого же прода по точному ключу
-- source_key = 'legacy_qbs:<slug>:<item_key>' (1:1, id вопроса = item_key
-- банка); для history дополнительно сверено: 47/47 ответов дословно лежат в
-- data/content-raw/history-slides-2026-12-09.json; для biology формулировки
-- 114/114 совпадают с data/biology/exam-questions-2026-12-09.json (≥ 0.94,
-- медиана 1.0; ответы там другой редакции, поэтому берётся текст questions).
-- Те же 161 ответ вшиты в public/content/portals/ticket-banks/{history,biology}.json
-- и пересобран public/content/knowledge (тот же pack-109).
--
-- ЧЕГО ЗДЕСЬ НЕТ (источника нет, см. отчёт §4): 7 физики + 3 истории +
-- 1 неорганики = 11 тем (в exam_questions они же ещё 11 строк).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции; в конце
-- файла стоит `rollback;` — заменить на `commit;` только если postflight
-- совпал с ожидаемым: ticket-bank:history 50 -> 3, ticket-bank:biology 114 -> 0,
-- exam_questions без эталона physics 7, history 4 -> 3, biology 2 -> 0,
-- inorganic 1.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select). Снимок 2026-12-20:
--    physics 119/7, math 71/0, history 85/50, biology 180/114, inorganic 161/1.
-- -----------------------------------------------------------------------------
select collection_key,
       count(*)::int                                                   as total,
       count(*) filter (where btrim(coalesce(data->>'answer','')) = '')::int as empty
  from public.content_collection_items
 where collection_key in ('ticket-bank:physics','ticket-bank:math','ticket-bank:history',
                          'ticket-bank:biology','ticket-bank:inorganic_chemistry')
 group by 1
 order by 1;

-- -----------------------------------------------------------------------------
-- 1. ticket-bank:history — 47 строк (из 50 пустых; 3 без источника остаются).
--    Ключ: q.source_key = 'legacy_qbs:history:' || ci.item_key.
-- -----------------------------------------------------------------------------
update public.content_collection_items ci
   set data = jsonb_set(ci.data, '{answer}', to_jsonb(btrim(q.answer)), true),
       updated_at = now()
  from public.questions q
  join public.subjects s on s.id = q.subject_id
 where ci.collection_key = 'ticket-bank:history'
   and s.slug = 'history'
   and q.source_key = 'legacy_qbs:history:' || ci.item_key
   and btrim(coalesce(ci.data->>'answer','')) = ''
   and btrim(coalesce(q.answer,'')) <> '';
-- ожидается 47

-- -----------------------------------------------------------------------------
-- 2. ticket-bank:biology — 114 строк (все пустые строки банка).
--    Ключ: q.source_key = 'legacy_qbs:biology:' || ci.item_key.
-- -----------------------------------------------------------------------------
update public.content_collection_items ci
   set data = jsonb_set(ci.data, '{answer}', to_jsonb(btrim(q.answer)), true),
       updated_at = now()
  from public.questions q
  join public.subjects s on s.id = q.subject_id
 where ci.collection_key = 'ticket-bank:biology'
   and s.slug = 'biology'
   and q.source_key = 'legacy_qbs:biology:' || ci.item_key
   and btrim(coalesce(ci.data->>'answer','')) = ''
   and btrim(coalesce(q.answer,'')) <> '';
-- ожидается 114

-- -----------------------------------------------------------------------------
-- 3. exam_questions — 3 строки (билеты с пустым эталоном, у которых тот же
--    вопрос уже с эталоном в public.questions; тексты совпадают дословно):
--      biology  8f292438-9e07-f44d-9223-06233af4603b «Уровни организации живого…»
--      biology  b560e752-7f12-8a25-ca80-a3887e5ad54f «Гаструляция…»
--      history  ec0790e7-44a8-caab-f568-a70d59fdb5fa «Эпоха дворцовых переворотов (1725-1762).»
-- -----------------------------------------------------------------------------
update public.exam_questions e
   set answer = q.answer,
       updated_at = now()
  from public.questions q
  join public.subjects s on s.id = q.subject_id
 where s.slug = e.subject_slug
   and e.subject_slug in ('biology','history')
   and btrim(coalesce(e.answer,'')) = ''
   and e.text = q.text
   and q.source_key in ('legacy_qbs:biology:biology-47f9125d81',
                        'legacy_qbs:biology:biology-29d761614f',
                        'legacy_qbs:history:history-t-9fbb29b030')
   and btrim(coalesce(q.answer,'')) <> '';
-- ожидается 3

-- -----------------------------------------------------------------------------
-- 4. POSTFLIGHT (select): ожидается
--    ticket-bank: history 3, biology 0, physics 7, inorganic 1, math 0;
--    exam_questions без эталона: physics 7, history 3, biology 0, inorganic 1.
-- -----------------------------------------------------------------------------
select collection_key,
       count(*)::int                                                   as total,
       count(*) filter (where btrim(coalesce(data->>'answer','')) = '')::int as empty
  from public.content_collection_items
 where collection_key in ('ticket-bank:physics','ticket-bank:math','ticket-bank:history',
                          'ticket-bank:biology','ticket-bank:inorganic_chemistry')
 group by 1
 order by 1;

select subject_slug,
       count(*)::int                                                   as total,
       count(*) filter (where btrim(coalesce(answer,'')) = '')::int      as empty
  from public.exam_questions
 where subject_slug in ('physics','math','history','biology','inorganic_chemistry','математический_анализ')
 group by 1
 order by 1;

rollback;
