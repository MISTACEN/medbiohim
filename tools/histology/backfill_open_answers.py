#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SQL для дословных эталонов открытых вопросов гистологии (только генерация).

Почему это нужно. `tools/portals/import_histology_questions.mjs` при импорте
пишет `answer = null` для всех открытых вопросов:

    answer: options.length ? readableAnswer(q.answer, q.options) : null

Поэтому 143 открытых вопроса, у которых эталон есть в
`public/content/histology/*.json`, лежат в БД без ответа — это и есть большая
часть аудиторских «167 пустых эталонов» (143 open + 24 mcq).

Скрипт НЕ подключается к БД. Он собирает дословные пары «текст → эталон» из
локального контента и печатает транзакцию BEGIN … ROLLBACK: выполнить целиком
можно в любой момент, она ничего не меняет. Для записи — заменить последний
`rollback` на `commit` ПОСЛЕ подтверждения владельца и проверить счётчик.

    python tools/histology/backfill_open_answers.py
    python tools/histology/backfill_open_answers.py --out path.sql
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CONTENT = REPO / "public" / "content" / "histology"
DEFAULT_OUT = REPO / ".tmp" / "histology-answers" / "db-backfill-open.sql"
# Канонический subject гистологии (см. import_histology_questions.mjs: 977d78ca…).
SUBJECT_ID = "977d78ca-7a58-4b0a-9e93-29d8e03f6946"


def sql_literal(text: str) -> str:
    """Строковый литерал PostgreSQL: одинарные кавычки, без спец-эскейпов."""
    return "'" + re.sub(r"\s+", " ", text).strip().replace("'", "''") + "'"


def collect() -> list[tuple[str, str, str]]:
    rows: dict[str, tuple[str, str, str]] = {}
    for path in sorted(CONTENT.glob("*.json")):
        if path.name == "index.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for bank_index, bank in enumerate(data.get("banks") or []):
            for question in bank.get("questions") or []:
                if question.get("options"):
                    continue  # закрытые тесты — отдельный путь (readableAnswer)
                text = str(question.get("text") or "").strip()
                answer = str(question.get("answer") or "").strip()
                if len(text) < 8 or len(answer) < 3:
                    continue
                key = re.sub(r"\s+", " ", text)
                rows.setdefault(key, (text, answer, f"{path.name}:{bank_index}:{question.get('number')}"))
    return list(rows.values())


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    rows = collect()
    if not rows:
        print("дословных открытых эталонов нет — SQL не нужен")
        return 0

    values = ",\n".join(
        f"  ({sql_literal(text)}, {sql_literal(answer)}, {sql_literal(source)})"
        for text, answer, source in rows
    )
    sql = f"""-- Сгенерировано tools/histology/backfill_open_answers.py
-- Открытые вопросы гистологии с дословным эталоном в локальном контенте: {len(rows)}.
-- Импортёр (tools/portals/import_histology_questions.mjs) пишет для них answer=null.
-- Выполнять целиком как есть: транзакция заканчивается ROLLBACK и ничего не меняет.
-- Замена последнего ROLLBACK на COMMIT — только после подтверждения владельца.

begin;

with v(text, answer, src) as (
  values
{values}
)
-- У public.questions нет колонки has_answer (проверено по information_schema):
-- признак «есть эталон» выводится из answer is not null.
update public.questions q
   set answer = v.answer
  from v
 where q.subject_id = '{SUBJECT_ID}'::uuid
   and q.type = 'open'
   -- Импортёр дописывает к тексту пометку банка через пустую строку, а в
   -- самом тексте встречаются переносы и двойные пробелы. Поэтому сравниваем
   -- тексты, схлопнув пробелы с ОБЕИХ сторон: без этого dry-run давал 0
   -- совпадений при 143 кандидатах (проверено на проде).
   and (regexp_replace(btrim(q.text), '\s+', ' ', 'g') = v.text
        or left(regexp_replace(btrim(q.text), '\s+', ' ', 'g'), length(v.text) + 3)
           = v.text || chr(10) || chr(10) || '[')
   and (q.answer is null or btrim(q.answer) = '');

-- Сколько строк реально получило эталон в этой транзакции:
select count(*) as backfilled_open
  from public.questions q
  join (values
{values}
  ) as v(text, answer, src)
    on (regexp_replace(btrim(q.text), '\s+', ' ', 'g') = v.text
        or left(regexp_replace(btrim(q.text), '\s+', ' ', 'g'), length(v.text) + 3)
           = v.text || chr(10) || chr(10) || '[')
 where q.subject_id = '{SUBJECT_ID}'::uuid
   and q.type = 'open'
   and btrim(q.answer) <> '';

rollback;
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(sql, encoding="utf-8")
    print(f"открытых вопросов с дословным эталоном: {len(rows)}")
    print(f"SQL (BEGIN … ROLLBACK, не выполнен): {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
