-- ПРОЕКТ ДАННЫХ: Физика и Математика
-- Ждёт решения владельца
-- Доноры:
-- 1. 108 ч / 3 з.е. / зачёт
-- 2. 180 ч / 5 з.е. / экзамен

-- Скрипт для создания записей в public.subject_gradebook_entries
-- ROLLBACK: Сначала SELECT, потом INSERT с проверкой

BEGIN;

-- 1. Найти subject_id для 'physics' и 'math'
-- SELECT id FROM public.subjects WHERE slug IN ('physics', 'math');

-- 2. Вставка данных (пример)
-- INSERT INTO public.subject_gradebook_entries (subject_id, display_name, hours, credits, control_form, source_file, source_note)
-- VALUES
-- ('[PHYSICS_ID]', 'Физика (ПРОЕКТ)', 180, 5, 'экзамен', 'project_data_20261220.json', 'ПРОЕКТ, ждёт утверждения'),
-- ('[MATH_ID]', 'Математика (ПРОЕКТ)', 108, 3, 'зачёт', 'project_data_20261220.json', 'ПРОЕКТ, ждёт утверждения');

-- ROLLBACK;
COMMIT;
