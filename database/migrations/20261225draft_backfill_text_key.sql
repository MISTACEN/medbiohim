-- =============================================================================
-- TEXTKEY-BACKFILL / pack-341 (волна 48, 25.12.2026):
-- дозаполнить public.questions.text_key у 63 живых вопросов, где он NULL
-- (из них 54 — source_key like 'portal_mc:chem-book-%').
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ.
-- Файл обёрнут в begin … rollback; (при применении заменить последний rollback
-- на commit). Прод-БД в рамках pack-341 НЕ менялась: только SELECT координатора
-- и расчёты по seeds/репозиторию. Применяет координатор после ревью и сверки
-- preflight/postflight (см. docs/TEXTKEY-BACKFILL-2026-12-25.md).
--
-- Зачем: docs/DUP-IN-TEST-Q-2026-12-25.md:37 (и §6.3) — у 11 вопросов в 5
-- «ложных» группах text_key IS NULL; group by без фильтра q.text_key is not null
-- склеивает РАЗНЫЕ вопросы через md5(NULL) = NULL (разный текст, одинаковый
-- эталон: :3-10:30/33 «213», :3-11:39/40 «Пиррол»,
-- :3-12:21/22/23 «лактим-лактамная», :3-13:48/51 «1,2,3,4»,
-- :3-4:B34-33/34 «A_E»). Это дефект бэкфила text_key, а не дубль; лечится
-- дозаполнением ключа, а не удалением связей.
--
-- Формула — ТА ЖЕ функция, что в бэкфиле У-749, дословно (не переписывать):
--   public.medbiohim_question_text_key(text)
--   database/migrations/20261219230100_question_text_key.sql:18-35
--     normalize(t, NFKC) → translate(A-ZА-ЯЁ → a-zа-яё) → replace('ё','е') →
--     regexp_replace(..., '[^0-9a-zа-я]', '', 'g')
--   и 1:1 с questionTextKey — src/shared/questions/question-key.ts:16-23,
--   паритет закреплён тестом src/shared/questions/__tests__/question-key.test.ts:11-30
--   (в шапке теста: «сверено запросом к БД, см. отчёт pack-43»).
-- text_key — это нормализованный ТЕКСТ (не хэш): миграция 20261219230100:41
-- пишет именно его; md5(text_key) стоит только в индексе
-- questions_subject_text_key_idx (20261219230100:47-48), т.к. длинный ключ не
-- влезает в btree-строку.
--
-- Замер координатора по прод-БД 25.12.2026 (SELECT):
--   * text_key is null: всего 63; из них живых (is_published, archived_at is null): 63;
--     portal_mc:chem-book-%: 54;
--   * 11 из 63 — группы из §6.3 отчёта-источника:
--     portal_mc:chem-book-3-4:B34-33/34, :3-10:30/33, :3-11:39/40,
--     :3-12:21/22/23, :3-13:48/51.
--
-- Почему NULL (по репозиторию): колонка и функция появились 19.12.2026
-- (20261219230100, применена — docs/MIGRATION-LEDGER-2026-12-20.md:171), а
-- импортёры пишут вопросы БЕЗ text_key — триггера/дефолта на колонке нет:
--   * tools/content/import_mc_tests.mjs:254-259 — insert в public.questions
--     без text_key (именно он льёт seeds/content/portals/mc-*.json, :58, и даёт
--     source_key 'portal_mc:<fileId>:<qid>', :192, т.е. chem-book-%);
--   * tools/chem/import_archive_db.mjs:230-231 — то же;
--   * tools/chem/add_missing_from_methodichka.py:105-107 — то же;
--   * tools/chem/apply_methodichki_gaps.mjs:151-154 — то же;
--   * tools/content/add_missing_chem.py:120-122 — то же.
-- Бэкфил 19.12 прошёл по существовавшим тогда строкам (update … where text_key
-- is null, 20261219230100:40-42); строки, импортированные позже (chem-book
-- перезаливали 23-24.12, docs/CHEM-BOOK-SEEDS-312-2026-12-23.md,
-- docs/CHEM-BOOK-312-BADANS-2026-12-24.md), остались с NULL.
--
-- Что меняется: только public.questions.text_key у строк, где он NULL
-- (ожидается 63), значением public.medbiohim_question_text_key(text).
-- Что НЕ трогается:
--   * text, answer, options, media, is_published, archived_at, source_key,
--     subject_id/topic_id/module_id — не меняются;
--   * text_key непустых строк не пересчитывается (update идёт строго по
--     бэкапу и только при text_key is null);
--   * связи test_questions и tests — не меняются (дубли связей — pack-332,
--     20261225draft_unlink_dup_in_test_questions.sql:22-27; там 5 «ложных»
--     групп исключает фильтр text_key is not null, и после этого бэкфила
--     они перестанут быть ложными сами собой — но их разбор не в этом файле);
--   * seeds/** и код — не трогаются (долг: добавить text_key в импортёры —
--     отдельная задача, см. отчёт).
--
-- Идемпотентность: бэкап — if not exists + on conflict (id) do nothing;
-- guard допускает 63 (первый прогон) и 0 (уже применено → notice + return);
-- UPDATE идёт по id из бэкап-таблицы и только при text_key is null, повторно
-- даёт UPDATE 0.
--
-- Ожидаемые счётчики:
--   БЭКАП                    INSERT 0 63 (повтор — INSERT 0 0)
--   PREFLIGHT 1  63 / 63 / 54 / 0 / 63 / 63 / 0
--                (null_total / null_live / null_chem_book / null_empty_text /
--                 backup_rows / backup_old_null / backup_empty_key)
--   GUARD                    63 или 0 (иначе exception ДО UPDATE)
--   UPDATE                   UPDATE 63 (повтор — UPDATE 0)
--   POSTFLIGHT 1  0 / 63 / 0 / 54 / 63
--                (null_left / backup_with_key / key_not_formula /
--                 chem_book_with_key / backup_rows)
--   POSTFLIGHT 2 новый дублей 0 → notice; > 0 → warning (НЕ exception).
--                По снимку 22.12 (scratch/cycle33/questions-all.json) прогноз —
--                до 7 групп, см. docs/TEXTKEY-BACKFILL-2026-12-25.md §7;
--                поэтому это warning, а не exception.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений). Бэкапятся ВСЕ строки с text_key is null
--    (их 63, все живые): id + старый ключ + ключ, который будет записан.
--    Это и список 63 (перечислять uuid вручную не нужно: список берётся из БД
--    на момент запуска и замораживается в таблице), и основа точного отката.
--    Ожидается: CREATE TABLE / INSERT 0 63 (повторно — INSERT 0 0).
--    RLS + revoke как в 20261225draft_unlink_dup_in_test_questions.sql:216-217.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_textkey_341 (
  id uuid primary key,
  old_text_key text,
  new_text_key text,
  backed_up_at timestamptz not null default now()
);

alter table public._backup_textkey_341 enable row level security;
revoke all on public._backup_textkey_341 from anon, authenticated;

insert into public._backup_textkey_341 (id, old_text_key, new_text_key)
select q.id,
       q.text_key,
       public.medbiohim_question_text_key(q.text)
  from public.questions q
 where q.text_key is null
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): счётчики до изменений.
-- Ожидается: null_total = 63; null_live = 63; null_chem_book = 54;
--   null_empty_text = 0; backup_rows = 63; backup_old_null = 63;
--   backup_empty_key = 0.
-- null_empty_text — пустой/пробельный text (текст из одних пробелов);
-- backup_empty_key — нормализация дала пустую строку (ещё и «только
-- пунктуация/пробелы»: текст «…….» тоже даёт ''). Если > 0 — guard ниже
-- остановит ДО UPDATE: писать text_key = '' нельзя.
-- -----------------------------------------------------------------------------
with null_rows as (
  select q.*
    from public.questions q
   where q.text_key is null
)
select (select count(*)::int from null_rows)                                                     as null_total,
       (select count(*)::int from null_rows where is_published and archived_at is null)          as null_live,
       (select count(*)::int from null_rows where source_key like 'portal_mc:chem-book-%')       as null_chem_book,
       (select count(*)::int from null_rows where btrim(coalesce(text, '')) = '')                as null_empty_text,
       (select count(*)::int from public._backup_textkey_341)                                    as backup_rows,
       (select count(*)::int from public._backup_textkey_341 where old_text_key is null)         as backup_old_null,
       (select count(*)::int from public._backup_textkey_341
         where coalesce(btrim(new_text_key), '') = '')                                           as backup_empty_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): кто эти 63 по префиксу source_key.
-- Ожидается: portal_mc:chem-book-3-* = 54 строками (по банкам), остальные ~9 —
-- прочими префиксами (их координатор называл только числом; см. отчёт §4).
-- -----------------------------------------------------------------------------
select coalesce(substring(q.source_key from '^(portal_mc:chem-book-[0-9-]+)'),
                split_part(coalesce(q.source_key, '(нет source_key)'), ':', 1)) as src_prefix,
       count(*)::int                                                        as n
  from public.questions q
 where q.text_key is null
 group by 1
 order by 2 desc, 1;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3 (только чтение): список 63 — сохранить вывод ДО применения
-- (это же ручной список для отката, если бэкап-таблицы не будет).
-- Ожидается 63 строки: id | source_key | is_published | archived | created_at |
--   new_text_key | new_text_key_md5 | text_head.
-- Среди них 11 из §6.3 отчёта-источника (см. шапку) и 54 с
-- source_key like 'portal_mc:chem-book-%'.
-- -----------------------------------------------------------------------------
select q.id,
       q.source_key,
       q.is_published,
       (q.archived_at is not null)             as archived,
       q.created_at,
       b.new_text_key,
       md5(b.new_text_key)                     as new_text_key_md5,
       left(q.text, 80)                        as text_head
  from public._backup_textkey_341 b
  join public.questions q on q.id = b.id
 order by q.source_key nulls last, q.id;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 4 (только чтение): группы дублей среди ЖИВЫХ вопросов с непустым
-- text_key по (md5(text_key), coalesce(btrim(answer),''), coalesce(media::text,'null')).
-- Критерий — как в 20261225draft_unlink_dup_in_test_questions.sql:322,329,
-- но без привязки к тесту (здесь — весь банк). Просто число «до»: сравнить
-- с POSTFLIGHT 2 «после». Ассерта нет: число зависит от состояния БД, а не от
-- брифа (в отчёте оно не замерялось).
-- -----------------------------------------------------------------------------
select count(*)::int                                        as dup_groups_live_before,
       coalesce(sum(c), 0)::int                             as links_in_dup_groups_before
  from (
    select md5(q.text_key)                     as tk,
           coalesce(btrim(q.answer), '')       as ans,
           coalesce(q.media::text, 'null')     as med,
           count(*)                            as c
      from public.questions q
     where q.is_published and q.archived_at is null
       and q.text_key is not null
     group by md5(q.text_key), coalesce(btrim(q.answer), ''), coalesce(q.media::text, 'null')
    having count(*) > 1
  ) d;

-- -----------------------------------------------------------------------------
-- GUARD: 63 (первый прогон) или 0 (уже применено); иначе exception ДО UPDATE.
-- Дополнительно до UPDATE проверяется то, без чего UPDATE был бы неверным:
--   * функция public.medbiohim_question_text_key(text) существует;
--   * среди 63 null-строк все 63 живые (как в замере координатора);
--   * в бэкап-таблице ровно 63 строки и в ней есть КАЖДАЯ null-строка
--     (UPDATE идёт по id из бэкапа — пропуск оставил бы дыру);
--   * ни у одной из 63 нормализованный ключ не пустой.
-- -----------------------------------------------------------------------------
do $$
declare
  n_null           int;
  n_live_null      int;
  n_backup         int;
  n_missing_backup int;
  n_empty_key      int;
begin
  if to_regprocedure('public.medbiohim_question_text_key(text)') is null then
    raise exception 'pack-341: функции public.medbiohim_question_text_key(text) нет (миграция 20261219230100 не применена?) — остановка до UPDATE';
  end if;

  select count(*)::int into n_null
    from public.questions q
   where q.text_key is null;

  if n_null = 0 then
    raise notice 'pack-341: вопросов с text_key is null — 0; всё уже заполнено, UPDATE не нужен';
    return;
  end if;

  if n_null <> 63 then
    raise exception 'pack-341: ожидалось 63 вопросов с text_key is null (или 0 — если уже применено), найдено % — остановка до UPDATE', n_null;
  end if;

  select count(*)::int into n_live_null
    from public.questions q
   where q.text_key is null
     and q.is_published
     and q.archived_at is null;
  if n_live_null <> 63 then
    raise exception 'pack-341: среди 63 вопросов с text_key is null живых (is_published, archived_at is null) — %, ожидалось 63 — остановка до UPDATE', n_live_null;
  end if;

  select count(*)::int into n_backup
    from public._backup_textkey_341;
  if n_backup <> 63 then
    raise exception 'pack-341: в бэкап-таблице public._backup_textkey_341 % строк вместо 63 — остановка до UPDATE', n_backup;
  end if;

  select count(*)::int into n_missing_backup
    from public.questions q
   where q.text_key is null
     and not exists (select 1 from public._backup_textkey_341 b where b.id = q.id);
  if n_missing_backup <> 0 then
    raise exception 'pack-341: % вопросов с text_key is null нет в бэкап-таблице — UPDATE их бы пропустил, остановка до UPDATE', n_missing_backup;
  end if;

  select count(*)::int into n_empty_key
    from public._backup_textkey_341 b
   where coalesce(btrim(b.new_text_key), '') = '';
  if n_empty_key <> 0 then
    raise exception 'pack-341: у % из 63 нормализованный ключ пустой (текст пустой/пробельный/только пунктуация) — text_key = '''' писать нельзя, остановка до UPDATE, эти строки решать вручную', n_empty_key;
  end if;

  raise notice 'pack-341: guard пройден — null-строк 63 (все 63 живые), в бэкапе 63, пустых ключей 0';
end $$;

-- -----------------------------------------------------------------------------
-- 1. UPDATE: ровно строки бэкапа и только с text_key is null.
--    Значение — та же функция, что считала new_text_key в бэкапе.
--    Ожидаемый rowCount: UPDATE 63 (при повторном прогоне — UPDATE 0).
-- -----------------------------------------------------------------------------
update public.questions q
   set text_key = public.medbiohim_question_text_key(q.text)
  from public._backup_textkey_341 b
 where q.id = b.id
   and q.text_key is null;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1: счётчики после изменений.
-- Ожидается: null_left = 0; backup_with_key = 63; key_not_formula = 0;
--   chem_book_with_key = 54; backup_rows = 63.
-- key_not_formula — у скольких из 63 записанный text_key не равен
-- medbiohim_question_text_key(text) (должно быть 0: формула одна).
-- -----------------------------------------------------------------------------
select (select count(*)::int
          from public.questions q
         where q.text_key is null)                                                        as null_left,
       (select count(*)::int
          from public._backup_textkey_341 b
          join public.questions q on q.id = b.id
         where btrim(coalesce(q.text_key, '')) <> '')                                     as backup_with_key,
       (select count(*)::int
          from public._backup_textkey_341 b
          join public.questions q on q.id = b.id
         where q.text_key is distinct from public.medbiohim_question_text_key(q.text))    as key_not_formula,
       (select count(*)::int
          from public._backup_textkey_341 b
          join public.questions q on q.id = b.id
         where q.source_key like 'portal_mc:chem-book-%'
           and btrim(coalesce(q.text_key, '')) <> '')                                     as chem_book_with_key,
       (select count(*)::int from public._backup_textkey_341)                             as backup_rows;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: появились ли НОВЫЕ дубли (md5(text_key), btrim(answer), media)
-- среди живых после бэкфила. Группа «новая», если в ней есть хотя бы одна из
-- 63 бэкапленных строк (до бэкфила у них был NULL, и в группы они попадать не
-- могли; всё, что теперь с ними в одной группе, — следствие бэкфила).
-- Ожидается: new_dup_groups_with_backfilled = 0; увы, по снимку 22.12
--   (scratch/cycle33/questions-all.json) прогноз — 7 групп (8 пар) среди ЖИВЫХ
--   строк: chem-book-3-4:B34-61 ↔ dvgmu-2016-p1-3.4:61, :B34-35 ↔
--   dvgmu-2016-p1-3.4:35, :3-12:29 ↔ dvgmu-2016-p1-3.12:29 +
--   chem-archive:t-geterotsikly:22, :3-12:30 ↔ dvgmu-2016-p1-3.12:30,
--   :3-11:16 ↔ dvgmu-2016-p1-3.11:16, :3-11:18 ↔ dvgmu-2016-p1-3.11:18,
--   :3-10:49 ↔ chem-part1-t3_10-q019 (docs/TEXTKEY-BACKFILL-2026-12-25.md §7).
--   Поэтому POSTFLIGHT 2b — warning, не exception; dup_groups_live_after
--   сравнить с dup_groups_live_before из PREFLIGHT 4 (ожидается прирост 7).
-- -----------------------------------------------------------------------------
with grp as (
  select md5(q.text_key)                     as tk,
         coalesce(btrim(q.answer), '')       as ans,
         coalesce(q.media::text, 'null')     as med,
         count(*)::int                       as c
    from public.questions q
   where q.is_published and q.archived_at is null
     and q.text_key is not null
   group by md5(q.text_key), coalesce(btrim(q.answer), ''), coalesce(q.media::text, 'null')
  having count(*) > 1
),
touched as (
  select distinct md5(q.text_key)                    as tk,
         coalesce(btrim(q.answer), '')              as ans,
         coalesce(q.media::text, 'null')            as med
    from public.questions q
    join public._backup_textkey_341 b on b.id = q.id
   where q.is_published and q.archived_at is null
     and q.text_key is not null
)
select (select count(*)::int from grp)                                          as dup_groups_live_after,
       (select coalesce(sum(c), 0)::int from grp)                               as links_in_dup_groups_after,
       (select count(*)::int from grp g join touched t
           on t.tk = g.tk and t.ans = g.ans and t.med = g.med)                  as new_dup_groups_with_backfilled,
       (select coalesce(sum(g.c), 0)::int from grp g join touched t
           on t.tk = g.tk and t.ans = g.ans and t.med = g.med)                  as new_dup_rows;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2b: предупреждение, если новые дубли всё-таки появились.
-- НЕ exception (бриф: «если появились — предупреждение, не exception»):
-- постфактум не блокируем, но громко сообщаем в лог миграции.
-- -----------------------------------------------------------------------------
do $$
declare
  n_new_groups int;
  n_new_rows   int;
begin
  with grp as (
    select md5(q.text_key)                     as tk,
           coalesce(btrim(q.answer), '')       as ans,
           coalesce(q.media::text, 'null')     as med,
           count(*)::int                       as c
      from public.questions q
     where q.is_published and q.archived_at is null
       and q.text_key is not null
     group by md5(q.text_key), coalesce(btrim(q.answer), ''), coalesce(q.media::text, 'null')
    having count(*) > 1
  ),
  touched as (
    select distinct md5(q.text_key)                  as tk,
           coalesce(btrim(q.answer), '')            as ans,
           coalesce(q.media::text, 'null')          as med
      from public.questions q
      join public._backup_textkey_341 b on b.id = q.id
     where q.is_published and q.archived_at is null
       and q.text_key is not null
  )
  select count(*)::int, coalesce(sum(g.c), 0)::int
    into n_new_groups, n_new_rows
    from grp g
    join touched t on t.tk = g.tk and t.ans = g.ans and t.med = g.med;

  if n_new_groups > 0 then
    raise warning 'pack-341: после бэкфила text_key появились НОВЫЕ группы дублей по (md5(text_key), btrim(answer), media): групп %, строк % — разобрать отдельно (docs/TEXTKEY-BACKFILL-2026-12-25.md §7), миграция не откатывается автоматически', n_new_groups, n_new_rows;
  else
    raise notice 'pack-341: новых дублей по (md5(text_key), btrim(answer), media) не появилось';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2c (только чтение): состав новых групп — кто с кем в одной группе
-- (md5(text_key), btrim(answer), media) среди живых, если в группе есть хотя бы
-- одна из 63 бэкапленных строк. Ожидается 0 строк; по снимку 22.12 прогноз —
-- 7 строк (состав — в docs/TEXTKEY-BACKFILL-2026-12-25.md §7). Пусто — хорошо;
-- непусто — список для разбора (это НЕ повод откатывать: ключ у строк был NULL
-- и без бэкфила, «новыми» дубли делает именно заполнение ключа).
-- -----------------------------------------------------------------------------
with live_q as (
  select q.id,
         q.source_key,
         q.text_key,
         coalesce(btrim(q.answer), '')        as ans,
         coalesce(q.media::text, 'null')      as med,
         (b.id is not null)                   as backfilled
    from public.questions q
    left join public._backup_textkey_341 b on b.id = q.id
   where q.is_published and q.archived_at is null
     and q.text_key is not null
),
grp as (
  select md5(text_key)                                        as tk,
         ans,
         med,
         count(*)::int                                        as c,
         count(*) filter (where backfilled)::int              as n_backfilled,
         string_agg(source_key, ' | ' order by source_key)    as members
    from live_q
   group by md5(text_key), ans, med
  having count(*) > 1
)
select g.tk,
       g.ans,
       g.med,
       g.c                                              as rows_in_group,
       g.n_backfilled,
       g.members
  from grp g
 where g.n_backfilled > 0
 order by g.tk, g.ans;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3 (справочно, без ассерта): есть ли у 63 теперь близнец по
-- text_key среди прочих строк questions — живой, архивный, черновой, или нет
-- никого. Категории не взаимоисключающие (у строки может быть и живой, и
-- архивный близнец): сравнивать с числом 63 каждую по отдельности нельзя.
-- Если twin_live > 0 — это ещё не дубль-связь, а кандидат на разбор
-- (сравнить answer и media; критерий дубля — POSTFLIGHT 2).
-- -----------------------------------------------------------------------------
with b as (
  select q.id, q.text_key
    from public.questions q
    join public._backup_textkey_341 bk on bk.id = q.id
)
select count(*)::int                                                                        as backfilled_with_key,
       count(*) filter (where exists (select 1 from public.questions y
                                        where y.id <> b.id and y.text_key = b.text_key
                                          and y.is_published and y.archived_at is null))    as twin_live,
       count(*) filter (where exists (select 1 from public.questions y
                                        where y.id <> b.id and y.text_key = b.text_key
                                          and y.archived_at is not null))                   as twin_archived,
       count(*) filter (where exists (select 1 from public.questions y
                                        where y.id <> b.id and y.text_key = b.text_key
                                          and y.archived_at is null and not y.is_published)) as twin_draft,
       count(*) filter (where not exists (select 1 from public.questions y
                                            where y.id <> b.id and y.text_key = b.text_key)) as no_twin
  from b;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 4: бэкап-таблица на месте и не изменилась — 63 строки, у всех
-- old_text_key is null (как и было до UPDATE).
-- -----------------------------------------------------------------------------
select count(*)::int                                          as backup_rows_after,
       count(*) filter (where old_text_key is null)::int      as backup_old_null,
       count(*) filter (where old_text_key is not null)::int  as backup_old_not_null
  from public._backup_textkey_341;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — из бэкап-таблицы (она остаётся в БД после commit).
--    Вернуть только тем строкам, у которых text_key всё ещё равен нашему
--    new_text_key (если после миграции ключ кто-то пересчитал — не затирать):
--      begin;
--      update public.questions q
--         set text_key = b.old_text_key
--        from public._backup_textkey_341 b
--       where q.id = b.id
--         and q.text_key is not distinct from b.new_text_key;   -- ожидается UPDATE 63
--      -- проверка: у всех 63 снова text_key is null
--      select count(*)::int as null_again
--        from public.questions q
--        join public._backup_textkey_341 b on b.id = q.id
--       where q.text_key is null;                                -- ожидается 63
--      commit;
--    После сверки бэкап-таблицу можно удалить отдельным шагом:
--      drop table public._backup_textkey_341;
--
-- 2) Если бэкап-таблицы уже нет — старый text_key у ВСЕХ 63 был NULL, поэтому
--    откат — это просто вернуть NULL по списку id (список — вывод PREFLIGHT 3
--    ДО применения; сохранить его):
--      begin;
--      update public.questions
--         set text_key = null
--       where id in ( ...63 id из PREFLIGHT 3... )
--         and text_key is not null;                              -- ожидается UPDATE 63
--      commit;
--    Формулу «обратно» считать не нужно: до миграции колонка была NULL у всех 63.
--
-- 3) Больше миграция ничего не меняет: text, answer, options, media,
--    is_published, archived_at, source_key, связи test_questions/tests — не
--    трогались, откат не требуется. Бэкап-таблица только читается.
-- =============================================================================
