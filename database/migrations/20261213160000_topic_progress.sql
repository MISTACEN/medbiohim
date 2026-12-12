-- Тренировка по теме: «решено» по каждой теме предмета для одного студента.
--
-- Считает уже отвеченные верно вопросы из user_question_states. Таблица была
-- объявлена ещё в первой схеме (RLS question_states_own), но в неё никто не
-- писал: без неё подпись «N заданий · M решено» была бы всегда M=0, а SRS и
-- «что дальше» не на чем строить.
--
-- Функция security definer: воркер передаёт p_user явно (сервисный клиент),
-- клиенту PostgREST эта функция недоступна по смыслу, но grant оставляем
-- service_role, чтобы rpc не падал на правах.

create or replace function public.questions_topic_progress(p_subject uuid, p_user uuid)
returns table (topic_id uuid, solved integer)
language sql
stable
security definer
set search_path = public
as $$
  select q.topic_id, count(distinct q.id)::int as solved
  from public.user_question_states s
  join public.questions q on q.id = s.question_id
  where s.user_id = p_user
    and s.status = 'completed'
    and q.subject_id = p_subject
    and q.is_published = true
    and q.archived_at is null
    and q.topic_id is not null
  group by q.topic_id
$$;

grant execute on function public.questions_topic_progress(uuid, uuid) to service_role;
