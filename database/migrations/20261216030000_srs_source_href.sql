-- У-798: контекстные SRS-карточки — ссылка на исходный объект/фрагмент.
alter table public.srs_cards add column if not exists source_href text;
comment on column public.srs_cards.source_href is 'Ссылка на источник карточки: /tests?view=questions&id=…, /lectures/…, /materials?open=… (У-798)';
