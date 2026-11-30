-- Терпимое сравнение открытых ответов.
--
-- Было: medbiohim_save_test_answer засчитывал открытый ответ только при полном
-- совпадении нормализованных строк. «цистрансизомерия» против эталона
-- «Цис-транс-изомерия (геометрическая, π-диастереомерия)» — верный ответ, но
-- получал is_correct = NULL, и студент видел отказ.
--
-- Стало: совпадение считается по вариантам эталона (сам эталон, текст без
-- скобок, содержимое скобок, элементы перечислений) и по форме без пробелов и
-- дефисов; опечатки в пределах 1–2 символов не снижают результат.

create or replace function public.medbiohim_answer_squash(p_value text)
returns text
language sql
immutable
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $fn$
  select translate(
    regexp_replace(lower(coalesce(p_value, '')), '[^[:alnum:]]+', '', 'g'),
    'ё', 'е'
  );
$fn$;

comment on function public.medbiohim_answer_squash(text) is
  'Форма ответа без пробелов, дефисов и пунктуации: «цис-транс-изомерия» = «цистрансизомерия».';

create or replace function public.medbiohim_answer_variants(p_reference text)
returns setof text
language plpgsql
immutable
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $fn$
declare
  v_text text := coalesce(p_reference, '');
  v_without text;
  v_group text;
  v_part text;
begin
  if btrim(v_text) = '' then
    return;
  end if;

  return next v_text;

  -- Текст без пояснений в скобках: «Цис-транс-изомерия (геометрическая, …)».
  v_without := btrim(regexp_replace(v_text, '\\([^)]*\\)', ' ', 'g'));
  if v_without <> '' then
    return next v_without;
  end if;

  -- Содержимое скобок и его элементы: синонимы того же ответа.
  for v_group in select unnest(regexp_matches(v_text, '\\(([^)]*)\\)', 'g')) loop
    if btrim(v_group) <> '' then
      return next btrim(v_group);
      for v_part in select unnest(string_to_array(v_group, ',')) loop
        if btrim(v_part) <> '' then
          return next btrim(v_part);
        end if;
      end loop;
      for v_part in select unnest(string_to_array(v_group, ';')) loop
        if btrim(v_part) <> '' then
          return next btrim(v_part);
        end if;
      end loop;
    end if;
  end loop;
end;
$fn$;

comment on function public.medbiohim_answer_variants(text) is
  'Варианты написания эталона: сам эталон, текст без скобок, содержимое скобок и его элементы.';

create or replace function public.medbiohim_answer_matches(p_given text, p_reference text)
returns boolean
language plpgsql
immutable
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $fn$
declare
  v_given text := public.medbiohim_answer_squash(p_given);
  v_variant text;
  v_ref text;
  v_distance integer;
begin
  if v_given = '' or btrim(coalesce(p_reference, '')) = '' then
    return false;
  end if;

  for v_variant in select * from public.medbiohim_answer_variants(p_reference) loop
    v_ref := public.medbiohim_answer_squash(v_variant);
    if v_ref = '' then
      continue;
    end if;

    if v_given = v_ref then
      return true;
    end if;

    -- Краткая форма названия: «цистрансизомерия» ⊂ «цистрансизомерия…».
    if length(v_given) >= 5 and position(v_given in v_ref) = 1 then
      return true;
    end if;

    -- Пояснение к точному термину: «геометрическая изомерия».
    if length(v_ref) >= 5 and position(v_ref in v_given) = 1
       and length(v_given) - length(v_ref) <= 15 then
      return true;
    end if;

    -- Опечатки: одна на коротких ответах, две на длинных.
    if length(v_given) >= 4 then
      begin
        v_distance := levenshtein(v_given, v_ref);
      exception when others then
        v_distance := 99;
      end;
      if v_distance <= case when length(v_given) >= 12 then 2 else 1 end then
        return true;
      end if;
    end if;
  end loop;

  return false;
end;
$fn$;

comment on function public.medbiohim_answer_matches(text, text) is
  'Проверка открытого ответа: совпадение по вариантам эталона, слитной записи и опечаткам.';
