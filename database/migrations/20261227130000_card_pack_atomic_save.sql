-- DATA-003: атомарное сохранение карт-пака (pack + items + версия 1) в одной транзакции.
-- 27.12.2026. Аддитивно: колонка idempotency_key + частичный уникальный индекс + RPC.
-- Вызывается ТОЛЬКО сервисным клиентом Worker после requireAuth (EXECUTE только service_role);
-- p_owner_id — id пользователя из проверенного JWT, переданный сервером.
--
-- Идемпотентность: при повторе с тем же (owner_id, idempotency_key) возвращается уже
-- созданный пак (idempotent=true), дубль пака/карточек не создаётся.
-- Ошибка на любом шаге (валидация/вставка) откатывает всю функцию (plpgsql exception).
--
-- Откат:
--   drop function if exists public.medbiohim_save_card_pack(uuid,text,text,text,boolean,text,uuid,jsonb,text,text,text);
--   drop index if exists public.card_packs_owner_idempotency_uniq;
--   alter table public.card_packs drop column if exists idempotency_key;

alter table public.card_packs add column if not exists idempotency_key text;

create unique index if not exists card_packs_owner_idempotency_uniq
  on public.card_packs (owner_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.medbiohim_save_card_pack(
  p_owner_id uuid,
  p_title text,
  p_description text default '',
  p_source text default 'user',
  p_is_published boolean default false,
  p_subject_slug text default null,
  p_subject_id uuid default null,
  p_items jsonb default '[]'::jsonb,
  p_idempotency_key text default null,
  p_version_source text default 'create',
  p_version_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pack_id uuid;
  v_pack jsonb;
  v_item jsonb;
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := coalesce(p_description, '');
  v_subject_slug text := nullif(btrim(coalesce(p_subject_slug, '')), '');
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_front text;
  v_back text;
  v_image uuid;
  v_pos integer := 0;
  v_count integer;
begin
  if p_owner_id is null then
    raise exception 'owner_id required' using errcode = '22023';
  end if;
  if v_title = '' or char_length(v_title) > 200 then
    raise exception 'title must be 1..200' using errcode = '22023';
  end if;
  if char_length(v_description) > 1000 then
    raise exception 'description too long' using errcode = '22023';
  end if;
  if coalesce(p_source, '') not in ('user', 'ai') then
    raise exception 'source must be user or ai' using errcode = '22023';
  end if;
  if jsonb_typeof(v_items) <> 'array' then
    raise exception 'items must be array' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(v_items);
  if v_count < 1 or v_count > 100 then
    raise exception 'items count must be 1..100' using errcode = '22023';
  end if;
  if v_key is not null and char_length(v_key) > 128 then
    raise exception 'idempotency key too long' using errcode = '22023';
  end if;

  -- Идемпотентный повтор: тот же ключ у того же владельца → вернуть существующий пак.
  if v_key is not null then
    select c.id,
           jsonb_build_object(
             'id', c.id, 'title', c.title, 'description', c.description,
             'subject_slug', c.subject_slug, 'subject_id', c.subject_id,
             'source', c.source, 'is_published', c.is_published
           )
      into v_pack_id, v_pack
      from public.card_packs c
     where c.owner_id = p_owner_id and c.idempotency_key = v_key
     limit 1;
    if v_pack_id is not null then
      select count(*)::int into v_count from public.card_pack_items i where i.pack_id = v_pack_id;
      return jsonb_build_object('pack', v_pack, 'card_count', v_count, 'idempotent', true);
    end if;
  end if;

  insert into public.card_packs
    (owner_id, title, description, subject_slug, subject_id, source, is_published, published_at, idempotency_key)
  values
    (p_owner_id, v_title, v_description, v_subject_slug, p_subject_id, p_source,
     coalesce(p_is_published, false),
     case when coalesce(p_is_published, false) then now() else null end,
     v_key)
  on conflict (owner_id, idempotency_key) where idempotency_key is not null do nothing
  returning id into v_pack_id;

  if v_pack_id is null then
    -- Гонка двух одинаковых запросов: второй получает уже созданный пак.
    select c.id,
           jsonb_build_object(
             'id', c.id, 'title', c.title, 'description', c.description,
             'subject_slug', c.subject_slug, 'subject_id', c.subject_id,
             'source', c.source, 'is_published', c.is_published
           )
      into v_pack_id, v_pack
      from public.card_packs c
     where c.owner_id = p_owner_id and c.idempotency_key = v_key
     limit 1;
    if v_pack_id is null then
      raise exception 'idempotent pack not found after conflict' using errcode = '40001';
    end if;
    select count(*)::int into v_count from public.card_pack_items i where i.pack_id = v_pack_id;
    return jsonb_build_object('pack', v_pack, 'card_count', v_count, 'idempotent', true);
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'item must be object' using errcode = '22023';
    end if;
    v_front := btrim(coalesce(v_item ->> 'front', ''));
    v_back := btrim(coalesce(v_item ->> 'back', ''));
    v_image := null;
    if nullif(btrim(coalesce(v_item ->> 'image_file_id', '')), '') is not null then
      begin
        v_image := (v_item ->> 'image_file_id')::uuid;
      exception when others then
        raise exception 'bad image_file_id' using errcode = '22023';
      end;
    end if;
    -- Как normalizeItems в Worker: карточка допустима, если есть текст или картинка.
    if (v_front = '' and v_image is null) or char_length(v_front) > 2000 or char_length(v_back) > 2000 then
      raise exception 'item front/back invalid (max 2000, front or image required)' using errcode = '22023';
    end if;
    insert into public.card_pack_items (pack_id, front, back, image_file_id, order_index)
    values (v_pack_id, v_front, v_back, v_image, v_pos);
    v_pos := v_pos + 1;
  end loop;

  select jsonb_build_object(
           'id', c.id, 'title', c.title, 'description', c.description,
           'subject_slug', c.subject_slug, 'subject_id', c.subject_id,
           'source', c.source, 'is_published', c.is_published
         )
    into v_pack
    from public.card_packs c where c.id = v_pack_id;

  -- Версия 1 в том же transaction (та же форма, что packSnapshot в Worker).
  insert into public.content_versions (table_name, row_key, version_no, data, source, actor_user_id, note)
  values (
    'card_packs',
    jsonb_build_object('id', v_pack_id),
    1,
    jsonb_build_object(
      'title', v_title,
      'description', v_description,
      'subject_slug', v_subject_slug,
      'subject_id', p_subject_id,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'front', i.front, 'back', i.back, 'image_file_id', i.image_file_id
        ) order by i.order_index)
        from public.card_pack_items i where i.pack_id = v_pack_id
      ), '[]'::jsonb)
    ),
    coalesce(nullif(btrim(coalesce(p_version_source, '')), ''), 'create'),
    p_owner_id,
    nullif(btrim(coalesce(p_version_note, '')), '')
  )
  on conflict (table_name, row_key, version_no) do nothing;

  return jsonb_build_object('pack', v_pack, 'card_count', v_count, 'idempotent', false);
end;
$$;

revoke all on function public.medbiohim_save_card_pack(uuid, text, text, text, boolean, text, uuid, jsonb, text, text, text) from public;
revoke all on function public.medbiohim_save_card_pack(uuid, text, text, text, boolean, text, uuid, jsonb, text, text, text) from anon;
revoke all on function public.medbiohim_save_card_pack(uuid, text, text, text, boolean, text, uuid, jsonb, text, text, text) from authenticated;
grant execute on function public.medbiohim_save_card_pack(uuid, text, text, text, boolean, text, uuid, jsonb, text, text, text) to service_role;
