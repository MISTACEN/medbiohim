-- 20261223draft_question_answers_hist.sql
-- Q-HIST-MISSING (pack-289): черновик эталонов для 165 вопросов гистологии с answer_status='missing'.
-- НЕ ПРИМЕНЯТЬ без ревью: файл оканчивается rollback;.
-- Принято 20 из 165 (источники: seeds/content/histology/citologiya-embriologiya.json,
--   data/anatomy/histology-citologiya-2018-samokontrol-2026-12-10.json, db:questions:histology).
-- Отчёт: docs/QUESTION-ANSWERS-HIST-2026-12-23.md

begin;

-- 9f86df19-2d68-4d5e-baef-dde2a36185ef | seeds/content/histology/citologiya-embriologiya.json · №1 | формулировка та же, twin-вопрос с ответом
UPDATE public.questions SET answer = '70, 130', answer_status = 'known' WHERE id = '9f86df19-2d68-4d5e-baef-dde2a36185ef' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 7b78e5ef-201c-4b04-8fe0-63fbae21a2ff | seeds/content/histology/citologiya-embriologiya.json · №8 | та же формулировка (ед./мн. число)
UPDATE public.questions SET answer = 'гиалуронидаза, трипсин', answer_status = 'known' WHERE id = '7b78e5ef-201c-4b04-8fe0-63fbae21a2ff' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- c184cb24-f8e4-4a10-a5de-cf2d91a02946 | seeds/content/histology/citologiya-embriologiya.json · №7 | та же формулировка
UPDATE public.questions SET answer = 'чехлик, акросома', answer_status = 'known' WHERE id = 'c184cb24-f8e4-4a10-a5de-cf2d91a02946' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- d2b2454c-5a9a-4721-8840-c29561d5dedf | db:questions:histology · 7c78fe43-c7b7-4dec-ad27-d24d2037f2d5 | тот же вопрос с ответом в БД
UPDATE public.questions SET answer = 'Ядро, чехлик, цитоплазму', answer_status = 'known' WHERE id = 'd2b2454c-5a9a-4721-8840-c29561d5dedf' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 94e77b77-1a53-4efb-9b5b-4d289f9304a1 | seeds/content/histology/citologiya-embriologiya.json · №37 | та же формулировка
UPDATE public.questions SET answer = 'склеротом, миотом, дерматом', answer_status = 'known' WHERE id = '94e77b77-1a53-4efb-9b5b-4d289f9304a1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 49094e41-85c8-47f6-acd5-3ad0995ad84b | data/anatomy/histology-citologiya-2018-samokontrol-2026-12-10.json · «Занятие № 7-9», п.1 | та же формулировка; метки (А)/(Б) убраны
UPDATE public.questions SET answer = 'гаплоидный, 23', answer_status = 'known' WHERE id = '49094e41-85c8-47f6-acd5-3ad0995ad84b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 67d68813-bb61-4985-8474-f883c20e57ff | seeds/content/histology/citologiya-embriologiya.json · №36 | та же формулировка
UPDATE public.questions SET answer = 'сомиты, сегментные ножки, спланхнотом', answer_status = 'known' WHERE id = '67d68813-bb61-4985-8474-f883c20e57ff' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- f0f18bf6-3e14-4ec2-b25e-15e125746673 | seeds/content/histology/citologiya-embriologiya.json · №13 | та же формулировка (количество/содержание)
UPDATE public.questions SET answer = 'алецитальные, олиголецитальные, полилецитальные', answer_status = 'known' WHERE id = 'f0f18bf6-3e14-4ec2-b25e-15e125746673' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 815213cd-a337-4c62-b499-1917dc0f5825 | seeds/content/histology/citologiya-embriologiya.json · №15 | та же формулировка
UPDATE public.questions SET answer = 'полилецитальному; умеренно телолецитальному', answer_status = 'known' WHERE id = '815213cd-a337-4c62-b499-1917dc0f5825' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 58e76fba-c70f-4260-a6e1-8fe25b3935a5 | seeds/content/histology/citologiya-embriologiya.json · №16 | та же формулировка
UPDATE public.questions SET answer = 'полилецитальному; резко телолецитальному', answer_status = 'known' WHERE id = '58e76fba-c70f-4260-a6e1-8fe25b3935a5' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 006f9bce-b965-487c-bcc9-8d2c0692e405 | seeds/content/histology/citologiya-embriologiya.json · №14 | та же формулировка
UPDATE public.questions SET answer = 'олиголецитальному; изолецитальному', answer_status = 'known' WHERE id = '006f9bce-b965-487c-bcc9-8d2c0692e405' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 0aec1ee6-fe36-4605-b035-36382b36def0 | seeds/content/histology/citologiya-embriologiya.json · №19 | та же формулировка
UPDATE public.questions SET answer = 'оболочки оплодотворения', answer_status = 'known' WHERE id = '0aec1ee6-fe36-4605-b035-36382b36def0' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- c7241593-761d-4dc0-aeab-40734ca9789d | db:questions:histology · 968f7698-5fe3-5cd0-87f3-a5b9ac19719e | тот же вопрос с ответом в БД
UPDATE public.questions SET answer = 'Головка и главная часть', answer_status = 'known' WHERE id = 'c7241593-761d-4dc0-aeab-40734ca9789d' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 3297c1e0-3e86-47bc-96ae-22bef605b200 | seeds/content/histology/citologiya-embriologiya.json · №5 + №6 | вопрос — композит двух twin-пунктов; оба значения дословно из файла
UPDATE public.questions SET answer = 'аксонема; дистальной центриоли; (9 + 2) х 2', answer_status = 'known' WHERE id = '3297c1e0-3e86-47bc-96ae-22bef605b200' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 39e45e88-5d74-4582-bead-3f5974dc0116 | seeds/content/histology/citologiya-embriologiya.json · №30 | та же формулировка
UPDATE public.questions SET answer = 'инвагинация, деламинация, иммиграция, эпиболия', answer_status = 'known' WHERE id = '39e45e88-5d74-4582-bead-3f5974dc0116' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- de6e9f38-cb2f-4a9e-950a-2ac964a9d38a | db:questions:histology · 0d4a55a0-dcab-4b7a-ae02-0457c37a3ddd | тот же вопрос с ответом в БД
UPDATE public.questions SET answer = 'Малые лимфоциты', answer_status = 'known' WHERE id = 'de6e9f38-cb2f-4a9e-950a-2ac964a9d38a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- f6a8d26d-9537-493c-ac98-b5180e349e9a | seeds/content/histology/citologiya-embriologiya.json · №25 | та же формулировка; в вопросе (х,х) вместо (х,х,х) — ответ даёт все 3 признака
UPDATE public.questions SET answer = 'полное, неравномерное, асинхронное', answer_status = 'known' WHERE id = 'f6a8d26d-9537-493c-ac98-b5180e349e9a' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- 0ced5ba0-3977-4d37-b4c3-f9f7f52a560b | db:questions:histology · 4a1ae1c9-15bd-41ea-be94-3f885b766901 | тот же вопрос с ответом в БД
UPDATE public.questions SET answer = 'Чувствительные', answer_status = 'known' WHERE id = '0ced5ba0-3977-4d37-b4c3-f9f7f52a560b' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- f8c6e4a5-95c3-4369-90ec-d910b23fc8e1 | seeds/content/histology/citologiya-embriologiya.json · №38 | все 3 пропуска покрыты
UPDATE public.questions SET answer = 'спланхнотом; париетальный, висцеральный; целом', answer_status = 'known' WHERE id = 'f8c6e4a5-95c3-4369-90ec-d910b23fc8e1' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

-- e9da8786-57e6-4043-b99f-0ca954989abb | seeds/content/histology/citologiya-embriologiya.json · №29 | та же формулировка
UPDATE public.questions SET answer = 'трофобласт; эмбриобласт', answer_status = 'known' WHERE id = 'e9da8786-57e6-4043-b99f-0ca954989abb' AND btrim(coalesce(answer,'')) = '' AND answer_status = 'missing';

rollback;
