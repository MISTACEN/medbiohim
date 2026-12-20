-- 20261220 · ЧЕРНОВИК (pack-196, волна 20): «полный каталог по учебному плану».
--
-- НЕ ПРИМЕНЯТЬ без ревью и бэкапа `public.subjects`. Файл обёрнут в begin/rollback:
-- при запуске целиком НИЧЕГО не сохраняется (это защита от случайного запуска).
-- Откат после применения по частям: `drop table if exists public.curriculum_plan;`
--
-- Что проверено read-only SELECT-ом по прод-БД 2026-12-21 (числа — из прогона `.tmp/pack196_probe*.mjs`):
--   public.subjects: 114 строк; is_active = true у 17 (у всех 17 slug непустой),
--   is_active = false у 97 (у всех 97 slug = null; у 92 заполнены часы, у 88 з.е., у 89 control_type).
--   Позиций учебного плана в backend/data/curriculum_master.json (source: план.xlsx) — 106
--   (68 уникальных дисциплин; 12 семестров; курсы 1–6). Сверка по
--   lower(btrim(name)) + course_number + semester: все 106 позиций УЖЕ есть в public.subjects
--   (0 отсутствующих), часы совпадают 106/106 (0 расхождений).
--   Активная строка есть только у 15 из 106 позиций плана. Ещё 2 активные строки
--   (`math` 2/3 = 180 ч/5 з.е., `physics` 2/3 = 108 ч/3 з.е.) в curriculum_master.json
--   не значатся — это кафедральные контейнеры (см. docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md).
--   Итого 15 + 2 = 17 активных строк каталога.
--
-- Зачем таблица. Сейчас каталог = `public.subjects where is_active`, то есть «что уже
-- наполнено», а не «что есть в плане». Позиция плана — отдельная сущность: она знает
-- специальность, поток, курс, семестр, часы и вид аттестации, а контент (модули, тесты,
-- вопросы, материалы) остаётся в `public.subjects` и привязывается к позиции ссылкой
-- `subject_id` (null = контента ещё нет, но дисциплина в каталоге ЕСТЬ).
-- Один предмет у разных потоков: у потока своя строка плана (`stream` заполнен) со своим
-- `subject_id`; если потоку нужен другой набор материалов — создаётся отдельная строка
-- `public.subjects` и потоковая позиция указывает на неё. Специальность контейнера —
-- существующая колонка `public.subjects.specialty_slug`.
--
-- Связь с группами: `public.groups` уже хранит specialty_slug, stream, course_number,
-- semester (у активных групп specialty_slug = 'mbh', stream = null). Позиция плана
-- матчится с группой по (specialty_slug, coalesce(stream, ''), course_number, semester).
--
-- Роль ID: `position_key` — слаг-безопасный (латиница/цифры/дефис) ключ позиции для
-- адреса/лога; содержание ключа не несёт смысла, при переименовании дисциплины не меняется.

begin;

-- 1. Таблица учебного плана (позиции дисциплин).
create table if not exists public.curriculum_plan (
  id              uuid primary key default gen_random_uuid(),
  specialty_slug  text not null,                 -- specialties.slug (сейчас в БД один: 'mbh' = 30.05.01 Медицинская биохимия)
  stream          text,                          -- null = общий поток; иначе метка потока из public.groups.stream
  course_number   smallint not null,
  semester        smallint not null,
  position_key    text not null,                 -- латиница/цифры/дефис: c<курс>s<семестр>-p<NNN>-<короткий слаг>
  name            text not null,                 -- как в плане (curriculum_master.json)
  control_type    text,                          -- 'Зачет' | 'Экзамен' | 'Учебная практика' | 'Произв. практика' | 'Гос. экзамен' | null
  lecture_hours   integer,
  practice_hours  integer,
  self_study_hours integer,
  total_hours     integer,
  credits         numeric(4,1),
  order_index     integer,                       -- порядок позиции в плане (1..106, как в curriculum_master.json)
  is_active       boolean not null default true,
  source          text,                          -- откуда взята строка плана
  subject_id      uuid references public.subjects(id) on delete set null, -- контейнер контента; null = пустой предмет
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.curriculum_plan is
  'Учебный план: позиции дисциплин по специальности/потоку/курсу/семестру. Контент — в public.subjects через subject_id; пустой subject_id = дисциплина в каталоге без наполнения.';
comment on column public.curriculum_plan.subject_id is
  'Контейнер контента public.subjects. null = контента ещё нет; каталог всё равно показывает позицию.';
comment on column public.curriculum_plan.stream is
  'null = общий поток. Потоковая позиция может указывать на свою строку public.subjects (разное наполнение у потоков).';

-- Один и тот же предмет у разных потоков — разные строки; внутри потока позиция уникальна.
create unique index if not exists curriculum_plan_position_uniq
  on public.curriculum_plan (specialty_slug, (coalesce(stream, '')), course_number, semester, position_key);
create index if not exists curriculum_plan_subject_idx on public.curriculum_plan (subject_id);
create index if not exists curriculum_plan_group_lookup_idx
  on public.curriculum_plan (specialty_slug, course_number, semester);

-- 2. 106 позиций из backend/data/curriculum_master.json (source: план.xlsx), порядок сохранён.
--    total = l + p + self; credits = total / 36 (совпадает с public.subjects, где заполнено).
insert into public.curriculum_plan
  (specialty_slug, stream, course_number, semester, position_key, name, control_type,
   lecture_hours, practice_hours, self_study_hours, total_hours, credits, order_index, source)
values
  ('mbh', null, 1, 1, 'c1s1-p001-istoriya-rossii', 'История России', null,
   20, 40, 12, 72, 2.0, 1, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p002-anatomiya-cheloveka', 'Анатомия человека', 'Зачет',
   30, 60, 54, 144, 4.0, 2, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p003-biologiya', 'Биология', 'Зачет',
   40, 80, 24, 144, 4.0, 3, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p004-inostrannyy-yazyk', 'Иностранный язык', 'Зачет',
   0, 40, 32, 72, 2.0, 4, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p005-informatika-medicinskaya-informa', 'Информатика, медицинская информатика', 'Зачет',
   20, 57, 31, 108, 3.0, 5, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p006-latinskiy-yazyk', 'Латинский язык', 'Зачет',
   0, 40, 32, 72, 2.0, 6, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p007-matematicheskiy-analiz', 'Математический анализ', 'Зачет',
   20, 57, 31, 108, 3.0, 7, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p008-mehanika-elektrichestvo', 'Механика, электричество', 'Зачет',
   20, 60, 28, 108, 3.0, 8, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p009-osnovy-rossiyskoy-gosudarstvenno', 'Основы российской государственности', 'Зачет',
   18, 36, 18, 72, 2.0, 9, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p010-elektivnye-kursy-po-fizicheskoy', 'Элективные курсы по физической культуре и спорту', 'Зачет',
   0, 64, 42, 106, 2.9, 10, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 1, 'c1s1-p011-neorganicheskaya-himiya', 'Неорганическая химия', 'Экзамен',
   28, 68, 84, 180, 5.0, 11, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p012-anatomiya-cheloveka', 'Анатомия человека', 'Зачет',
   14, 42, 52, 108, 3.0, 12, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p013-inostrannyy-yazyk', 'Иностранный язык', 'Зачет',
   0, 30, 42, 72, 2.0, 13, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p014-informatika-medicinskaya-informa', 'Информатика, медицинская информатика', 'Зачет',
   24, 42, 6, 72, 2.0, 14, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p015-latinskiy-yazyk', 'Латинский язык', 'Зачет',
   0, 30, 42, 72, 2.0, 15, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p016-organicheskaya-i-fizicheskaya-hi', 'Органическая и физическая химия', 'Зачет',
   22, 52, 34, 108, 3.0, 16, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p017-elektivnye-kursy-po-fizicheskoy', 'Элективные курсы по физической культуре и спорту', 'Зачет',
   0, 56, 50, 106, 2.9, 17, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p018-istoriya-rossii', 'История России', 'Зачет',
   26, 30, 16, 72, 2.0, 18, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p019-biologiya', 'Биология', 'Экзамен',
   14, 56, 74, 144, 4.0, 19, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p020-matematicheskiy-analiz', 'Математический анализ', 'Экзамен',
   26, 42, 76, 144, 4.0, 20, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p021-mehanika-elektrichestvo', 'Механика, электричество', 'Экзамен',
   26, 42, 76, 144, 4.0, 21, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 1, 2, 'c1s2-p022-uchebnaya-praktika-nauchno-issle', 'Учебная практика, научно-исследовательская работа (получение первичных навыков научно-исследовательской работы), 6 з.е.', 'Учебная практика',
   0, 144, 72, 216, 6.0, 22, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p023-informacionnye-tehnologii-v-zdra', 'Информационные технологии в здравоохранении', null,
   12, 36, 24, 72, 2.0, 23, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p024-gistologiya-citologiya', 'Гистология, цитология', 'Зачет',
   36, 57, 51, 144, 4.0, 24, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p025-istoriya-mediciny', 'История медицины', 'Зачет',
   20, 54, 34, 108, 3.0, 25, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p026-optika-atomnaya-fizika', 'Оптика, атомная физика', 'Зачет',
   18, 57, 33, 108, 3.0, 26, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p027-organicheskaya-i-fizicheskaya-hi', 'Органическая и физическая химия', 'Зачет',
   20, 54, 34, 108, 3.0, 27, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p028-pervaya-medicinskaya-pomosch', 'Первая медицинская помощь', 'Зачет',
   18, 36, 18, 72, 2.0, 28, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p029-fiziologiya', 'Физиология', 'Зачет',
   34, 72, 38, 144, 4.0, 29, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p030-filosofiya', 'Философия', 'Зачет',
   14, 38, 56, 108, 3.0, 30, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p031-elektivnye-kursy-po-fizicheskoy', 'Элективные курсы по физической культуре и спорту', 'Зачет',
   0, 36, 22, 58, 1.6, 31, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p032-informatika-medicinskaya-informa', 'Информатика, медицинская информатика', 'Экзамен',
   18, 51, 75, 144, 4.0, 32, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 3, 'c2s3-p033-teoriya-veroyatnosti-i-matematic', 'Теория вероятности и математическая статистика', 'Экзамен',
   28, 68, 84, 180, 5.0, 33, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p034-informacionnye-tehnologii-v-zdra', 'Информационные технологии в здравоохранении', 'Зачет',
   14, 34, 24, 72, 2.0, 34, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p035-medicina-katastrof', 'Медицина катастроф', 'Зачет',
   10, 68, 66, 144, 4.0, 35, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p036-mikrobiologiya-virusologiya', 'Микробиология, вирусология', 'Зачет',
   24, 51, 33, 108, 3.0, 36, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p037-optika-atomnaya-fizika', 'Оптика, атомная физика', 'Зачет',
   18, 51, 39, 108, 3.0, 37, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p038-elektivnye-kursy-po-fizicheskoy', 'Элективные курсы по физической культуре и спорту', 'Зачет',
   0, 34, 24, 58, 1.6, 38, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p039-gistologiya-citologiya', 'Гистология, цитология', 'Экзамен',
   14, 51, 79, 144, 4.0, 39, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p040-organicheskaya-i-fizicheskaya-hi', 'Органическая и физическая химия', 'Экзамен',
   22, 51, 71, 144, 4.0, 40, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p041-fiziologiya', 'Физиология', 'Экзамен',
   34, 68, 78, 180, 5.0, 41, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 2, 4, 'c2s4-p042-filosofiya', 'Философия', 'Экзамен',
   14, 34, 60, 108, 3.0, 42, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p043-b1-v-dv-05-mbh-ne-vybrana-iz-nab', 'Б1.В.ДВ.05 МБХ (Не выбрана из набора)', 'Зачет',
   22, 57, 29, 108, 3.0, 43, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p044-medicinskaya-elektronika', 'Медицинская электроника', 'Зачет',
   6, 20, 10, 36, 1.0, 44, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p045-morfologicheskie-osnovy-razvitiy', 'Морфологические основы развития болезней', 'Зачет',
   22, 57, 29, 108, 3.0, 45, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p046-obschaya-biohimiya', 'Общая биохимия', 'Зачет',
   38, 80, 26, 144, 4.0, 46, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p047-obschaya-i-medicinskaya-biofizik', 'Общая и медицинская биофизика', 'Зачет',
   20, 57, 31, 108, 3.0, 47, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p048-patofiziologiya', 'Патофизиология', 'Зачет',
   28, 57, 23, 108, 3.0, 48, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p049-farmakologiya', 'Фармакология', 'Зачет',
   20, 51, 37, 108, 3.0, 49, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p050-fizicheskaya-kultura-i-sport', 'Физическая культура и спорт', 'Зачет',
   0, 16, 20, 36, 1.0, 50, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p051-mikrobiologiya-virusologiya', 'Микробиология, вирусология', 'Экзамен',
   20, 57, 67, 144, 4.0, 51, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 5, 'c3s5-p052-obschaya-genetika', 'Общая генетика', 'Экзамен',
   38, 80, 62, 180, 5.0, 52, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p053-analiz-prirodnyh-biologicheski-a', 'Анализ природных биологически активных веществ', 'Зачет',
   16, 48, 44, 108, 3.0, 53, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p054-medicinskaya-genetika', 'Медицинская генетика', 'Зачет',
   0, 72, 36, 108, 3.0, 54, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p055-medicinskaya-elektronika', 'Медицинская электроника', 'Зачет',
   14, 32, 26, 72, 2.0, 55, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p056-molekulyarnye-mehanizmy-deystviy', 'Молекулярные механизмы действия биологически активных веществ на организм и методы их исследования', 'Зачет',
   16, 32, 24, 72, 2.0, 56, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p057-obschaya-i-medicinskaya-biofizik', 'Общая и медицинская биофизика', 'Зачет',
   32, 64, 12, 108, 3.0, 57, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p058-patologicheskaya-anatomiya', 'Патологическая анатомия', 'Зачет',
   16, 48, 44, 108, 3.0, 58, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p059-fizicheskaya-kultura-i-sport', 'Физическая культура и спорт', 'Зачет',
   4, 16, 16, 36, 1.0, 59, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p060-obschaya-biohimiya', 'Общая биохимия', 'Экзамен',
   32, 64, 84, 180, 5.0, 60, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p061-patofiziologiya', 'Патофизиология', 'Экзамен',
   16, 48, 80, 144, 4.0, 61, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p062-farmakologiya', 'Фармакология', 'Экзамен',
   20, 56, 68, 144, 4.0, 62, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 3, 6, 'c3s6-p063-proizvodstvennaya-praktika-klini', 'Производственная практика, клиническая практика, лаборантская, 5 з.е.', 'Произв. практика',
   0, 60, 120, 180, 5.0, 63, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p064-b1-v-dv-03-mbh-2021-ne-vybrana-i', 'Б1.В.ДВ.03 МБХ 2021 (Не выбрана из набора)', 'Зачет',
   8, 51, 49, 108, 3.0, 64, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p065-medicinskaya-genetika', 'Медицинская генетика', 'Зачет',
   0, 79, 29, 108, 3.0, 65, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p066-obschaya-i-klinicheskaya-immunol', 'Общая и клиническая иммунология', 'Зачет',
   28, 72, 44, 144, 4.0, 66, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p067-obschaya-i-medicinskaya-radiobio', 'Общая и медицинская радиобиология', 'Зачет',
   18, 68, 22, 108, 3.0, 67, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p068-patologicheskaya-anatomiya', 'Патологическая анатомия', 'Зачет',
   28, 54, 26, 108, 3.0, 68, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p069-propedevtika-vnutrennih-bolezney', 'Пропедевтика внутренних болезней', 'Зачет',
   24, 72, 48, 144, 4.0, 69, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 7, 'c4s7-p070-obschaya-i-medicinskaya-biofizik', 'Общая и медицинская биофизика', 'Экзамен',
   18, 57, 69, 144, 4.0, 70, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p071-obschestvennoe-zdorove-i-zdravoo', 'Общественное здоровье и здравоохранение, экономика здравоохранения', null,
   10, 40, 58, 108, 3.0, 71, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p072-b1-v-dv-01-mbh-ne-vybrana-iz-nab', 'Б1.В.ДВ.01 МБХ (Не выбрана из набора)', 'Зачет',
   0, 32, 40, 72, 2.0, 72, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p073-biotehnologiya-i-bioinzheneriya', 'Биотехнология и биоинженерия', 'Зачет',
   10, 32, 30, 72, 2.0, 73, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p074-klinicheskaya-allergologiya', 'Клиническая аллергология', 'Зачет',
   14, 56, 38, 108, 3.0, 74, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p075-medicinskaya-biohimiya-principy', 'Медицинская биохимия: Принципы измерительных технологий в биохимии. Патохимия, диагностика', 'Зачет',
   20, 60, 28, 108, 3.0, 75, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p076-eksperimentalnaya-hirurgiya', 'Экспериментальная хирургия', 'Зачет',
   18, 52, 38, 108, 3.0, 76, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p077-bezopasnost-zhiznedeyatelnosti', 'Безопасность жизнедеятельности', 'Экзамен',
   12, 64, 68, 144, 4.0, 77, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p078-obschaya-i-klinicheskaya-immunol', 'Общая и клиническая иммунология', 'Экзамен',
   18, 45, 81, 144, 4.0, 78, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p079-obschaya-i-medicinskaya-radiobio', 'Общая и медицинская радиобиология', 'Экзамен',
   16, 56, 72, 144, 4.0, 79, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 4, 8, 'c4s8-p080-proizvodstvennaya-praktika-klini', 'Производственная практика, клиническая практика, биохимическая, 6 з.е.', 'Произв. практика',
   0, 72, 144, 216, 6.0, 80, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p081-b1-v-dv-03-mbh-ne-vybrana-iz-nab', 'Б1.В.ДВ.03 МБХ (Не выбрана из набора)', 'Зачет',
   0, 36, 36, 72, 2.0, 81, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p082-vnutrennie-bolezni', 'Внутренние болезни', 'Зачет',
   30, 76, 38, 144, 4.0, 82, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p083-infekcionnye-bolezni', 'Инфекционные болезни', 'Зачет',
   6, 52, 50, 108, 3.0, 83, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p084-klinicheskaya-laboratornaya-diag', 'Клиническая лабораторная диагностика: Лабораторная аналитика. Менеджмент качества. Клиническая диагностика', 'Зачет',
   30, 72, 42, 144, 4.0, 84, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p085-medicinskaya-biohimiya-principy', 'Медицинская биохимия: Принципы измерительных технологий в биохимии. Патохимия, диагностика', 'Зачет',
   28, 60, 56, 144, 4.0, 85, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p086-obschestvennoe-zdorove-i-zdravoo', 'Общественное здоровье и здравоохранение, экономика здравоохранения', 'Зачет',
   12, 40, 20, 72, 2.0, 86, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p087-ekonomika', 'Экономика', 'Зачет',
   18, 36, 54, 108, 3.0, 87, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 9, 'c5s9-p088-gigiena-i-ekologiya-cheloveka', 'Гигиена и экология человека', 'Экзамен',
   22, 56, 66, 144, 4.0, 88, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p089-analiticheskaya-toksikologiya', 'Аналитическая токсикология', 'Зачет',
   12, 48, 48, 108, 3.0, 89, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p090-vvedenie-v-sudebno-medicinskuyu', 'Введение в судебно-медицинскую экспертизу', 'Зачет',
   28, 56, 24, 108, 3.0, 90, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p091-klinicheskaya-laboratornaya-diag', 'Клиническая лабораторная диагностика: Лабораторная аналитика. Менеджмент качества. Клиническая диагностика', 'Зачет',
   28, 60, 20, 108, 3.0, 91, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p092-osnovy-klinicheskoy-farmakologii', 'Основы клинической фармакологии', 'Зачет',
   10, 40, 58, 108, 3.0, 92, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p093-vnutrennie-bolezni', 'Внутренние болезни', 'Экзамен',
   28, 68, 84, 180, 5.0, 93, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p094-medicinskaya-biohimiya-principy', 'Медицинская биохимия: Принципы измерительных технологий в биохимии. Патохимия, диагностика', 'Экзамен',
   24, 44, 76, 144, 4.0, 94, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p095-molekulyarnaya-biologiya', 'Молекулярная биология', 'Экзамен',
   24, 64, 56, 144, 4.0, 95, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 5, 10, 'c5s10-p096-proizvodstvennaya-praktika-nauch', 'Производственная практика, научно-исследовательская работа, 6 з.е.', 'Произв. практика',
   0, 72, 144, 216, 6.0, 96, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p097-b1-v-dv-04-mbh-ne-vybrana-iz-nab', 'Б1.В.ДВ.04 МБХ (Не выбрана из набора)', 'Зачет',
   12, 36, 24, 72, 2.0, 97, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p098-biohimicheskaya-kosmetologiya', 'Биохимическая косметология', 'Зачет',
   12, 36, 24, 72, 2.0, 98, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p099-bioetika', 'Биоэтика', 'Зачет',
   16, 36, 56, 108, 3.0, 99, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p100-medicinskoe-pravo', 'Медицинское право', 'Зачет',
   12, 36, 60, 108, 3.0, 100, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p101-psihologiya-pedagogika', 'Психология, педагогика', 'Зачет',
   20, 52, 36, 108, 3.0, 101, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p102-vvedenie-v-sudebno-medicinskuyu', 'Введение в судебно-медицинскую экспертизу', 'Экзамен',
   22, 52, 70, 144, 4.0, 102, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p103-klinicheskaya-laboratornaya-diag', 'Клиническая лабораторная диагностика: Лабораторная аналитика. Менеджмент качества. Клиническая диагностика', 'Экзамен',
   32, 64, 84, 180, 5.0, 103, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 11, 'c6s11-p104-medicinskie-tehnologii', 'Медицинские технологии', 'Экзамен',
   34, 96, 86, 216, 6.0, 104, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 12, 'c6s12-p105-proizvodstvennaya-praktika-predd', 'Производственная практика (преддипломная практика), 25 з.е.', 'Учебная практика',
   0, 300, 600, 900, 25.0, 105, 'curriculum_master.json (план.xlsx)'),
  ('mbh', null, 6, 12, 'c6s12-p106-vypusknaya-kvalifikacionnaya-rab', 'Выпускная квалификационная работа (дипломная работа)', 'Гос. экзамен',
   0, 6, 210, 216, 6.0, 106, 'curriculum_master.json (план.xlsx)')
on conflict do nothing;

-- 3. Привязка позиций к существующим контейнерам контента public.subjects.
--    Ключ — lower(btrim(name)) + course_number + semester (все 106 позиций находят строку).
--    Из нескольких строк (пример: «Элективные курсы по физической культуре и спорту» 2/3 —
--    две строки) берём одну: активную, затем со слагом, затем самую раннюю.
update public.curriculum_plan p
set subject_id = pick.id
from (
  select distinct on (lower(btrim(s.name)), s.course_number, s.semester)
         s.id,
         lower(btrim(s.name)) as nm,
         s.course_number as c,
         s.semester as sem
  from public.subjects s
  where s.course_number is not null
    and s.semester is not null
  order by lower(btrim(s.name)), s.course_number, s.semester,
           s.is_active desc, (s.slug is not null) desc, s.created_at asc, s.id asc
) pick
where p.subject_id is null
  and lower(btrim(p.name)) = pick.nm
  and p.course_number = pick.c
  and p.semester = pick.sem;

-- 4. Доступ: как у public.subjects (RLS включён, чтение — authenticated, запись — менеджеры).
alter table public.curriculum_plan enable row level security;
drop policy if exists curriculum_plan_authenticated_read on public.curriculum_plan;
create policy curriculum_plan_authenticated_read
  on public.curriculum_plan for select to authenticated using (true);
grant select on public.curriculum_plan to authenticated;
grant all on public.curriculum_plan to service_role;

-- 5. Контроль после применения (только чтение; ожидаемые числа в комментарии):
-- select count(*)::int as positions,
--        count(subject_id)::int as linked,
--        count(distinct subject_id)::int as containers
--   from public.curriculum_plan;                              -- ожидаемо: 106 | 106 | 106
-- select count(*)::int as positions_without_container from public.curriculum_plan where subject_id is null; -- 0
-- select course_number, semester, count(*)::int n from public.curriculum_plan group by 1,2 order by 1,2;
--   -- 1/1 11, 1/2 11, 2/3 11, 2/4 9, 3/5 10, 3/6 11, 4/7 7, 4/8 10, 5/9 8, 5/10 8, 6/11 8, 6/12 2
-- select count(*)::int as visible_positions_now
--   from public.curriculum_plan p join public.subjects s on s.id = p.subject_id
--  where s.is_active;                                          -- ожидаемо: 15 (столько позиций плана каталог видит сейчас)

-- 6. Откат (после применения):
-- rollback;
-- drop table if exists public.curriculum_plan;

rollback;
