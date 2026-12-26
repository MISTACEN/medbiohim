-- =============================================================================
-- files.storage_provider: убрать 'spaceweb' из files_storage_provider_check.
--
-- ЧЕРНОВИК (27.12.2026). НЕ ПРИМЕНЁН. Прод-БД в рамках задачи не менялась.
-- Требует отдельного разрешения на prod-DDL.
--
-- Замер прода (26.12, wave63-E §3):
--   * public.files = 1 строка: storage_provider='unknown', status='deleted';
--     строк 'spaceweb' = 0, 'b2' = 0, 'external' = 0, 'upstash_blob' = 0.
--   * Текущий constraint (после 20261017130000_files_upstash_blob_provider.sql):
--       CHECK (storage_provider = ANY (ARRAY['b2','spaceweb','external',
--                                            'unknown','upstash_blob']::text[]))
--   * SpaceWeb выведен из эксплуатации (ADR 0004 / wave63-E): таблиц, бакетов
--     и рантайма с 'spaceweb' в схеме нет — остался только этот CHECK.
--
-- Что делает миграция (аддитивно и идемпотентно):
--   1. Guard: если в public.files есть хотя бы одна строка со
--      storage_provider='spaceweb' — остановка (RAISE EXCEPTION → откат).
--   2. Guard: определение files_storage_provider_check читается из pg_constraint;
--      если constraint отсутствует или не содержит остальных ожидаемых значений
--      (b2/external/unknown/upstash_blob) — остановка.
--   3. Если 'spaceweb' в определении уже нет — no-op (повторный запуск безопасен).
--   4. Иначе DROP CONSTRAINT + ADD CONSTRAINT с набором
--      {b2, external, unknown, upstash_blob}.
--
-- Почему 'b2' остаётся допустимым: B2-бэкенд ещё есть в коде
-- (workers/api/src/lib/b2.ts, getStorageBackend: B2 → Upstash → null), возможны
-- исторические/ручные записи; удаление 'b2' — отдельное решение. 'upstash_blob'
-- уже разрешён и пишется новыми загрузками (workers/api/src/routes/files.ts).
--
-- Откат (вернуть точное состояние прода на 26.12):
--   ALTER TABLE public.files DROP CONSTRAINT IF EXISTS files_storage_provider_check;
--   ALTER TABLE public.files ADD CONSTRAINT files_storage_provider_check
--     CHECK (storage_provider = ANY (ARRAY['b2','spaceweb','external','unknown','upstash_blob']::text[]));
--
-- Проверка после применения (read-only, ожидаемые значения):
--   SELECT count(*) FROM public.files WHERE storage_provider = 'spaceweb';  -- 0
--   SELECT pg_get_constraintdef(oid) FROM pg_constraint
--    WHERE conrelid = 'public.files'::regclass
--      AND conname = 'files_storage_provider_check';
--   -- CHECK ((storage_provider = ANY (ARRAY['b2'::text, 'external'::text,
--   --   'unknown'::text, 'upstash_blob'::text]))) — без 'spaceweb'
-- =============================================================================

begin;

do $$
declare
  v_def text;
  v_spaceweb_rows bigint;
  v_val text;
  v_missing text := '';
  v_legacy_values text[] := array['b2', 'external', 'unknown', 'upstash_blob'];
begin
  if to_regclass('public.files') is null then
    raise exception 'files-storage-provider: таблица public.files не найдена';
  end if;

  -- Guard 1: ни одной строки 'spaceweb' в public.files.
  select count(*) into v_spaceweb_rows
    from public.files
   where storage_provider = 'spaceweb';
  if v_spaceweb_rows > 0 then
    raise exception 'files-storage-provider: в public.files % строк(и) со storage_provider = ''spaceweb'' — constraint не изменён', v_spaceweb_rows;
  end if;

  -- Guard 2: constraint существует и это именно CHECK на files.
  select pg_get_constraintdef(c.oid)
    into v_def
    from pg_constraint c
   where c.conrelid = 'public.files'::regclass
     and c.conname = 'files_storage_provider_check'
     and c.contype = 'c';
  if v_def is null then
    raise exception 'files-storage-provider: constraint files_storage_provider_check на public.files не найден';
  end if;

  -- Идемпотентность: 'spaceweb' уже убран — ничего не делаем.
  if position('''spaceweb''' in v_def) = 0 then
    raise notice 'files-storage-provider: files_storage_provider_check уже без spaceweb: %', v_def;
    return;
  end if;

  -- Guard 3: неожиданное определение не дропаем (защита от schema drift).
  foreach v_val in array v_legacy_values loop
    if position('''' || v_val || '''' in v_def) = 0 then
      v_missing := v_missing || v_val || ' ';
    end if;
  end loop;
  if v_missing <> '' then
    raise exception 'files-storage-provider: неожиданное определение files_storage_provider_check (%): нет значений % — constraint не изменён', v_def, v_missing;
  end if;

  execute 'alter table public.files drop constraint if exists files_storage_provider_check';
  execute 'alter table public.files add constraint files_storage_provider_check check (storage_provider = any (array[''b2'', ''external'', ''unknown'', ''upstash_blob'']::text[]))';
end
$$;

commit;
