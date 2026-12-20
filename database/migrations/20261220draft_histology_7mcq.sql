-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-128b / волна 13, 2026-12-20)
-- У-031: гистология — остаток 7 mcq без эталона (тип mcq, answer пуст).
-- Отчёт: docs/HISTOLOGY-7-MCQ-2026-12-20.md
-- Прод-БД: только SELECT (снимок 2026-12-20, DB_URL из .env.local); файл НЕ применялся.
--
-- ЧТО ДЕЛАЕТ: заполняет эталон 6 из 7 строк (формат — как у 17 строк,
-- закрытых 2026-12-05: answer = текст верного варианта, answer_status='known').
-- Источник истины для контента — public/content/histology/citologiya-embriologiya.json
-- (банк «Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)»).
-- Эталоны восстановлены по сетевым дублям того же федерального банка
-- (studfile.net/preview/11738472/page:7 — «Гистология, эмбриология, цитология»,
-- 0220–0239; studfile.net/preview/9503828/page:6; studfile.net/preview/9016325);
-- для № 238 дополнительно локальный скан: Быков, «Гистология для стоматологов»,
-- с. 151 (OCR + проверка скана): глоточная перепонка «примерно на 26-27-е сутки».
-- Номера банка: 1/0231, 2/0232, 6/0236, 8/0238, 9/0239, 10/0240.
--
-- ЧЕГО ЗДЕСЬ НЕТ: № 20 / 0250 «Для почки новорожденного характерно:» (id
-- 4f46faab-943c-4933-854d-26e80dafc33c). Сетевые дубли дают расходящиеся ключи:
--   studfile 11738472/page:7 (0239) → «1) а, б, г, д» (т.е. 1,2,4,5 — с «поверхностными»);
--   pmedpharm.ru ФОС «всё, кроме: правильный ответ 4» → 4 («поверхностные») неверно,
--   т.е. 1,2,3 (с «глубокими»). Биологически вернее «глубокие», но ключи
--   источников противоречат друг другу — строка оставлена пустой (см. отчёт).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции; в конце
--   `rollback;` — заменить на `commit;` только если postflight совпал:
--   было 7 mcq без эталона (все is_published=false), станет 1 (0250).
-- =============================================================================

begin;

-- 0. PREFLIGHT (select)
select count(*) filter (where type = 'mcq' and (answer is null or btrim(answer) = ''))::int as mcq_no_answer,
       count(*) filter (where type = 'mcq' and (answer is null or btrim(answer) = '') and is_published)::int as mcq_no_answer_published
  from public.questions
 where subject_id = '977d78ca-7a58-4b0a-9e93-29d8e03f6946';

-- 1. № 1 / 0231 «Миелинизация нервных волокон пирамидного пути…» → 4) 12 месяцев
update public.questions
   set answer = '12 месяцев',
       answer_status = 'known'
 where id = 'b06f1e1a-1397-47b0-b691-4ad3e6dd0708'::uuid
   and (answer is null or btrim(answer) = '');

-- 2. № 2 / 0232 «Первичные сосуды, образующиеся… в желточном мешке…» → 3) капилляры
update public.questions
   set answer = 'капилляры',
       answer_status = 'known'
 where id = '9c2ec87f-1859-44ef-9d94-d16ded1ebbaa'::uuid
   and (answer is null or btrim(answer) = '');

-- 6. № 6 / 0236 «Активное формирование альвеол внутриутробно идет на…» → 3) 6 – 7 месяце
update public.questions
   set answer = '6 – 7 месяце',
       answer_status = 'known'
 where id = '4698f22b-fa8a-42c8-babb-d79755bc3ebf'::uuid
   and (answer is null or btrim(answer) = '');

-- 8. № 8 / 0238 «Ротовая бухта соединяется с полостью первичной кишки…» → 1) 3 недель
update public.questions
   set answer = '3 недель',
       answer_status = 'known'
 where id = 'dbe16b47-660c-4d04-97fb-f4f5e8fb364c'::uuid
   and (answer is null or btrim(answer) = '');

-- 9. № 9 / 0239 «Анальная бухта соединяется с полостью первичной кишки…» → 2) 3 месяца
update public.questions
   set answer = '3 месяца',
       answer_status = 'known'
 where id = '24c86d8b-0ddd-44eb-891f-be0ffb339b09'::uuid
   and (answer is null or btrim(answer) = '');

-- 10. № 10 / 0240 «Эмбриональная физиологическая грыжа пупочного канатика…» → 2) 3 месяцам внутриутробной жизни
update public.questions
   set answer = '3 месяцам внутриутробной жизни',
       answer_status = 'known'
 where id = '688f6750-1856-44fb-ae6a-58770f6ddff9'::uuid
   and (answer is null or btrim(answer) = '');

-- 0b. POSTFLIGHT (select): ожидается mcq_no_answer = 1 (остаётся 4f46faab… / 0250),
--     mcq_no_answer_published = 0
select count(*) filter (where type = 'mcq' and (answer is null or btrim(answer) = ''))::int as mcq_no_answer_after,
       count(*) filter (where type = 'mcq' and (answer is null or btrim(answer) = '') and is_published)::int as mcq_no_answer_published_after
  from public.questions
 where subject_id = '977d78ca-7a58-4b0a-9e93-29d8e03f6946';

rollback;
