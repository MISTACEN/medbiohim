-- ============================================================================
-- SQL-черновик исправлений контентных дефектов (химия и физиология)
-- Дата: 2026-12-09
-- ВНИМАНИЕ: Черновик для БД. НЕ выполнять на production без отдельного согласования.
-- ============================================================================

BEGIN;

-- 1. QA-03 / B-272 / У-029 — Физиология, банк крови (q231–q233): восстановление α/β агглютининов
-- Примечание: Для q228, q229, q230, q257 (аглютиногены/резус) требуется уточнение по источнику кафедры.
UPDATE public.questions
SET options = '["АВ", "α, β", "только α", "только β", "отсутствуют"]'::jsonb
WHERE subject_id IN (SELECT id FROM public.subjects WHERE slug = 'physiology')
  AND text LIKE '%В крови I группы агглютинины%';

UPDATE public.questions
SET options = '["АВ", "α", "только α", "только β", "отсутствуют"]'::jsonb
WHERE subject_id IN (SELECT id FROM public.subjects WHERE slug = 'physiology')
  AND text LIKE '%В крови II группы агглютинины%';

UPDATE public.questions
SET options = '["АВ", "β", "только α", "только β", "отсутствуют"]'::jsonb
WHERE subject_id IN (SELECT id FROM public.subjects WHERE slug = 'physiology')
  AND text LIKE '%В крови III группы агглютинины%';

-- 2. QA-10 / B-273 — Исправление обрезанных вариантов и вклеенных заголовков в физ. крови
UPDATE public.questions
SET options = jsonb_set(options, '{3}', '"132-164 г/л"'::jsonb)
WHERE text LIKE '%Гемоглобина в крови мужчин в норме%';

UPDATE public.questions
SET options = jsonb_set(options, '{4}', '"в 0,1 Н растворе HCI"'::jsonb)
WHERE text LIKE '%полный осмотический гемолиз эритроцитов происходит%';

UPDATE public.questions
SET options = jsonb_set(options, '{4}', '"гемолиз эритроцитов в селезенке"'::jsonb)
WHERE text LIKE '%У жителей высокогорных районов наблюдается%';

UPDATE public.questions
SET options = jsonb_set(options, '{1}', '"количество лейкоцитов ниже 4,0 ×10⁹/л"'::jsonb)
WHERE text LIKE '%Лейкопения – это%';

-- 3. QA-04 — Исправление римских цифр V (IY, YII, YIII -> IV, VII, VIII, V)
-- Пример шаблона замены в тексте и вариантах вопросов гемостаза/свёртывания:
UPDATE public.questions
SET text = REPLACE(REPLACE(REPLACE(text, 'IY', 'IV'), 'YII', 'VII'), 'YIII', 'VIII')
WHERE subject_id IN (SELECT id FROM public.subjects WHERE slug = 'physiology');

-- 4. QA-08 — Восстановление надстрочных степеней (10¹², 10⁹)
UPDATE public.questions
SET text = REPLACE(REPLACE(text, 'х1012', '×10¹²'), 'х109', '×10⁹')
WHERE subject_id IN (SELECT id FROM public.subjects WHERE slug = 'physiology');

ROLLBACK; -- Предотвращение автоматического применения транзакции
