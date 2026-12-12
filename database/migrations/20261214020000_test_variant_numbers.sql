-- Ф9-15: вариант теста как отдельная сущность в попытке.
--
-- Конструктор (`medbiohim_build_test_variants`) создаёт каждому варианту свою
-- строку в `tests`, а номер варианта пишет только в описание: «Вариант: 2/3».
-- Из-за этого результат попытки нельзя было связать с «вариантом 2 из 3» —
-- ни в интерфейсе, ни в аналитике по группе.
--
-- Триггер выносит номер из описания в колонки. Так RPC остаётся как есть
-- (его текст — часть базы), а новые колонки заполняются для любого пути
-- создания: конструктор, импорт, ручное создание с текстом «Вариант: N/M».

alter table public.tests add column if not exists variant_number integer;
alter table public.tests add column if not exists variant_total integer;

create or replace function public.tests_fill_variant_number()
returns trigger
language plpgsql
as $$
declare
  m text[];
begin
  m := regexp_match(coalesce(new.description, ''), 'Вариант:\s*(\d{1,2})\s*/\s*(\d{1,2})');
  if m is not null then
    new.variant_number := m[1]::int;
    new.variant_total := m[2]::int;
  end if;
  return new;
end;
$$;

drop trigger if exists tests_fill_variant_number on public.tests;
create trigger tests_fill_variant_number
  before insert or update of description on public.tests
  for each row execute function public.tests_fill_variant_number();

-- Задним числом: уже собранные варианты (у них номер лежит в описании).
update public.tests
   set variant_number = (regexp_match(description, 'Вариант:\s*(\d{1,2})\s*/\s*(\d{1,2})'))[1]::int,
       variant_total = (regexp_match(description, 'Вариант:\s*(\d{1,2})\s*/\s*(\d{1,2})'))[2]::int
 where description ~ 'Вариант:\s*\d{1,2}\s*/\s*\d{1,2}'
   and variant_number is null;

create index if not exists tests_variant_number_idx on public.tests (variant_number)
  where variant_number is not null;
