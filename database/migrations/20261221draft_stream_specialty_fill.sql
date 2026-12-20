-- 20261221 · ЧЕРНОВИК (pack-227, волна 23): OS-CAT-05 — заполнить groups.stream/semester и subjects.specialty_slug.
--
-- НЕ ПРИМЕНЯТЬ без ревью. Файл обёрнут в begin; … rollback; — при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного применения). Отчёт: docs/STREAM-SPECIALTY-FILL-2026-12-21.md
--
-- Что и почему (снимок прод-БД 2026-12-21, SELECT-ы; отчёт — §1–§3):
--   public.specialties: 1 строка — 'mbh' = 30.05.01 «Медицинская биохимия». Других специальностей в БД нет.
--   public.curriculum_plan (применён pack-196): 106 позиций, у ВСЕХ specialty_slug = 'mbh',
--     stream = null, subject_id заполнен у всех 106 и указывает на 106 РАЗНЫХ строк public.subjects (1:1).
--   public.groups: 4 строки.
--     * МБХ-201 (id …0002), активна, specialty_slug 'mbh', course 2, semester 3 — семестр УЖЕ заполнен;
--     * МБ-301  (id …0001), активна, specialty_slug 'mbh', course 4, semester NULL, admission_year 2023;
--     * «лд» (code 67) и «пар» (code ре) — неактивные обрубки без курса/семестра/специальности.
--   public.subjects: 114 строк; specialty_slug 'mbh' уже у 3 (гистология 2/3 активна, гистология 2/4 неактивна,
--     теория вероятности 2/3 активна), NULL у 111.
--
-- ПРАВИЛА ЗАПОЛНЕНИЯ (ничего не перезатираем: везде WHERE … IS NULL; ожидания — по снимку 2026-12-21):
--   П1. groups.semester: МБ-301 → 7. Основание: 2026/2027 уч.год, текущая сессия — 2 курс, 3 семестр
--       (public.academic_sessions.is_current; academic_calendar_periods 'theoretical' is_current, осень 2026/27),
--       т.е. сейчас НЕЧЁТНЫЙ (осенний) семестр = 2N-1; 4 курс → 7. Сходится с admission_year 2023
--       (2023/24 — 1 курс, 2026/27 — 4-й) и с curriculum_plan (у 4 курса семестры 7 и 8, у 2 курса — 3 и 4).
--       МБХ-201: semester уже = 3 — не трогаем (ожидаем 0 строк UPDATE).
--   П2. groups.stream: НЕ заполняется. По модели public.curriculum_plan stream IS NULL = «общий поток»;
--       активных групп две и каждая — единственная в своём (специальность, курс, семестр):
--       МБХ-201 (mbh/2/3) и МБ-301 (mbh/4/7, после П1). Параллельных групп нет → ярлык потока
--       не придумываем, null и есть «общий поток». Preflight п.4 падает, если появится >1 активной
--       группы в одном (спец, курс, сем) с stream IS NULL: тогда сначала назначить stream и
--       завести потоковые позиции в curriculum_plan (сейчас stream = null у всех 106 позиций).
--       Шаблон будущей покомандной разметки — в комментарии к блоку 1.2.
--   П3. Неактивные группы «лд»/«пар» — НЕ трогаем: курс/семестр/специальность null, без курса semester
--       не выводится. Это кандидат на чистку CURR-09, а не на догадку.
--   П4. subjects.specialty_slug — три правила, все по связи с public.curriculum_plan:
--       2.1 основное: строка subjects привязана к позиции плана (curriculum_plan.subject_id = subjects.id)
--           и имеет specialty_slug IS NULL → берёт specialty_slug позиции плана. Ожидаемо 103 строки.
--       2.2 дубль без прямой привязки: subjects.specialty_slug IS NULL, прямой привязки к плану нет,
--           но (lower(btrim(name)), course_number, semester) совпадает ровно с одной позицией плана
--           → берёт её specialty_slug. Ожидаемо 1 строка (неактивный дубль «Элективные курсы…» 2/3,
--           a80528cd-…; позиция плана 2/3 привязана к активному двойнику 1a50a79e-…).
--       2.3 кафедральные контейнеры 2 курса/3 семестра: активные subjects со slug 'math' и 'physics'
--           (в curriculum_plan НЕ входят; часы — донорские из плана, см. docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md)
--           → 'mbh'. Явно по двум id/slug, при условии, что в public.specialties ровно одна строка 'mbh'.
--           Решение владельца по BL-3 (признать ли контейнеры позициями плана) ещё не принято:
--           если оно будет «нет» — блок 2.3 удалить перед применением (тогда ожидается 104, а не 106).
--       Не заполняются (остаются NULL, 5 строк): 4 плейсхолдера b1000000-…-0001..0004 (Биохимия, Анатомия,
--       Физиология, Микробиология — без курса/семестра, неактивны, в плане им соответствия нет) и
--       строка «нг» (1 курс, semester null). Это CURR-09, не данные плана.
--   ВАЖНЫЙ ПОБОЧНЫЙ ЭФФЕКТ (см. отчёт §5): после заполнения все предметы получают specialty_slug,
--     и workers/api/src/routes/tests/shared.ts:118-147 (accessibleSubjectIds) начнёт требовать активное
--     членство в активной группе той же специальности для ВСЕХ предметов (каталог/банки тестов,
--     AI-разбор): сейчас specialty_slug заполнен у 3 строк и гейт касается 3 предметов (47 опубл. тестов
--     из 248), после — 106 строк и 248 тестов; активное mbh-членство есть у 10 из 40 users.
--     Применять ТОЛЬКО после решения по гейту (обход для staff/учителей или «нет членства — нет ограничения»).
--     Настоящий черновик гейт не меняет.
--
-- Dry-run на прод-БД (begin → блоки → postflight → rollback, 2026-12-21): см. отчёт, §4.

begin;

-- =====================================================================================
-- 0. PREFLIGHT (guards). Любое несовпадение — exception, транзакция прерывается.
-- =====================================================================================
do $pre$
declare
  v_cur_course int;
  v_cur_sem    int;
  v_n          int;
begin
  -- 0.1 Специальность в БД ровно одна — 'mbh'.
  if (select count(*) from public.specialties) <> 1
     or not exists (select 1 from public.specialties where slug = 'mbh') then
    raise exception 'pack-227 preflight: expected exactly one specialty ''mbh'' in public.specialties, got: %',
      (select string_agg(slug, ', ' order by slug) from public.specialties);
  end if;

  -- 0.2 В плане есть нужные пары курс/семестр (2/3 — для контекста, 4/7 — для МБ-301).
  if not exists (select 1 from public.curriculum_plan where specialty_slug = 'mbh' and course_number = 2 and semester = 3)
     or not exists (select 1 from public.curriculum_plan where specialty_slug = 'mbh' and course_number = 4 and semester = 7) then
    raise exception 'pack-227 preflight: curriculum_plan has no expected mbh positions for 2/3 or 4/7';
  end if;

  -- 0.3 Текущая сессия — осенняя (нечётный семестр), формула для groups.semester = 2N-1.
  select course_number, semester into v_cur_course, v_cur_sem
    from public.academic_sessions where is_current order by created_at desc limit 1;
  if v_cur_sem is null then
    raise exception 'pack-227 preflight: no is_current row in public.academic_sessions';
  end if;
  if v_cur_sem % 2 = 0 then
    raise exception 'pack-227 preflight: current session is % (course %), spring — semester rule 2N-1 for groups must be re-checked',
      v_cur_sem, v_cur_course;
  end if;

  -- 0.4 В одном (спец, курс, семестр) не больше одной активной группы с stream IS NULL
  --     (иначе null уже неоднозначен и поток нужно назначать вручную).
  select count(*) into v_n from (
    select 1
      from public.groups
     where is_active and specialty_slug is not null and course_number is not null and semester is not null and stream is null
     group by specialty_slug, course_number, semester
    having count(*) > 1
  ) d;
  if v_n > 0 then
    raise exception 'pack-227 preflight: % (specialty, course, semester) tuple(s) have >1 active group with stream IS NULL — assign stream first', v_n;
  end if;

  -- 0.5 Исходное состояние МБХ-201 (2 курс, семестр 3 уже стоит) — снимок 2026-12-21.
  if not exists (select 1 from public.groups where code = 'МБХ-201' and is_active and course_number = 2 and semester = 3) then
    raise exception 'pack-227 preflight: expected active group МБХ-201 with course_number 2 and semester 3';
  end if;

  -- 0.6 Привязка плана 1:1 и однозначна: ни одна строка subjects не связана с позициями разных специальностей.
  select count(*) into v_n from (
    select subject_id from public.curriculum_plan where subject_id is not null
     group by subject_id having count(distinct specialty_slug) > 1
  ) d;
  if v_n > 0 then
    raise exception 'pack-227 preflight: % subject(s) linked to curriculum_plan positions of different specialties', v_n;
  end if;

  raise notice 'pack-227 preflight ok: current session %/%, curriculum_plan=%, subjects spec=%, null=%',
    v_cur_course, v_cur_sem,
    (select count(*) from public.curriculum_plan),
    (select count(*) from public.subjects where specialty_slug is not null),
    (select count(*) from public.subjects where specialty_slug is null);
end $pre$;

-- =====================================================================================
-- 1. groups: semester (П1) и stream (П2)
-- =====================================================================================

-- 1.1 МБ-301 (4 курс, активна): semester = 7 (осенний семестр 4 курса, 2N-1; см. П1). Только NULL.
update public.groups g
   set semester = 7
 where g.id = 'a1000000-0000-4000-8000-000000000001'
   and g.code = 'МБ-301'
   and g.specialty_slug = 'mbh'
   and g.course_number = 4
   and g.is_active
   and g.semester is null;

-- 1.1a МБХ-201: semester уже 3 (снимок 2026-12-21) — UPDATE не нужен, и он был бы no-op при `semester is null`.
--      Если на момент применения семестр окажется NULL — это другая исходная ситуация: preflight 0.5 упадёт.

-- 1.2 groups.stream — намеренно НЕТ UPDATE: stream IS NULL = «общий поток» (модель curriculum_plan),
--     каждая активная группа единственная в своём (mbh, курс, семестр) → ярлык не нужен (П2).
--     Шаблон на будущее (когда в одном (спец, курс, семестр) появятся 2+ активные группы):
--       -- update public.groups set stream = 'поток-1'
--       --  where id = '<uuid группы>' and specialty_slug = 'mbh' and stream is null;
--       -- update public.groups set stream = 'поток-2'
--       --  where id = '<uuid группы>' and specialty_slug = 'mbh' and stream is null;
--     и тогда же — потоковые позиции в public.curriculum_plan с тем же stream (сейчас таких нет).

-- =====================================================================================
-- 2. subjects.specialty_slug (П4), только строки с specialty_slug IS NULL
-- =====================================================================================

-- 2.1 Из позиции учебного плана по прямой привязке curriculum_plan.subject_id = subjects.id.
--     Ожидаемо: 103 строки (106 привязанных, у 3 специальность уже стояла).
update public.subjects s
   set specialty_slug = p.specialty_slug
  from (
    select subject_id, min(specialty_slug) as specialty_slug
      from public.curriculum_plan
     where subject_id is not null
     group by subject_id
    having count(distinct specialty_slug) = 1
  ) p
 where p.subject_id = s.id
   and s.specialty_slug is null;

-- 2.2 Запасное правило для дубля без прямой привязки: совпадение (lower(btrim(name)), course, semester)
--     ровно с одной специальностью плана. Ожидаемо: 1 строка (неактивный дубль «Элективные курсы…» 2/3).
update public.subjects s
   set specialty_slug = p.specialty_slug
  from (
    select lower(btrim(name)) as nm, course_number, semester, min(specialty_slug) as specialty_slug
      from public.curriculum_plan
     group by 1, 2, 3
    having count(distinct specialty_slug) = 1
  ) p
 where s.specialty_slug is null
   and not exists (select 1 from public.curriculum_plan cp where cp.subject_id = s.id)
   and s.course_number = p.course_number
   and s.semester = p.semester
   and lower(btrim(s.name)) = p.nm;

-- 2.3 Кафедральные контейнеры 2 курса/3 семестра (в плане их нет, см. BL-3): math, physics → 'mbh'.
--     Только при единственной специальности 'mbh' в public.specialties. Ожидаемо: 2 строки.
--     Решение владельца по BL-3 не принято — при «не признавать контейнеры» блок удалить (тогда 104, не 106).
update public.subjects s
   set specialty_slug = sp.slug
  from public.specialties sp
 where sp.slug = 'mbh'
   and s.specialty_slug is null
   and s.is_active
   and s.slug in ('math', 'physics')
   and s.course_number = 2
   and s.semester = 3;

-- =====================================================================================
-- 3. POSTFLIGHT (guards). Не сошлось ожидание снимка 2026-12-21 — exception и откат всей транзакции.
-- =====================================================================================
do $post$
declare
  v_null int;
  v_mbh  int;
  v_bad  int;
begin
  select count(*) into v_null from public.subjects where specialty_slug is null;
  if v_null <> 5 then
    raise exception 'pack-227 postflight: expected 5 subjects with specialty_slug IS NULL (snapshot 2026-12-21), got %', v_null;
  end if;

  select count(*) into v_mbh from public.subjects where specialty_slug = 'mbh';
  if v_mbh <> 109 then
    raise exception 'pack-227 postflight: expected 109 subjects with specialty_slug = ''mbh'' (snapshot 2026-12-21), got %', v_mbh;
  end if;

  -- каждая строка subjects, привязанная к позиции плана, несёт специальность этой позиции
  select count(*) into v_bad
    from public.subjects s
    join public.curriculum_plan p on p.subject_id = s.id
   where s.specialty_slug is distinct from p.specialty_slug;
  if v_bad <> 0 then
    raise exception 'pack-227 postflight: % subjects linked to curriculum_plan disagree with plan specialty_slug', v_bad;
  end if;

  if not exists (select 1 from public.groups where code = 'МБ-301' and semester = 7) then
    raise exception 'pack-227 postflight: group МБ-301 semester is not 7';
  end if;
  if not exists (select 1 from public.groups where code = 'МБХ-201' and semester = 3) then
    raise exception 'pack-227 postflight: group МБХ-201 semester is not 3';
  end if;

  -- неактивные обрубки «лд» (67) и «пар» (ре) не тронуты
  select count(*) into v_bad
    from public.groups
   where not is_active and code in ('67', 'ре')
     and (specialty_slug is not null or stream is not null or semester is not null or course_number is not null);
  if v_bad <> 0 then
    raise exception 'pack-227 postflight: % inactive stub group(s) were modified unexpectedly', v_bad;
  end if;

  raise notice 'pack-227 postflight ok: subjects null=%, mbh=%, groups: МБХ-201 sem=3, МБ-301 sem=7', v_null, v_mbh;
end $post$;

-- =====================================================================================
-- 4. Контрольные SELECT-ы после применения (оператору; в файле — комментарии):
--
-- select id, code, name, specialty_slug, course_number, semester, stream, is_active
--   from public.groups order by is_active desc, code;
--   -- ожидаемо: МБ-301 semester 7, МБХ-201 semester 3, stream null у всех, «лд»/«пар» неактивны и пусты
--
-- select coalesce(specialty_slug, '(null)') spec, count(*)::int n
--   from public.subjects group by 1 order by 2 desc;
--   -- ожидаемо: mbh 109 | (null) 5   (до: mbh 3 | (null) 111)
--
-- select s.id, s.name, s.slug, s.course_number, s.semester, s.is_active
--   from public.subjects s where s.specialty_slug is null order by s.name;
--   -- ожидаемо 5: нг; b1000000-…-0001..0004 (Биохимия, Анатомия, Физиология, Микробиология)
--
-- select count(*)::int linked, count(*) filter (where s.specialty_slug = p.specialty_slug)::int same_spec
--   from public.curriculum_plan p join public.subjects s on s.id = p.subject_id;
--   -- ожидаемо: 106 | 106
--
-- select s.slug, s.name, s.course_number, s.semester, s.is_active, s.specialty_slug
--   from public.subjects s where s.slug in ('math','physics') order by s.slug;
--   -- ожидаемо: оба mbh
-- =====================================================================================

-- =====================================================================================
-- 5. Откат (если файл применён после снятия begin/rollback; выполнять вручную):
--
-- begin;
--   -- 5.1 группы: вернуть МБ-301 semester в NULL (только если он именно 7)
--   update public.groups set semester = null
--    where id = 'a1000000-0000-4000-8000-000000000001' and semester = 7;
--
--   -- 5.2 предметы: снять 'mbh' со всех, кроме трёх, у которых он был до заполнения
--   --     (гистология 2/3, гистология 2/4, теория вероятности 2/3)
--   update public.subjects set specialty_slug = null
--    where specialty_slug = 'mbh'
--      and id <> all (array[
--        '977d78ca-7a58-4b0a-9e93-29d8e03f6946',
--        '6833cf01-249f-40ea-934f-c9848565bf22',
--        '5511de1a-ab0f-42e5-8385-b06c2440628d'
--      ]::uuid[]);
-- commit;
--   -- после отката: subjects mbh = 3, null = 111; МБ-301 semester = null
-- =====================================================================================

rollback;
