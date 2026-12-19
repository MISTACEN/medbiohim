-- У-749 (pack-43): дедуп вопросов между банками — общий нормализованный ключ текста.
--
-- text_key = public.medbiohim_question_text_key(text):
--   NFKC → нижний регистр (латиница A-Z, кириллица А-ЯЁ) → ё→е →
--   удалить всё, кроме [0-9a-zа-я].
-- Тот же алгоритм в src/shared/questions/question-key.ts (questionTextKey) —
-- менять только вместе; паритет закреплён тестом question-key.test.ts.
-- translate() вместо lower() — чтобы регистр не зависел от локали/коллации БД.
-- normalize(..., NFKC) требует UTF-8 серверную кодировку (Supabase — UTF8).
--
-- ФАЙЛ НЕ ПРИМЕНЁН. Идемпотентно: колонка/индекс if not exists, функция
-- create or replace, backfill трогает только строки с text_key is null.

begin;

alter table public.questions add column if not exists text_key text;

create or replace function public.medbiohim_question_text_key(t text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    replace(
      translate(
        normalize(coalesce(t, ''), NFKC),
        'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
        'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюя'
      ),
      'ё', 'е'
    ),
    '[^0-9a-zа-я]', '', 'g'
  );
$$;

comment on function public.medbiohim_question_text_key(text) is
  'У-749: ключ текста вопроса для дедупа; 1:1 с questionTextKey (src/shared/questions/question-key.ts)';

update public.questions
   set text_key = public.medbiohim_question_text_key(text)
 where text_key is null;

-- md5(text_key): длинный нормализованный текст не влезает в btree-строку (8191 байт —
-- первый прогон на проде упал с «index row requires 11112 bytes»); равенство text_key
-- при поиске дублей остаётся точным, индекс лишь ускоряет сравнение по хэшу.
create index if not exists questions_subject_text_key_idx
  on public.questions (subject_id, (md5(text_key)));

comment on column public.questions.text_key is
  'У-749: нормализованный текст вопроса (medbiohim_question_text_key), индекс (subject_id, text_key) ищет дубли между банками';

commit;
