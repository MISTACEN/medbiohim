-- =============================================================================
-- MC-LIVE-DUP-LINKS / pack-316 (волна 42, 24.12.2026):
-- убрать из public.test_questions 3 дублирующие живые связи в НОВЫХ тестах
-- chem-archive-l4 / l6 (portal_mc_test:*). Ровно 3 пары (test_id, question_id),
-- не больше и не меньше.
--
-- Зачем: в новых тестах на позициях order_index = 9, 13 (l4) и 3 (l6) стоят по
-- две строки — старая каноническая (chem-archive:l4:10 / :l4:14 / :l6:4) и
-- новая portal_mc (portal_mc:chem-archive-l4:I-40 / :I-44 / :l6:I-64). Текст
-- вопросов совпадает посимвольно (md5(text) равен), различается только запись
-- ответа (обозначение катиона/ионов): новая запись — исправленная. Студент в
-- попытке получает оба вопроса: RPC medbiohim_start_test_attempt собирает
-- question_snapshot без дедупликации (JOIN test_questions × questions,
-- фильтр is_published / archived_at is null; ни distinct on, ни row_number).
-- Поэтому лишняя старая строка убирается из НОВОГО теста; близнец
-- portal_mc остаётся, нумерация order_index не меняется.
--
-- Пары (удаляем → оставляем), сверено SELECT'ами 24.12.2026 (verify.mjs):
--   1. тест aac86ed3-7fc2-4004-930d-a44b4955b57b (portal_mc_test:chem-archive-l4):
--        удалить  ba71c150-d531-49d6-856d-071e5bfbe55e  chem-archive:l4:10      order_index 9
--        оставить 1951b6d3-6037-4412-acd6-1d55ad0cabef  portal_mc:chem-archive-l4:I-40  order_index 9
--        md5(text) 8ff6f2b0136df9196a15304c0160e160 у обоих; ответы различаются:
--        старый «C₃H₇NH₂⁺CH₃», новый «[C₃H₇NH₂CH₃]⁺».
--   2. тест aac86ed3-7fc2-4004-930d-a44b4955b57b (portal_mc_test:chem-archive-l4):
--        удалить  fd12349a-3c94-4e97-9364-a8060db5b7f6  chem-archive:l4:14      order_index 13
--        оставить 22fa51e5-f85c-4905-91cd-7f380044dc07 portal_mc:chem-archive-l4:I-44  order_index 13
--        md5(text) 246038c93c4829f851ab40c98413e664 у обоих; ответы различаются:
--        старый «(HO)₂C₆H₃–CH(OH)–CH₂–NH₂⁺CH₃», новый «[(HO)₂C₆H₃–CH(OH)–CH₂–NH₂–CH₃]⁺».
--   3. тест 32eb85a0-566e-45ef-8103-2fb134bc2d21 (portal_mc_test:chem-archive-l6):
--        удалить  30c536c0-edf0-4bb6-8f58-d553931c63d6 chem-archive:l6:4       order_index 3
--        оставить 76e0c70b-f7fe-489a-b10b-503f17de91df portal_mc:chem-archive-l6:I-64  order_index 3
--        md5(text) 5511a4e79e4ae17147b2a8132d2902eb у обоих; ответы различаются:
--        старый «43 (CH₃CO⁺), 29 (CHO⁺), 15 (CH₃⁺)», новый «43 CH₃CO⁺, 29 CHO⁺, 15 CH₃⁺».
--
-- Что НЕ трогается:
--   * старые тесты chem-archive:l4 (d7071c26-9278-4234-b753-ea4c96bebf15) и
--     chem-archive:l6 (73fad202-1d2a-4c6e-a406-fc4fd47cb526): там эти же 3
--     старых вопроса — единственные на своей позиции; фильтр DELETE идёт по
--     паре (test_id, question_id), поэтому старые тесты не затрагиваются;
--   * public.questions не меняется (ни text, ни answer, ни is_published, ни
--     archived_at) — правится только слой связей public.test_questions;
--   * order_index остальных связей не перенумеровывается (на позициях 9/13/3
--     остаётся близнец, дыр не появляется);
--   * 955 архивных связей (pack-309, 20261224draft_unlink_archived_test_questions.sql) —
--     отдельная задача ARCH-LINKS-APPLY, этот файл её не касается;
--   * группы из 5 живых вопросов с одинаковым текстом и РАЗНЫМИ ответами
--     (portal_mc:chem-archive-l4:II-268..271 + chem-archive:l4:31 и
--     II-323..326 + chem-archive:l4:36) — не дубли, это варианты одного
--     задания, их не трогаем.
--
-- Счётчики (сверено 24.12.2026): в новых тестах все связи живые —
--   portal_mc_test:chem-archive-l4: 42 → 40 живых связей (удаляется 2);
--   portal_mc_test:chem-archive-l6: 47 → 46 живых связей (удаляется 1);
--   старые chem-archive:l4: 40 связей (32 живых + 8 архивных) — без изменений;
--   старые chem-archive:l6: 46 связей (46 живых) — без изменений;
--   всего public.test_questions: 15986 → 15983.
-- Среди живых связей новых тестов других пар с одинаковыми (текст И ответ) нет
-- (проверено: 0 групп), так что после удаления дублей «текст+ответ» = 0.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. Файл обёрнут в begin … rollback; — при применении
-- заменить последний rollback на commit. Применяет координатор после ревью и
-- сверки preflight/postflight. Прод-БД в рамках pack-316 не трогалась.
--
-- Идемпотентность: guard допускает 3 (первый прогон) и 0 (уже применено);
-- delete перечисляет ровно 3 пары; бэкап-таблица создаётся с if not exists,
-- повторный insert не дублирует строки (not exists).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений). Точный снимок удаляемых строк, включая
--    order_index, — основа точного отката. Ожидается: CREATE TABLE /
--    INSERT 0 3 (при повторном прогоне — INSERT 0 0).
--    RLS + revoke как в 20261222draft_subjects_merge_physiology.sql:211.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_test_questions_dup316_20261224 (
  test_id uuid not null,
  question_id uuid not null,
  order_index integer not null,
  backed_up_at timestamptz not null default now()
);

alter table public._backup_test_questions_dup316_20261224 enable row level security;
revoke all on public._backup_test_questions_dup316_20261224 from anon, authenticated;

insert into public._backup_test_questions_dup316_20261224 (test_id, question_id, order_index)
select tq.test_id,
       tq.question_id,
       tq.order_index
  from public.test_questions tq
 where (tq.test_id, tq.question_id) in (
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
         ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
       )
   and not exists (
         select 1
           from public._backup_test_questions_dup316_20261224 b
          where b.test_id = tq.test_id
            and b.question_id = tq.question_id
       );

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): счётчики до изменений.
-- Ожидается:
--   pairs_now = 3;
--   new_l4_live = 42, new_l6_live = 47;
--   old_l4_links = 40 (old_l4_live = 32), old_l6_links = 46 (old_l6_live = 46);
--   total_links_before = 15986 — запомнить: после delete должно стать
--   total_links_before - 3 = 15983.
-- -----------------------------------------------------------------------------
with pair_ids(test_id, question_id) as (values
  ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
  ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
  ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
)
select (select count(*)::int from public.test_questions tq join pair_ids p on p.test_id = tq.test_id and p.question_id = tq.question_id) as pairs_now,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = 'aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid
           and q.is_published and q.archived_at is null)                                    as new_l4_live,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid
           and q.is_published and q.archived_at is null)                                    as new_l6_live,
       (select count(*)::int from public.test_questions tq where tq.test_id = 'd7071c26-9278-4234-b753-ea4c96bebf15'::uuid) as old_l4_links,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = 'd7071c26-9278-4234-b753-ea4c96bebf15'::uuid
           and q.is_published and q.archived_at is null)                                    as old_l4_live,
       (select count(*)::int from public.test_questions tq where tq.test_id = '73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid) as old_l6_links,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = '73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid
           and q.is_published and q.archived_at is null)                                    as old_l6_live,
       (select count(*)::int from public.test_questions)                                    as total_links_before;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): сверка 3 пар — что именно удаляем и что
-- оставляем. Ожидается 6 строк: у каждой пары same_text = true,
-- same_answer = false, same_order_index = true; keep_present = true,
-- drop_present = true. Если same_text = false или same_answer = true —
-- остановиться и разобраться (guard ниже это тоже ловит).
-- -----------------------------------------------------------------------------
with pairs(test_key, drop_id, drop_key, keep_id, keep_key, order_idx) as (values
  ('portal_mc_test:chem-archive-l4', 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid, 'chem-archive:l4:10', '1951b6d3-6037-4412-acd6-1d55ad0cabef'::uuid, 'portal_mc:chem-archive-l4:I-40', 9),
  ('portal_mc_test:chem-archive-l4', 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid, 'chem-archive:l4:14', '22fa51e5-f85c-4905-91cd-7f380044dc07'::uuid, 'portal_mc:chem-archive-l4:I-44', 13),
  ('portal_mc_test:chem-archive-l6', '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid, 'chem-archive:l6:4',  '76e0c70b-f7fe-489a-b10b-503f17de91df'::uuid, 'portal_mc:chem-archive-l6:I-64', 3)
)
select p.test_key,
       p.drop_id,
       p.drop_key,
       qd.source_key                                            as drop_source_key,
       p.keep_key,
       qk.source_key                                            as keep_source_key,
       tq_d.order_index                                         as drop_order_index,
       tq_k.order_index                                         as keep_order_index,
       (qd.text = qk.text)                                      as same_text,
       (qd.answer <> qk.answer)                                 as answers_differ,
       (qd.text is not null and qk.text is not null)            as both_text_present,
       (tq_d.question_id is not null)                           as drop_present,
       (tq_k.question_id is not null)                           as keep_present
  from pairs p
  join public.tests t on t.source_key = p.test_key
  left join public.test_questions tq_d on tq_d.test_id = t.id and tq_d.question_id = p.drop_id
  left join public.test_questions tq_k on tq_k.test_id = t.id and tq_k.question_id = p.keep_id
  join public.questions qd on qd.id = p.drop_id
  join public.questions qk on qk.id = p.keep_id
 order by p.test_key, p.order_idx;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3 (только чтение): старые вопросы — в старых тестах единственные.
-- Ожидается 6 строк: у каждого из 3 удаляемых вопросов ровно 2 связи всего
-- (старый тест + новый тест), из них 1 — в новом (её и удаляем) и 1 — в старом
-- (её не трогаем). Если у вопроса появилась третья связь — остановиться.
-- -----------------------------------------------------------------------------
with drops(question_id) as (values
  ('ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
  ('fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
  ('30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
)
select q.id                                                      as question_id,
       q.source_key,
       count(*)::int                                             as links_total,
       count(*) filter (where tq.test_id in ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid,
                                             '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid))::int as links_in_new_tests,
       count(*) filter (where tq.test_id in ('d7071c26-9278-4234-b753-ea4c96bebf15'::uuid,
                                             '73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid))::int as links_in_old_tests
  from drops d
  join public.questions q on q.id = d.question_id
  join public.test_questions tq on tq.question_id = q.id
  join public.tests t on t.id = tq.test_id
 group by q.id, q.source_key
 order by q.source_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 4: guard. 3 пары — первый прогон; 0 — миграция уже применена
-- (идемпотентный повтор, delete ниже удалит 0 строк); любое другое число —
-- остановка ДО delete с точным сообщением. Плюс проверка счётчиков живых
-- связей новых тестов (42/47 до, 40/46 после) и инварианта «текст равен,
-- ответ различается» для всех 3 пар.
-- -----------------------------------------------------------------------------
do $$
declare
  n_pairs int;
  n_invariant int;
  n_l4_live int;
  n_l6_live int;
begin
  select count(*)::int into n_pairs
    from public.test_questions tq
   where (tq.test_id, tq.question_id) in (
           ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
           ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
           ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
         );

  select count(*)::int into n_l4_live
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
   where tq.test_id = 'aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid
     and q.is_published and q.archived_at is null;
  select count(*)::int into n_l6_live
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
   where tq.test_id = '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid
     and q.is_published and q.archived_at is null;

  if n_pairs = 0 then
    raise notice 'pack-316: дублирующих связей 0 — миграция уже применена, удалять нечего';
    if n_l4_live <> 40 or n_l6_live <> 46 then
      raise exception 'pack-316: связи удалены, но живых связей новых тестов % / % вместо 40 / 46 — остановка, сверь состояние тестов', n_l4_live, n_l6_live;
    end if;
    return;
  end if;

  if n_pairs <> 3 then
    raise exception 'pack-316: ожидалось 3 дублирующие связи (aac86ed3×ba71c150, aac86ed3×fd12349a, 32eb85a0×30c536c0), найдено % — остановка до DELETE', n_pairs;
  end if;

  if n_l4_live <> 42 or n_l6_live <> 47 then
    raise exception 'pack-316: ожидалось 42 / 47 живых связей в новых тестах chem-archive-l4 / l6, найдено % / % — остановка до DELETE', n_l4_live, n_l6_live;
  end if;

  select count(*)::int into n_invariant
    from (values
            ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid, '1951b6d3-6037-4412-acd6-1d55ad0cabef'::uuid),
            ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid, '22fa51e5-f85c-4905-91cd-7f380044dc07'::uuid),
            ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid, '76e0c70b-f7fe-489a-b10b-503f17de91df'::uuid)
         ) as v(test_id, drop_id, keep_id)
    join public.test_questions td on td.test_id = v.test_id and td.question_id = v.drop_id
    join public.test_questions tk on tk.test_id = v.test_id and tk.question_id = v.keep_id
    join public.questions qd on qd.id = v.drop_id
    join public.questions qk on qk.id = v.keep_id
   where qd.text = qk.text
     and qd.answer <> qk.answer;
  if n_invariant <> 3 then
    raise exception 'pack-316: инвариант «текст совпадает, ответ различается» выполнен только для % из 3 пар — вопросы изменились, остановка до DELETE', n_invariant;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. DELETE: ровно 3 пары (test_id, question_id) в новых тестах.
-- Старые тесты не затрагиваются: их пары отличаются test_id.
-- Ожидаемый rowCount: DELETE 3 (при повторном прогоне — DELETE 0).
-- -----------------------------------------------------------------------------
delete from public.test_questions
 where (test_id, question_id) in (
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
         ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
       );

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1: счётчики после изменений.
-- Ожидается: pairs_left = 0;
--   new_l4_live = 40, new_l6_live = 46 (было 42 / 47);
--   old_l4_links = 40 (live 32), old_l6_links = 46 (live 46) — без изменений;
--   old_pairs_present = 3 — все 3 старые связи в старых тестах на месте.
-- -----------------------------------------------------------------------------
with old_pairs(test_id, question_id) as (values
  ('d7071c26-9278-4234-b753-ea4c96bebf15'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
  ('d7071c26-9278-4234-b753-ea4c96bebf15'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
  ('73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
),
new_pairs(test_id, question_id) as (values
  ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
  ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
  ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
)
select (select count(*)::int from public.test_questions tq join new_pairs p on p.test_id = tq.test_id and p.question_id = tq.question_id) as pairs_left,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = 'aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid
           and q.is_published and q.archived_at is null)                                    as new_l4_live,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid
           and q.is_published and q.archived_at is null)                                    as new_l6_live,
       (select count(*)::int from public.test_questions tq where tq.test_id = 'd7071c26-9278-4234-b753-ea4c96bebf15'::uuid) as old_l4_links,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = 'd7071c26-9278-4234-b753-ea4c96bebf15'::uuid
           and q.is_published and q.archived_at is null)                                    as old_l4_live,
       (select count(*)::int from public.test_questions tq where tq.test_id = '73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid) as old_l6_links,
       (select count(*)::int
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
         where tq.test_id = '73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid
           and q.is_published and q.archived_at is null)                                    as old_l6_live,
       (select count(*)::int from public.test_questions tq join old_pairs p on p.test_id = tq.test_id and p.question_id = tq.question_id) as old_pairs_present;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: общий счётчик связей.
-- Ожидается total_links_after = 15983 = total_links_before (15986) - 3.
-- -----------------------------------------------------------------------------
select count(*)::int as total_links_after from public.test_questions;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3: среди живых связей новых тестов нет двух строк с одинаковыми
-- (md5(lower(text)), md5(answer)). Ожидается: dup_text_answer_groups = 0.
-- (Текст без ответа по-прежнему дублируется в 5-группах вариантов — это норма.)
-- -----------------------------------------------------------------------------
select count(*)::int as dup_text_answer_groups
  from (
    select t.source_key,
           md5(lower(q.text))          as md5_text_lower,
           md5(coalesce(q.answer, '')) as md5_answer
      from public.test_questions tq
      join public.questions q on q.id = tq.question_id
      join public.tests t on t.id = tq.test_id
     where tq.test_id in ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid,
                          '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid)
       and q.is_published and q.archived_at is null
     group by t.source_key, md5(lower(q.text)), md5(coalesce(q.answer, ''))
    having count(*) > 1
  ) d;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 4: на позициях order_index 9, 13 (l4) и 3 (l6) в новых тестах
-- остался ровно один вопрос — близнец portal_mc. Ожидается 3 строки.
-- -----------------------------------------------------------------------------
select t.source_key as test_key,
       tq.order_index,
       tq.question_id,
       q.source_key as question_key
  from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  join public.questions q on q.id = tq.question_id
 where tq.test_id in ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid,
                      '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid)
   and (tq.test_id, tq.order_index) in (
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 9),
         ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 13),
         ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, 3)
       )
 order by t.source_key, tq.order_index;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — точно, вместе с order_index: вставить связи обратно из
--    бэкап-таблицы, созданной шагом 0 (она остаётся в БД после commit).
--      begin;
--      insert into public.test_questions (test_id, question_id, order_index)
--      select test_id, question_id, order_index
--        from public._backup_test_questions_dup316_20261224
--      on conflict (test_id, question_id) do nothing;        -- ожидается INSERT 0 3
--      -- проверка: снова 3 пары и 42 / 47 живых связей в новых тестах
--      select count(*)::int as pairs_restored
--        from public.test_questions tq
--       where (tq.test_id, tq.question_id) in (
--               ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'ba71c150-d531-49d6-856d-071e5bfbe55e'::uuid),
--               ('aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid, 'fd12349a-3c94-4e97-9364-a8060db5b7f6'::uuid),
--               ('32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid, '30c536c0-edf0-4bb6-8f58-d553931c63d6'::uuid)
--             );                                           -- ожидается 3
--      select count(*)::int as new_l4_live
--        from public.test_questions tq join public.questions q on q.id = tq.question_id
--       where tq.test_id = 'aac86ed3-7fc2-4004-930d-a44b4955b57b'::uuid
--         and q.is_published and q.archived_at is null;     -- ожидается 42
--      select count(*)::int as new_l6_live
--        from public.test_questions tq join public.questions q on q.id = tq.question_id
--       where tq.test_id = '32eb85a0-566e-45ef-8103-2fb134bc2d21'::uuid
--         and q.is_published and q.archived_at is null;     -- ожидается 47
--      commit;
--    После успешного отката бэкап-таблицу можно удалить
--    (drop table public._backup_test_questions_dup316_20261224;) — отдельным
--    шагом, не раньше сверки.
--
-- 2) Если бэкап-таблицы нет — откат тремя парами вручную (типы совпадают:
--    test_id uuid, question_id uuid, order_index integer):
--      insert into public.test_questions (test_id, question_id, order_index)
--      values ('aac86ed3-7fc2-4004-930d-a44b4955b57b', 'ba71c150-d531-49d6-856d-071e5bfbe55e', 9),
--             ('aac86ed3-7fc2-4004-930d-a44b4955b57b', 'fd12349a-3c94-4e97-9364-a8060db5b7f6', 13),
--             ('32eb85a0-566e-45ef-8103-2fb134bc2d21', '30c536c0-edf0-4bb6-8f58-d553931c63d6', 3)
--      on conflict (test_id, question_id) do nothing;        -- ожидается INSERT 0 3
--
-- 3) questions, их text/answer/is_published/archived_at, order_index остальных
--    связей и старые тесты откат не требуют — они не менялись.
-- =============================================================================
