-- 2026-12-25 · Каталог тестов: компактный RPC-снапшот вместо чтения ~14 тыс.
-- связей с полным текстом вопросов через PostgREST.
--
-- Зачем: GET /api/v1/tests на боевых данных (248 опубликованных тестов,
-- 14 464 живых связи test_questions, ~8 МБ текста вопросов) не укладывался в
-- Worker (503 DB_UNAVAILABLE за ~27 с) и даже после перехода на один проход
-- с параллельными страницами требовал ~10 МБ и ~20 запросов к PostgREST.
--
-- Что делает: одна функция возвращает готовый снимок каталога одним JSON:
--   tests   — опубликованные неархивные тесты (до 10 000) с данными предмета;
--   counts  — число опубликованных неархивных вопросов теста (+ фолбэк
--             по теме/модулю для банков из методичек без связей);
--   sets    — отпечатки состава теста для поиска дублей банков;
--   truncated — сработал потолок 10 000 тестов.
--
-- Отпечаток вопроса (md5 от нормализованного текста, типа, вариантов и
-- свободного ответа) считается здесь тем же правилом, что и JS-функция
-- testQuestionFingerprint (workers/api/src/routes/tests/shared.ts): паритет
-- проверен на всех 7 812 опубликованных вопросах прода (0 расхождений).
-- Отпечаток используется только для сравнения вопросов между тестами внутри
-- одного снимка, поэтому конкретный формат JSON не важен — важна
-- эквивалентность «вопросы равны» (варианты сравниваются как словарь
-- «флаг верности + подпись → число повторов», порядок не важен).
--
-- Доступ: функция только для service_role (маршрут каталога читает снимок
-- сервис-клиентом, а доступ к предметам и назначениям проверяет отдельно).
-- security definer обходит RLS, поэтому фильтры is_published / archived_at
-- стоят явно и в тестах, и в вопросах. Пользовательский клиент функцию не
-- вызывает: при отсутствии прав/функции Worker откатывается на прежний
-- постраничный путь.
--
-- Идемпотентно: create or replace + явные revoke/grant.

begin;

create or replace function public.medbiohim_tests_catalog_snapshot(p_subject_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with pub_tests as (
  select
    t.id, t.title, t.subject_id, t.module_id, t.topic_id, t.time_limit_sec,
    t.max_attempts, t.is_published, t.created_at, t.source_key, t.order_index,
    s.id as subject_row_id, s.name as subject_name, s.slug as subject_slug,
    s.course_number as subject_course_number, s.semester as subject_semester
  from public.tests t
  left join public.subjects s on s.id = t.subject_id
  where t.is_published is true and t.archived_at is null
    and (p_subject_id is null or t.subject_id = p_subject_id)
  order by t.order_index asc nulls last, t.created_at desc, t.id asc
  limit 10001
),
selected as (
  select * from pub_tests limit 10000
),
catalog_links as (
  select tq.test_id, tq.question_id
  from public.test_questions tq
  join selected st on st.id = tq.test_id
),
live_questions as (
  select
    q.id, q.topic_id, q.module_id,
    btrim(regexp_replace(lower(normalize(coalesce(q.text, ''), NFC)), '\s+', ' ', 'g')) as text_norm,
    btrim(regexp_replace(lower(normalize(coalesce(q.answer, ''), NFC)), '\s+', ' ', 'g')) as answer_norm,
    case when jsonb_typeof(q.options) = 'array' then q.options else '[]'::jsonb end as options
  from public.questions q
  where q.is_published is true and q.archived_at is null
    and q.id in (select cl.question_id from catalog_links cl)
),
opt_norm as (
  select
    lq.id,
    btrim(regexp_replace(lower(normalize(coalesce(
      case
        when jsonb_typeof(e) = 'string' then e #>> '{}'
        when jsonb_typeof(e) = 'object' then coalesce(e ->> 'label', e ->> 'text', e ->> 'value')
        else null
      end, ''), NFC)), '\s+', ' ', 'g')) as label,
    coalesce(jsonb_typeof(e) = 'object' and e -> 'correct' = 'true'::jsonb, false) as correct
  from live_questions lq
  cross join lateral jsonb_array_elements(lq.options) e
),
parsed_opts as (
  select id, label, correct from opt_norm where label <> ''
),
explicit_opts as (
  select id, count(*)::int as n, bool_or(correct) as has_explicit
  from parsed_opts group by id
),
marked_opts as (
  select
    p.id, p.label,
    p.correct or (
      not coalesce(ex.has_explicit, false)
      and lq.answer_norm <> ''
      and p.label = lq.answer_norm
    ) as correct
  from parsed_opts p
  join live_questions lq on lq.id = p.id
  left join explicit_opts ex on ex.id = p.id
),
opt_map as (
  select
    z.id,
    jsonb_object_agg(z.key, z.cnt) as map,
    bool_or(z.correct) as any_correct
  from (
    select
      id,
      (case when correct then '1|' else '0|' end || label) as key,
      correct,
      count(*)::int as cnt
    from marked_opts
    group by id, (case when correct then '1|' else '0|' end || label), correct
  ) z
  group by z.id
),
question_fp as (
  select
    lq.id,
    md5(jsonb_build_array(
      lq.text_norm,
      case when coalesce(ex.n, 0) >= 2 then 'closed' else 'open' end,
      coalesce(om.map, '{}'::jsonb),
      case when coalesce(ex.n, 0) < 2 or not coalesce(om.any_correct, false) then lq.answer_norm else '' end
    )::text) as fp
  from live_questions lq
  left join explicit_opts ex on ex.id = lq.id
  left join opt_map om on om.id = lq.id
),
links as (
  select cl.test_id, qf.id as question_id, qf.fp
  from catalog_links cl
  join live_questions lq on lq.id = cl.question_id
  join question_fp qf on qf.id = cl.question_id
),
agg as (
  select l.test_id, count(*)::int as n, jsonb_agg(distinct l.fp) as fps
  from links l
  group by l.test_id
),
-- Банки из методичек без связей test_questions: считаем вопросы темы/модуля,
-- как в прежнем постраничном пути. В обычном каталоге таких тестов нет.
empty_scope as (
  select st.id, st.topic_id, st.module_id
  from selected st
  left join agg a on a.test_id = st.id
  where coalesce(a.n, 0) = 0
    and (st.topic_id is not null or st.module_id is not null)
    and not exists (select 1 from public.test_questions tq where tq.test_id = st.id)
),
scope_questions as (
  select q.topic_id, q.module_id
  from public.questions q
  where q.is_published is true and q.archived_at is null
    and (
      q.topic_id in (select distinct topic_id from empty_scope where topic_id is not null)
      or q.module_id in (select distinct module_id from empty_scope where module_id is not null)
    )
),
topic_counts as (
  select topic_id, count(*)::int as n
  from scope_questions
  where topic_id is not null
  group by topic_id
),
module_counts as (
  select module_id, count(*)::int as n
  from scope_questions
  where module_id is not null
  group by module_id
),
fallback_counts as (
  select es.id, coalesce(nullif(tc.n, 0), mc.n, 0)::int as n
  from empty_scope es
  left join topic_counts tc on tc.topic_id = es.topic_id
  left join module_counts mc on mc.module_id = es.module_id
  where coalesce(nullif(tc.n, 0), mc.n, 0) > 0
),
final_counts as (
  select coalesce(jsonb_object_agg(x.id::text, x.n), '{}'::jsonb) as value
  from (
    select a.test_id as id, a.n from agg a
    union all
    select f.id, f.n from fallback_counts f
  ) x
)
select jsonb_build_object(
  'tests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', st.id,
      'title', st.title,
      'subject_id', st.subject_id,
      'module_id', st.module_id,
      'topic_id', st.topic_id,
      'time_limit_sec', st.time_limit_sec,
      'max_attempts', st.max_attempts,
      'is_published', st.is_published,
      'created_at', st.created_at,
      'source_key', st.source_key,
      'order_index', st.order_index,
      'subjects', case when st.subject_row_id is null then null else jsonb_build_object(
        'name', st.subject_name,
        'slug', st.subject_slug,
        'course_number', st.subject_course_number,
        'semester', st.subject_semester
      ) end
    ) order by st.order_index asc nulls last, st.created_at desc, st.id asc)
    from selected st
  ), '[]'::jsonb),
  'counts', (select value from final_counts),
  'sets', coalesce((select jsonb_object_agg(a.test_id::text, a.fps) from agg a), '{}'::jsonb),
  'truncated', ((select count(*) from pub_tests) > 10000)
)
$$;

revoke all on function public.medbiohim_tests_catalog_snapshot(uuid) from public;
revoke all on function public.medbiohim_tests_catalog_snapshot(uuid) from anon;
revoke all on function public.medbiohim_tests_catalog_snapshot(uuid) from authenticated;
grant execute on function public.medbiohim_tests_catalog_snapshot(uuid) to service_role;

comment on function public.medbiohim_tests_catalog_snapshot(uuid) is
  'Каталог тестов одним JSON (tests/counts/sets/truncated) для GET /api/v1/tests; только service_role';

commit;
