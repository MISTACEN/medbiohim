-- =============================================================================
-- CHEM-BOOK-312-BADANS / pack-305 (волна 39, 24.12.2026): банк книги 3.12 —
-- ответы 42 и 47 не соответствуют вопросу (ключ книги перевёрнут относительно
-- текстовых вариантов).
--   * portal_mc:chem-book-3-12:42 — «витамин PP» → было «изониазид» (вариант b),
--     должно быть «никотинамид» (вариант a: амид никотиновой кислоты = витамин PP,
--     входит в НАД/НАДФ);
--   * portal_mc:chem-book-3-12:47 — «лактим-лактамная и кето-енольная таутомерия» →
--     было «этанол» (вариант c), должно быть «урацил» (вариант a: пиримидиновое
--     основание, лактам/лактим-таутомерия).
-- Источник: pack-303 (нашёл расхождение), сверка координатора по тексту лекции
-- курса (никотинамид = витамин PP; урацил таутомерен) и близнецам в
-- seeds/content/portals/mc-chemistry-organic-part2-geterocikly.json
-- (chemistry-or-42/47 — те же тексты, исправлены в том же коммите).
-- Ключ otvety.md (42→2, 47→3) относится к нумерации вариантов-картинок скана,
-- в банке варианты текстовые из другого набора — порядок не совпадает.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. В конце rollback; — заменить на commit.
-- Идемпотентность: guard по id + source_key + answer (старое значение).
-- =============================================================================

begin;

-- PREFLIGHT: ожидается 2 строки с answer «изониазид»/«этанол»
select source_key, answer, left(text, 60) as text_head
  from public.questions
 where source_key in ('portal_mc:chem-book-3-12:42', 'portal_mc:chem-book-3-12:47')
 order by source_key;

-- 1/2: 42 — ответ и флаг correct
update public.questions
   set answer = 'никотинамид',
       options = '[{"id": "a", "label": "никотинамид", "correct": true}, {"id": "b", "label": "изониазид", "correct": false}, {"id": "c", "label": "пиридоксин", "correct": false}, {"id": "d", "label": "тиамин", "correct": false}, {"id": "e", "label": "рибофлавин", "correct": false}]'::jsonb
 where source_key = 'portal_mc:chem-book-3-12:42'
   and answer = 'изониазид';

-- 2/2: 47 — ответ и флаг correct
update public.questions
   set answer = 'урацил',
       options = '[{"id": "a", "label": "урацил", "correct": true}, {"id": "b", "label": "ацетон", "correct": false}, {"id": "c", "label": "этанол", "correct": false}, {"id": "d", "label": "уксусная кислота", "correct": false}, {"id": "e", "label": "молочная кислота", "correct": false}]'::jsonb
 where source_key = 'portal_mc:chem-book-3-12:47'
   and answer = 'этанол';

-- POSTFLIGHT: ожидается 2 строки с новыми answer и ровно одним флагом correct
select source_key,
       answer,
       (select count(*) from jsonb_array_elements(options) o where (o->>'correct')::boolean) as n_correct,
       (select string_agg(o->>'label', ', ') from jsonb_array_elements(options) o where (o->>'correct')::boolean) as correct_label
  from public.questions
 where source_key in ('portal_mc:chem-book-3-12:42', 'portal_mc:chem-book-3-12:47')
 order by source_key;

rollback;
