-- Волна 6, целостность диагностикума: режим `labels` есть в коде, но не в БД.
--
-- `DIAGNOSTICUM_MODES` (`workers/api/src/routes/diagnosticum/model.ts`) содержит
-- `labels`, `POST /diagnosticum/start` для него создаёт попытку с `mode='labels'`.
-- Ограничения из `20261126_diagnosticum_modes.sql` и
-- `20261127_diagnosticum_sessions.sql` перечисляют режимы явно и `labels` не знают:
-- вставка падает с 23514, API отвечает 503 — режим недоступен в production.
-- Это тот же класс дефекта, что был с `exam`/`electronogram` до 20261126.
--
-- Миграция аддитивная и идемпотентная: существующие строки не меняются, старые
-- значения остаются разрешёнными, повторный запуск пересоздаёт то же ограничение.

begin;

alter table public.diagnosticum_attempts
  drop constraint if exists diagnosticum_attempts_mode_check;

alter table public.diagnosticum_attempts
  add constraint diagnosticum_attempts_mode_check
  check (mode = any (array[
    'identify'::text,
    'structures'::text,
    'differential'::text,
    'complex'::text,
    'schema'::text,
    'exam'::text,
    'electronogram'::text,
    'labels'::text
  ]));

do $$
begin
  if to_regclass('public.diagnosticum_sessions') is null then
    return;
  end if;

  execute 'alter table public.diagnosticum_sessions
             drop constraint if exists diagnosticum_sessions_mode_check';

  execute $sql$
    alter table public.diagnosticum_sessions
      add constraint diagnosticum_sessions_mode_check
      check (mode in (
        'identify','structures','differential','complex','schema',
        'exam','electronogram','labels'
      ))
  $sql$;
end
$$;

commit;

-- Старые check-ограничения создавались без `labels`, поэтому в базе, куда эта
-- миграция ещё не применена, режим «Подписи» отвечает 503. Проверка после
-- применения:
--   select conname, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conname in ('diagnosticum_attempts_mode_check','diagnosticum_sessions_mode_check');
--   -- в обоих определениях должен быть labels
--
-- Откат: повторить блок выше без 'labels' (данные не затрагиваются).
