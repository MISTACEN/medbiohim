-- У-791: «что изменили и почему» — причина правки в журнале версий.
alter table public.content_versions add column if not exists note text;
comment on column public.content_versions.note is 'Причина правки, как её указал автор (change_note), У-791';
