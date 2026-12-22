-- =============================================================================
-- DRAFT 2026-12-22 — У-307 (волна 29): слияние неактивных дублей
-- public.subjects «Физиология» в каноническую строку (с бэкапом).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью maintainer'а и бэкапа public.subjects.
-- Файл обёрнут в begin; … rollback; — при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного запуска). После ревью и сверки preflight/postflight
-- с ожидаемыми числами заменить `rollback;` на `commit;` (отдельным применением).
-- Отчёт с фактами и доказательствами: docs/SUBJECTS-DUPES-PHYSIOLOGY-2026-12-22.md
--
-- -----------------------------------------------------------------------------
-- Что показал read-only SELECT по прод-БД 2026-12-22 (node + pg, DB_URL из
-- .env.local, только SELECT; строка подключения не печаталась):
--
--   select id, name, slug, course_number, is_active, total_hours, specialty_slug, created_at
--   from public.subjects
--   where name ilike '%физиолог%' or slug ilike '%physiolog%'
--   order by slug, created_at;
--   -> 5 строк:
--
--   | id                                   | name           | slug       | курс/сем | активна | часов | control_type |
--   |--------------------------------------|----------------|------------|----------|---------|-------|--------------|
--   | 6957e370-029e-4a9d-a6d2-fedf645328a9 | Физиология     | physiology | 2 / 3    | true    | 144   | Зачет        |  <- КАНОН
--   | 6949a72f-7434-471d-b549-96217e0e4cce | Физиология     | null       | 2 / 4    | false   | 180   | Экзамен      |  <- дубль A
--   | b1000000-0000-4000-8000-000000000003 | Физиология     | null       | — / —    | false   | null  | null         |  <- дубль B
--   | 35631256-c1ee-4b68-98f1-6e731d129190 | Патофизиология | null       | 3 / 5    | false   | 108   | Зачет        |  не дубль (другой предмет)
--   | 34d33127-a322-4ed9-a7e3-2d86ede5c435 | Патофизиология | null       | 3 / 6    | false   | 144   | Экзамен      |  не дубль (другой предмет)
--
--   Строки «Патофизиология» попали в выборку только из-за ilike '%физиолог%'
--   (подстрока). Это отдельный предмет 3 курса, в миграции НЕ участвуют.
--
--   Уникальность активного слага (database/migrations/20261217140000_subject_active_slug_unique.sql)
--   в прод-БД НЕ применена: to_regclass('public.subjects_one_active_per_slug') -> null
--   (индекс — черновик, в ledger не попал). Активных дублей слага нет и так:
--   select slug from subjects where is_active and slug is not null group by slug having count(*)>1 -> 0 строк,
--   активная строка со slug 'physiology' РОВНО ОДНА (6957e370…).
--
--   Оба дубля УЖЕ неактивны и без слага (is_active=false, slug=null), поэтому:
--   * в каталог они не попадают (workers/api/src/routes/subjects.ts:67 eq("is_active", true),
--     :86 `if (!slug) continue`), pickBestSubjectRow по total_hours desc
--     (workers/api/src/routes/subjects-pick.ts:16-31) применяется только среди
--     активных строк одного слага — «перекрытие вкладки Тесты пустой строкой
--     с большими часами» на текущем коде этими двумя строками не воспроизводится;
--   * шаг «деактивация» в этой миграции — гардированный no-op (ожидается UPDATE 0).
--     Полезная работа — перенести на канон живые привязки, которые ещё висят
--     на неактивных строках (JSONB-снимки и gradebook не трогаем, см. §2.3, §3.6).
--
--   Все таблицы public с колонкой subject_id/subject_slug (information_schema.columns:
--   32 таблицы/вью с subject_id + 18 с subject_slug) проверены счётчиком по каждому
--   из трёх id; полный перебор `row_to_json(x)::text like '%<id>%'` по всем BASE TABLE
--   public дополнительно нашёл только: subjects (сами строки), ai_study_plans (2 JSONB-снимка).
--
--   Привязки ДО шага (SELECT 2026-12-22):
--
--   | таблица                     | канон 6957e370 | дубль A 6949a72f | дубль B b1000000…0003 |
--   |-----------------------------|----------------|------------------|-----------------------|
--   | questions                   | 3417           | 0                | 0                     |
--   | tests                       | 78             | 0                | 0                     |
--   | modules                     | 7              | 0                | 0                     |
--   | materials                   | 34             | 0                | 0                     |
--   | exam_questions              | 118            | 0                | 0                     |
--   | lesson/curriculum_items     | 19             | 1                | 0                     |
--   | curriculum_plan             | 1              | 1                | 0                     |
--   | subject_gradebook_entries   | 1              | 1                | 0                     |
--   | academic_progress_history   | 357            | 0                | 84                    |
--   | student_academic_states     | 60             | 0                | 4                     |
--   | ai_study_plan_items         | 0              | 0                | 2                     |
--   | ticket_banks                | 0              | 0                | 1                     |
--   | (прочие 20 таблиц с subject_id, а также все 18 с subject_slug) | 0/канон | 0 | 0 |
--
--   Ссылки по тексту slug 'physiology' (content_collections 33, exam_questions 118,
--   ticket_banks 1, study_plans 3, activity_events 51, ai_call_log 191,
--   ai_conversations 1, histology_lectures 30) уже указывают на канон: у дублей
--   slug = null, менять нечего.
--
-- -----------------------------------------------------------------------------
-- Решение (какая строка каноническая)
--   Канон — 6957e370-029e-4a9d-a6d2-fedf645328a9: единственная активная строка
--   со slug 'physiology', 2 курс / 3 семестр, 144 ч / 4 з.е. / Зачет, весь контент
--   (3417 вопросов, 78 тестов, 34 материала, 7 модулей, 118 экзаменационных
--   вопросов). Дубли контента не имеют вовсе (0 вопросов/тестов/модулей/материалов).
--
--   Дубль A (6949a72f…, 2 курс / 4 семестр, 180 ч / 5 з.е. / Экзамен) — позиция
--   плана «Физиология 4 семестр» (curriculum_plan c2s4-p041-fiziologiya), своего
--   контента нет. Переносим ссылки позиции плана на канон (позиция хранит свои
--   часы/контроль сама, curriculum_plan.subject_id — «контейнер контента», см.
--   database/migrations/20261220draft_curriculum_catalog.sql), саму строку не удаляем.
--
--   Дубль B (b1000000-…-0003) — плейсхолдер (code='PHYSIOLOGY', без курса/семестра,
--   без часов). На нём висят: экзаменационный банк билетов (subject_slug уже
--   'physiology', а subject_id — на плейсхолдере!), 84 строки истории прогресса
--   2 пользователей, 2 пункта AI-плана и 4 академических состояния. Переносим на канон.
--
--   НЕ переносим (осознанно, см. ниже): subject_gradebook_entries дубля A (уникален
--   по subject_id и это другая запись зачётки — 180 ч / Экзамен, а у канона 144 ч /
--   Зачет); 2 из 4 student_academic_states дубля B (у тех же пользователей уже есть
--   состояние по канону — уникальность (user_id, target_type, target_id) не даст
--   перенести); 2 JSONB-снимка ai_study_plans.context_snapshot (историческая запись).
--
-- -----------------------------------------------------------------------------
-- Идемпотентность: create — только if not exists; все UPDATE с гардами по старому
-- состоянию (subject_id = <дубль>, not exists конфликт на каноне). Повторный запуск
-- после commit: бэкапы уже есть (if not exists / on conflict do nothing), каждый
-- UPDATE — 0 строк. Откат после применения: см. блок 5 в конце (закомментирован).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение; до любых изменений)
-- -----------------------------------------------------------------------------

-- 0.1. Три строки «Физиология» + контроль, что канон активен и со слагом.
--      Ожидается: 3 строки; canon is_active=true slug='physiology'; оба дубля
--      is_active=false slug=null.
select id, name, code, slug, course_number, semester, control_type,
       lecture_hours, practice_hours, self_study_hours, total_hours, credits,
       is_active, created_at
from public.subjects
where id in ('6957e370-029e-4a9d-a6d2-fedf645328a9',
             '6949a72f-7434-471d-b549-96217e0e4cce',
             'b1000000-0000-4000-8000-000000000003')
order by is_active desc, id;

-- 0.2. Привязки ДО шага по всем таблицам, где они есть у дублей (и у канона для сверки).
--      Ожидается (canon / dupA / dupB):
--        curriculum_plan           1 / 1 / 0
--        curriculum_items         19 / 1 / 0
--        ticket_banks              0 / 0 / 1
--        academic_progress_history 357 / 0 / 84
--        ai_study_plan_items       0 / 0 / 2
--        student_academic_states  60 / 0 / 4
--        subject_gradebook_entries 1 / 1 / 0
select 'curriculum_plan' as tbl,
       (select count(*)::int from public.curriculum_plan where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as canon,
       (select count(*)::int from public.curriculum_plan where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce') as dup_a,
       (select count(*)::int from public.curriculum_plan where subject_id = 'b1000000-0000-4000-8000-000000000003') as dup_b
union all
select 'curriculum_items',
       (select count(*)::int from public.curriculum_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.curriculum_items where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.curriculum_items where subject_id = 'b1000000-0000-4000-8000-000000000003')
union all
select 'ticket_banks',
       (select count(*)::int from public.ticket_banks where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.ticket_banks where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.ticket_banks where subject_id = 'b1000000-0000-4000-8000-000000000003')
union all
select 'academic_progress_history',
       (select count(*)::int from public.academic_progress_history where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.academic_progress_history where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.academic_progress_history where subject_id = 'b1000000-0000-4000-8000-000000000003')
union all
select 'ai_study_plan_items',
       (select count(*)::int from public.ai_study_plan_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.ai_study_plan_items where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.ai_study_plan_items where subject_id = 'b1000000-0000-4000-8000-000000000003')
union all
select 'student_academic_states',
       (select count(*)::int from public.student_academic_states where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.student_academic_states where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.student_academic_states where subject_id = 'b1000000-0000-4000-8000-000000000003')
union all
select 'subject_gradebook_entries',
       (select count(*)::int from public.subject_gradebook_entries where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.subject_gradebook_entries where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'),
       (select count(*)::int from public.subject_gradebook_entries where subject_id = 'b1000000-0000-4000-8000-000000000003');

-- 0.3. Гард канона: активная строка со slug 'physiology' ровно одна (ожидается 1).
select count(*)::int as active_physiology_rows
from public.subjects
where is_active and slug = 'physiology';

-- 0.4. Активных дублей слага нет вовсе (ожидается 0 строк).
select slug, count(*)::int as n
from public.subjects
where is_active and slug is not null
group by slug
having count(*) > 1;

-- 0.5. Конфликты уникальных пар, из-за которых часть строк НЕ переносится.
--      a) student_academic_states дубля B: 4 строки, из них 2 — у пользователей,
--         у которых уже есть состояние по канону (target_type='subject',
--         target_id=канон). Ожидается: rows=4, conflict_on_canon=2, movable=2.
--      b) subject_gradebook_entries: у канона и дубля A по 1 строке (разные
--         часы/контроль), unique(subject_id) -> перенос невозможен. Ожидается 1/1.
select 'student_academic_states' as what,
       count(*)::int as rows_on_dup,
       count(*) filter (where exists (
         select 1 from public.student_academic_states c
          where c.user_id = s.user_id and c.target_type = 'subject'
            and c.target_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'))::int as conflict_on_canon,
       count(*) filter (where not exists (
         select 1 from public.student_academic_states c
          where c.user_id = s.user_id and c.target_type = 'subject'
            and c.target_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'))::int as movable
from public.student_academic_states s
where s.subject_id = 'b1000000-0000-4000-8000-000000000003';

-- 0.6. Уникальность активного слага в прод-БД ещё не включена — только справка
--      (false = индекса нет, миграция 20261217140000 — черновик). На процедуру
--      не влияет: оба дубля неактивны и без слага.
select (to_regclass('public.subjects_one_active_per_slug') is not null) as active_slug_unique_index_exists;

-- -----------------------------------------------------------------------------
-- 1. БЭКАП (до любых UPDATE)
-- -----------------------------------------------------------------------------

-- 1.1. Снимок двух сливаемых строк subjects (как есть, до изменений).
--      Ожидается: CREATE TABLE / SELECT 2.
create table if not exists public._backup_subjects_307 as
select s.*, now() as backed_up_at
from public.subjects s
where s.id in ('6949a72f-7434-471d-b549-96217e0e4cce',
               'b1000000-0000-4000-8000-000000000003');

alter table public._backup_subjects_307 enable row level security;
revoke all on public._backup_subjects_307 from anon, authenticated;

-- 1.2. Снимок строк, у которых будет изменён subject_id / target_id: по нему
--      можно откатить перенос (старые id + полная строка в row_json).
--      Ожидается: CREATE TABLE; INSERT 1 + 1 + 1 + 84 + 2 + 4 = 93.
--      (student_academic_states сохраняем все 4 — две конфликтные останутся на дубле B).
create table if not exists public._backup_subjects_307_links (
  table_name    text        not null,
  row_id        uuid        not null,
  old_subject_id uuid,
  old_target_id uuid,
  row_json      jsonb       not null,
  backed_up_at  timestamptz not null default now(),
  primary key (table_name, row_id)
);

alter table public._backup_subjects_307_links enable row level security;
revoke all on public._backup_subjects_307_links from anon, authenticated;

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'curriculum_plan', c.id, c.subject_id, null, to_jsonb(c)
from public.curriculum_plan c
where c.subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
on conflict (table_name, row_id) do nothing;                       -- 1

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'curriculum_items', c.id, c.subject_id, null, to_jsonb(c)
from public.curriculum_items c
where c.subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
on conflict (table_name, row_id) do nothing;                       -- 1

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'ticket_banks', b.id, b.subject_id, null, to_jsonb(b)
from public.ticket_banks b
where b.subject_id = 'b1000000-0000-4000-8000-000000000003'
on conflict (table_name, row_id) do nothing;                       -- 1

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'academic_progress_history', h.id, h.subject_id, null, to_jsonb(h)
from public.academic_progress_history h
where h.subject_id = 'b1000000-0000-4000-8000-000000000003'
on conflict (table_name, row_id) do nothing;                       -- 84

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'ai_study_plan_items', i.id, i.subject_id, null, to_jsonb(i)
from public.ai_study_plan_items i
where i.subject_id = 'b1000000-0000-4000-8000-000000000003'
on conflict (table_name, row_id) do nothing;                       -- 2

insert into public._backup_subjects_307_links (table_name, row_id, old_subject_id, old_target_id, row_json)
select 'student_academic_states', a.id, a.subject_id, a.target_id, to_jsonb(a)
from public.student_academic_states a
where a.subject_id = 'b1000000-0000-4000-8000-000000000003'
on conflict (table_name, row_id) do nothing;                       -- 4

-- -----------------------------------------------------------------------------
-- 2. ДУБЛЬ A (6949a72f…, «Физиология» 4 семестр, 180 ч, неактивен) → КАНОН
-- -----------------------------------------------------------------------------
-- Контента нет (0 вопросов/тестов/модулей/материалов). Переносим только ссылки
-- позиции плана. У канона 0 строк в 4 семестре и 0 item-ов в сессии 5bdfab26 —
-- конфликтов уникальности нет.

-- 2.1. Позиция плана «Физиология 4 семестр» (c2s4-p041-fiziologiya) → контейнер канона.
--      Часы/контроль хранит сама позиция (180 ч / 5 з.е. / Экзамен) — не меняются.
--      Ожидается: UPDATE 1.
update public.curriculum_plan c
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9',
    updated_at = now()
where c.id = '63011226-2696-4296-8a89-71d75081e199'
  and c.subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
  and c.position_key = 'c2s4-p041-fiziologiya'
  and exists (select 1 from public.subjects s
               where s.id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                 and s.is_active and s.slug = 'physiology')
  and not exists (select 1 from public.curriculum_plan c2
                   where c2.subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                     and c2.position_key = c.position_key
                     and c2.semester = c.semester);

-- 2.2. Контрольная точка «Физиология» 4 семестр (exam, сессия 5bdfab26…) → канон.
--      У канона уже есть credit-точка 3 семестра (a10f3c95…) в другой сессии —
--      это разные позиции календаря, конфликта нет (0 item-ов в сессии 5bdfab26).
--      Ожидается: UPDATE 1.
update public.curriculum_items i
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9',
    updated_at = now()
where i.id = '461494ba-f07d-49fd-a42f-f068621f7073'
  and i.subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
  and i.item_type = 'exam'
  and i.session_id = '5bdfab26-60a8-4475-b427-9cc45facf1a8'
  and exists (select 1 from public.subjects s
               where s.id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                 and s.is_active and s.slug = 'physiology')
  and not exists (select 1 from public.curriculum_items i2
                   where i2.subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                     and i2.session_id = i.session_id
                     and i2.item_type = i.item_type
                     and i2.title = i.title);

-- 2.3. subject_gradebook_entries дубля A (5f52dcb1…, 180 ч / 5 з.е. / Экзамен) —
--      НЕ ПЕРЕНОСИТСЯ. Причина: unique(subject_id) (subject_gradebook_entries_subject_id_key),
--      у канона уже есть своя запись 1ba9abbd… (144 ч / 4 з.е. / Зачет), а это другая
--      запись зачётки (другой семестр/контроль), не дубль. Слияние потеряло бы
--      «Экзамен, 180 ч» из зачётки. Решение владельца: оставить как есть (архивная
--      запись на неактивной строке) или вручную свести к одной записи канона.
--      UPDATE ниже намеренно закомментирован.
--
-- update public.subject_gradebook_entries
-- set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9', updated_at = now()
-- where id = '5f52dcb1-fa84-4407-90a7-c84ac3e48628'
--   and subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
--   and not exists (select 1 from public.subject_gradebook_entries e
--                    where e.subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9');
--   -> гард not exists даёт 0 строк (запись канона есть), т.е. и без комментария UPDATE 0.

-- 2.4. Деактивация дубля A. Строка УЖЕ is_active=false, slug=null (см. 0.1) —
--      шаг оставлен для единообразия и как страховка, если строку успели
--      реактивировать. Гард: только если на строке не осталось переносимых ссылок
--      (кроме осознанно оставленной gradebook-записи §2.3).
--      Ожидается: UPDATE 0 (already-done).
update public.subjects s
set is_active = false,
    slug      = null
where s.id = '6949a72f-7434-471d-b549-96217e0e4cce'
  and (s.is_active or s.slug is not null)
  and not exists (select 1 from public.curriculum_plan c where c.subject_id = s.id)
  and not exists (select 1 from public.curriculum_items i where i.subject_id = s.id)
  and not exists (select 1 from public.questions q where q.subject_id = s.id)
  and not exists (select 1 from public.tests t where t.subject_id = s.id);

-- -----------------------------------------------------------------------------
-- 3. ДУБЛЬ B (b1000000-…-0003, плейсхолдер, неактивен) → КАНОН
-- -----------------------------------------------------------------------------
-- Контента нет (0 вопросов/тестов/модулей/материалов). Переносим банк билетов
-- (у него subject_slug уже 'physiology', а subject_id — на плейсхолдере), историю
-- прогресса, пункты AI-плана и переносимые академические состояния.

-- 3.1. Экзаменационный банк билетов «Экзаменационный банк — Физиология»
--      (subject_slug='physiology', mode='exam') → subject_id канона.
--      Гард: у канона нет ни одного ticket_bank (0), у дубля B — 1.
--      Ожидается: UPDATE 1.
update public.ticket_banks b
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9',
    updated_at = now()
where b.id = '4ab7329c-e7ca-4704-9ee7-3cb2e32be744'
  and b.subject_id = 'b1000000-0000-4000-8000-000000000003'
  and b.subject_slug = 'physiology'
  and exists (select 1 from public.subjects s
               where s.id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                 and s.is_active and s.slug = 'physiology')
  and not exists (select 1 from public.ticket_banks b2
                   where b2.subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9');

-- 3.2. История академического прогресса (append-only, уникальных пар нет,
--      у 2 пользователей есть и записи по канону — это история, не конфликт).
--      Ожидается: UPDATE 84.
update public.academic_progress_history h
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
where h.subject_id = 'b1000000-0000-4000-8000-000000000003';

-- 3.3. Пункты AI-плана «Физиология — незакрытое требование» (2 шт., у разных
--      пользователей; topic_id/curriculum_item_id/schedule_entry_id пустые).
--      Ожидается: UPDATE 2.
update public.ai_study_plan_items i
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
where i.subject_id = 'b1000000-0000-4000-8000-000000000003';

-- 3.4. Академические состояния (target_type='subject', target_id=subject_id=дубль B).
--      Уникальность (user_id, target_type, target_id): переносим ТОЛЬКО строки,
--      у которых у пользователя нет состояния по канону (гард not exists).
--      Ожидается: UPDATE 2 из 4; 2 конфликтные строки остаются на дубле B —
--      разбор вручную (у пользователя уже есть состояние по канону, строка-дубль
--      избыточна; удалять в черновике не удаляем).
update public.student_academic_states a
set subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9',
    target_id  = '6957e370-029e-4a9d-a6d2-fedf645328a9',
    updated_at = now()
where (a.subject_id = 'b1000000-0000-4000-8000-000000000003'
       or a.target_id = 'b1000000-0000-4000-8000-000000000003')
  and a.target_type = 'subject'
  and exists (select 1 from public.subjects s
               where s.id = '6957e370-029e-4a9d-a6d2-fedf645328a9'
                 and s.is_active and s.slug = 'physiology')
  and not exists (select 1 from public.student_academic_states c
                   where c.user_id = a.user_id
                     and c.target_type = 'subject'
                     and c.target_id = '6957e370-029e-4a9d-a6d2-fedf645328a9');

-- 3.5. Деактивация дубля B. Строка УЖЕ is_active=false, slug=null — no-op.
--      Гард: не деактивируем, пока на строке остались переносимые ссылки
--      (история/планы/банк билетов); 2 конфликтных student_academic_states
--      осознанно остаются (§3.4) и деактивацию не блокируют.
--      Ожидается: UPDATE 0 (already-done).
update public.subjects s
set is_active = false,
    slug      = null
where s.id = 'b1000000-0000-4000-8000-000000000003'
  and (s.is_active or s.slug is not null)
  and not exists (select 1 from public.academic_progress_history h where h.subject_id = s.id)
  and not exists (select 1 from public.ai_study_plan_items i where i.subject_id = s.id)
  and not exists (select 1 from public.ticket_banks b where b.subject_id = s.id);

-- 3.6. НЕ трогаем:
--      * ai_study_plans.context_snapshot (2 плана: 419a75c2…, 437182d4…) —
--        historical JSONB-снимок, внутри context_snapshot.recommendations[1..2].subject_id
--        ссылается на b1000000-…-0003. Это запись «как было на момент генерации»,
--        не живая ссылка; переписывать историю не нужно (при желании — отдельным
--        скриптом с бэкапом).

-- -----------------------------------------------------------------------------
-- 4. POSTFLIGHT (внутри транзакции, до rollback)
-- -----------------------------------------------------------------------------

-- 4.1. Строки subjects после: оба дубля is_active=false, slug=null; канон без изменений.
--      Ожидается: 3 строки, как в 0.1.
select id, name, slug, is_active, total_hours, control_type
from public.subjects
where id in ('6957e370-029e-4a9d-a6d2-fedf645328a9',
             '6949a72f-7434-471d-b549-96217e0e4cce',
             'b1000000-0000-4000-8000-000000000003')
order by is_active desc, id;

-- 4.2. Счётчики после + сверка «канон вырос ровно на перенесённое».
--      canon_before — из бэкапа ссылок: сохранено = сколько строк было на дубле
--      (saved_before), left_on_dup — сколько осталось, moved = saved_before - left.
--      Ожидается:
--        curriculum_plan            canon 2    (было 1,  moved 1)
--        curriculum_items           canon 20   (было 19, moved 1)
--        ticket_banks               canon 1    (было 0,  moved 1)
--        academic_progress_history  canon 441  (было 357, moved 84)
--        ai_study_plan_items        canon 2    (было 0,  moved 2)
--        student_academic_states    canon 62   (было 60, moved 2; 2 конфликтные
--                                               остались на дубле B)
select 'curriculum_plan' as tbl,
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'curriculum_plan') as saved_before,
       (select count(*)::int from public.curriculum_plan where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')) as left_on_dups,
       (select count(*)::int from public.curriculum_plan where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as canon_after,
       (select count(*)::int from public.curriculum_plan where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'curriculum_plan')
         + (select count(*)::int from public.curriculum_plan where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'))
         as canon_expected_check_1
union all
select 'curriculum_items',
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'curriculum_items'),
       (select count(*)::int from public.curriculum_items where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')),
       (select count(*)::int from public.curriculum_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.curriculum_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'curriculum_items')
         + (select count(*)::int from public.curriculum_items where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'))
union all
select 'ticket_banks',
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'ticket_banks'),
       (select count(*)::int from public.ticket_banks where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')),
       (select count(*)::int from public.ticket_banks where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.ticket_banks where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'ticket_banks')
         + (select count(*)::int from public.ticket_banks where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'))
union all
select 'academic_progress_history',
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'academic_progress_history'),
       (select count(*)::int from public.academic_progress_history where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')),
       (select count(*)::int from public.academic_progress_history where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.academic_progress_history where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'academic_progress_history')
         + (select count(*)::int from public.academic_progress_history where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'))
union all
select 'ai_study_plan_items',
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'ai_study_plan_items'),
       (select count(*)::int from public.ai_study_plan_items where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')),
       (select count(*)::int from public.ai_study_plan_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.ai_study_plan_items where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'ai_study_plan_items')
         + (select count(*)::int from public.ai_study_plan_items where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'))
union all
select 'student_academic_states',
       (select count(*)::int from public._backup_subjects_307_links where table_name = 'student_academic_states'),
       (select count(*)::int from public.student_academic_states where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003')),
       (select count(*)::int from public.student_academic_states where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9'),
       (select count(*)::int from public.student_academic_states where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9')
         - (select count(*)::int from public._backup_subjects_307_links where table_name = 'student_academic_states')
         + (select count(*)::int from public.student_academic_states where subject_id in ('6949a72f-7434-471d-b549-96217e0e4cce','b1000000-0000-4000-8000-000000000003'));
-- Пояснение к колонке canon_expected_check_1: canon_after − saved_before + left_on_dups —
-- «сколько было бы на каноне, если бы ничего не переносили». Если перенос прошёл ровно,
-- canon_after = canon_before + (saved_before − left_on_dups), т.е.
-- canon_after − saved_before + left_on_dups = canon_before (из 0.2). Сравнить глазами:
--   curriculum_plan 1, curriculum_items 19, ticket_banks 0,
--   academic_progress_history 357, ai_study_plan_items 0, student_academic_states 60.

-- 4.3. Активная строка со slug 'physiology' ровно одна; активных дублей слага нет.
--      Ожидается: active_physiology_rows=1, строки дублей — 0.
select count(*)::int as active_physiology_rows
from public.subjects
where is_active and slug = 'physiology';

select slug, count(*)::int as n
from public.subjects
where is_active and slug is not null
group by slug
having count(*) > 1;

-- 4.4. Что осознанно осталось на дублях (ожидается):
--   * subject_gradebook_entries дубля A: 1 (5f52dcb1…, 180 ч / Экзамен);
--   * student_academic_states дубля B: 2 (конфликтные пользователи);
--   * ai_study_plans (JSONB-снимки): 2.
select 'subject_gradebook_entries_dup_a' as what, count(*)::int as n
from public.subject_gradebook_entries where subject_id = '6949a72f-7434-471d-b549-96217e0e4cce'
union all
select 'student_academic_states_dup_b', count(*)::int
from public.student_academic_states where subject_id = 'b1000000-0000-4000-8000-000000000003'
union all
select 'ai_study_plans_jsonb_snapshots', count(*)::int
from public.ai_study_plans p
where p.context_snapshot::text like '%b1000000-0000-4000-8000-000000000003%';

-- 4.5. Контент канона не пострадал (контрольные числа до = после).
--      Ожидается: questions 3417, tests 78, modules 7, materials 34, exam_questions 118.
select (select count(*)::int from public.questions where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as questions,
       (select count(*)::int from public.tests where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as tests,
       (select count(*)::int from public.modules where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as modules,
       (select count(*)::int from public.materials where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as materials,
       (select count(*)::int from public.exam_questions where subject_id = '6957e370-029e-4a9d-a6d2-fedf645328a9') as exam_questions;

-- -----------------------------------------------------------------------------
-- 5. ОТКАТ (после применения, вручную; в черновике закомментирован)
-- -----------------------------------------------------------------------------
-- Бэкапы: public._backup_subjects_307 (2 строки subjects), public._backup_subjects_307_links
-- (93 строки ссылок с old_subject_id/old_target_id и полным row_json).
--
-- begin;
-- update public.curriculum_plan c set subject_id = l.old_subject_id, updated_at = now()
--   from public._backup_subjects_307_links l
--  where l.table_name = 'curriculum_plan' and l.row_id = c.id;
-- update public.curriculum_items i set subject_id = l.old_subject_id, updated_at = now()
--   from public._backup_subjects_307_links l
--  where l.table_name = 'curriculum_items' and l.row_id = i.id;
-- update public.ticket_banks b set subject_id = l.old_subject_id, updated_at = now()
--   from public._backup_subjects_307_links l
--  where l.table_name = 'ticket_banks' and l.row_id = b.id;
-- update public.academic_progress_history h set subject_id = l.old_subject_id
--   from public._backup_subjects_307_links l
--  where l.table_name = 'academic_progress_history' and l.row_id = h.id;
-- update public.ai_study_plan_items i set subject_id = l.old_subject_id
--   from public._backup_subjects_307_links l
--  where l.table_name = 'ai_study_plan_items' and l.row_id = i.id;
-- update public.student_academic_states a
--    set subject_id = l.old_subject_id, target_id = l.old_target_id, updated_at = now()
--   from public._backup_subjects_307_links l
--  where l.table_name = 'student_academic_states' and l.row_id = a.id;
-- -- строки subjects не менялись (уже были is_active=false, slug=null); если бы менялись:
-- -- update public.subjects s set is_active = b.is_active, slug = b.slug
-- --   from public._backup_subjects_307 b where b.id = s.id;
-- -- затем (по желанию) убрать бэкап-таблицы:
-- -- drop table if exists public._backup_subjects_307_links;
-- -- drop table if exists public._backup_subjects_307;
-- commit;
-- -----------------------------------------------------------------------------

rollback;
