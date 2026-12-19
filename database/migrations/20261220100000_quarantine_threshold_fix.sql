-- Ревью pack-57 (H1): p_threshold был параметром, управляемым вызывающим, а execute
-- выдан authenticated. Любой вошедший мог вызвать rpc/community_quarantine_if_threshold
-- с p_threshold=1 и скрыть любой пост одной жалобой.
-- Теперь порог для всех, кроме service_role, — константа 3; переопределять его может
-- только service_role. Старая реализация переименована в _impl.

alter function public.community_quarantine_if_threshold(uuid, integer)
  rename to community_quarantine_if_threshold_impl;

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
  v_threshold integer := 3;
begin
  if coalesce(auth.role(), 'anon') = 'service_role' then
    v_threshold := coalesce(nullif(p_threshold, 0), 3);
    if v_threshold < 1 then
      v_threshold := 3;
    end if;
  end if;
  return public.community_quarantine_if_threshold_impl(p_post_id, v_threshold);
end;
$function$;

revoke all on function public.community_quarantine_if_threshold(uuid, integer) from public, anon;
grant execute on function public.community_quarantine_if_threshold(uuid, integer) to authenticated;
grant execute on function public.community_quarantine_if_threshold(uuid, integer) to service_role;
revoke all on function public.community_quarantine_if_threshold_impl(uuid, integer) from public, anon, authenticated;
grant execute on function public.community_quarantine_if_threshold_impl(uuid, integer) to service_role;

comment on function public.community_quarantine_if_threshold(uuid, integer) is
  'У-750 + ревью H1: скрывает пост при >= 3 открытых жалобах; порог переопределяет только service_role.';
