-- Пустые эталоны гистологии в БД: только чтение.
-- Предмет: histology (канонический id 977d78ca-7a58-4b0a-9e93-29d8e03f6946).
-- Запуск вручную, результат сохранить как JSON-массив [{id,text}]:
--   psql "$DB_URL" -At -F '\t' -f tools/histology/db-gaps.sql
select json_agg(json_build_object('id', q.id, 'text', q.text) order by q.id)
from public.questions q
where q.subject_id = '977d78ca-7a58-4b0a-9e93-29d8e03f6946'
  and q.is_published
  and (q.answer is null or btrim(q.answer) = '');
