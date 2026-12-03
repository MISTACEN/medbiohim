-- Режим «Подписи (выбор)»: студент сопоставляет метку (А, Б, 1…) с настоящей
-- подписью из легенды карточки. Ограничения режимов не знали 'labels', из-за
-- чего POST /diagnosticum/start честно отвечал 503.
--
-- Затрагивает только справочники допустимых значений: данные не меняются.

alter table public.diagnosticum_attempts
  drop constraint if exists diagnosticum_attempts_mode_check;
alter table public.diagnosticum_attempts
  add constraint diagnosticum_attempts_mode_check
  check (mode in ('identify','structures','differential','complex','schema','exam','electronogram','labels'));

-- Своя серия тоже может идти в режиме подписей (карточки с легендой).
alter table public.trainings
  drop constraint if exists trainings_label_mode_check;
alter table public.trainings
  add constraint trainings_label_mode_check
  check (label_mode in ('with','without','manual','labels'));
