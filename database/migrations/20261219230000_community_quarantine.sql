-- 2026-12-19 · У-750: карантин контента сообщества.
--
-- 3+ открытые жалобы на пост → пост автоматически скрывается из ленты до
-- проверки модератором. Само число жалоб уже хранит community_reports
-- (уникальная пара post_id + reporter_user_id), поэтому нужны только:
--   1) колонка community_posts.hidden_at — признак карантина (NULL = виден);
--   2) RPC community_quarantine_if_threshold — считает открытые жалобы и
--      ставит hidden_at, когда порог достигнут.
--
-- RLS не ослабляем: новых политик нет, таблицу по-прежнему читают/пишут
-- только по существующим политикам community_posts. RPC — SECURITY DEFINER,
-- потому что жалобу создаёт обычный студент, а скрыть пост он может только
-- через контролируемую функцию; вызов разрешён лишь тому, кто сам оставил
-- открытую жалобу на этот пост (или service_role).

alter table public.community_posts
  add column if not exists hidden_at timestamptz;

comment on column public.community_posts.hidden_at is
  'Момент автоматического скрытия поста в карантин (У-750). NULL — пост не скрыт.';

-- Лента выбирает только видимые посты (hidden_at is null and is_deleted = false).
create index if not exists community_posts_visible_idx
  on public.community_posts (created_at desc)
  where hidden_at is null and is_deleted = false;

create or replace function public.community_quarantine_if_threshold(
  p_post_id uuid,
  p_threshold integer default 3
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_threshold integer := coalesce(nullif(p_threshold, 0), 3);
  v_reports integer;
  v_hidden boolean := false;
begin
  if p_post_id is null then
    return false;
  end if;
  if v_threshold < 1 then
    v_threshold := 3;
  end if;

  -- Обычный пользователь может запустить проверку только по посту, на
  -- который он сам оставил открытую жалобу; service_role — без ограничения.
  if coalesce(auth.role(), 'anon') <> 'service_role'
     and not exists (
       select 1
         from public.community_reports r
        where r.post_id = p_post_id
          and r.reporter_user_id = auth.uid()
          and r.status = 'open'
     ) then
    return false;
  end if;

  select count(*)::int into v_reports
    from public.community_reports r
   where r.post_id = p_post_id
     and r.status = 'open';

  if v_reports < v_threshold then
    return false;
  end if;

  -- Повторные жалобы после скрытия не перезаписывают момент карантина и не
  -- шлют повторные уведомления: hidden_at уже заполнен → false.
  update public.community_posts p
     set hidden_at = now()
   where p.id = p_post_id
     and p.hidden_at is null
     and p.is_deleted = false
  returning true into v_hidden;

  return coalesce(v_hidden, false);
end;
$function$;

revoke all on function public.community_quarantine_if_threshold(uuid, integer) from public, anon;
grant execute on function public.community_quarantine_if_threshold(uuid, integer) to authenticated;
grant execute on function public.community_quarantine_if_threshold(uuid, integer) to service_role;

comment on function public.community_quarantine_if_threshold(uuid, integer) is
  'У-750: скрывает пост (hidden_at = now()) при >= p_threshold открытых жалоб. Возвращает true только в момент первого скрытия.';
