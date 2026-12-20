-- MIGRATE-15 W8: архивные банки химии — публикация для API (pack-179 → координатор, 2026-12-21)
-- Причина: 24 неопубликованных portal_mc_test:* (23 chem-archive-* + orgchem-chem-kinetics)
-- не отдавались API-каталогом (is_published=false) → loadMcTest падал в статический файл.
-- Отчёт: docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md, отчёт pack-179.
-- Недостающие 4 связи test_questions + 1 неопубликованный вопрос (l8 II-166).
begin;

-- 1. Опубликовать 24 архивных банка
update public.tests set is_published = true
 where source_key like 'portal_mc_test:chem-archive-%'
    or source_key = 'portal_mc_test:orgchem-chem-kinetics';

-- 2. Опубликовать вопрос l8 II-166 (связь есть, вопрос неопубликован)
update public.questions set is_published = true
 where id = 'accd91f4-7b28-4911-8850-0501ac83fd93';

-- 3. Досинхронизировать 4 связи (вопросы уже опубликованы как chem-archive:*)
insert into public.test_questions (test_id, question_id, order_index) values
 ('aad8ec4a-aed3-409c-aa34-64f5957a1cb7','218b644d-2127-4cfb-91f8-26c78141e9c3',
   (select coalesce(max(order_index),0)+1 from public.test_questions where test_id='aad8ec4a-aed3-409c-aa34-64f5957a1cb7')),
 ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a','078b3e26-c41c-4e77-9d93-6c574806d119',
   (select coalesce(max(order_index),0)+1 from public.test_questions where test_id='6d0e1125-e6db-4ca7-ac64-25d26308ec2a')),
 ('6d0e1125-e6db-4ca7-ac64-25d26308ec2a','d74bca75-00af-4e56-be26-9b802e8f38e0',
   (select coalesce(max(order_index),0)+2 from public.test_questions where test_id='6d0e1125-e6db-4ca7-ac64-25d26308ec2a')),
 ('a059a6a0-eae7-4bf5-8889-de3cc67f073b','43b540ca-e9e0-4159-885e-163a490a5e54',
   (select coalesce(max(order_index),0)+1 from public.test_questions where test_id='a059a6a0-eae7-4bf5-8889-de3cc67f073b'))
on conflict (test_id, question_id) do nothing;

-- POSTFLIGHT (ожидается): published архивных 24; test_questions l3=28, l8=27 (+2 к 25), t-aminy=62 (+1 к 61); вопрос accd91f4 is_published=true
select
  (select count(*) from public.tests where (source_key like 'portal_mc_test:chem-archive-%' or source_key='portal_mc_test:orgchem-chem-kinetics') and is_published) as arch_published,
  (select count(*) from public.test_questions where test_id='aad8ec4a-aed3-409c-aa34-64f5957a1cb7') as l3_links,
  (select count(*) from public.test_questions where test_id='6d0e1125-e6db-4ca7-ac64-25d26308ec2a') as l8_links,
  (select count(*) from public.test_questions where test_id='a059a6a0-eae7-4bf5-8889-de3cc67f073b') as taminy_links,
  (select is_published from public.questions where id='accd91f4-7b28-4911-8850-0501ac83fd93') as q_l8_166_published;
rollback;
