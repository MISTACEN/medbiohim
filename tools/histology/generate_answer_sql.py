#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Генератор SQL для переноса эталонов в public.questions (только dry-run).

Локальный контент и БД живут раздельно: 167 пустых `has_answer` в БД нельзя
перечислить без доступа к базе (публичный API отдаёт 401, ключи не читаем).
Поэтому порядок такой:

1. Выгрузить пустые строки БД (только чтение, выполнять вручную/SQL-клиентом):
       psql ... -f tools/histology/db-gaps.sql > .tmp/histology-answers/db-gaps.json
2. Сопоставить с кандидатами по нормализованному тексту:
       python tools/histology/generate_answer_sql.py --db-rows .tmp/histology-answers/db-gaps.json
3. Проверить полученный .sql: он обёрнут в BEGIN … ROLLBACK, ничего не меняет,
   пока не заменишь ROLLBACK на COMMIT (и только после подтверждения владельца).

Скрипт НИКОГДА не подключается к БД и не выполняет SQL.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DEFAULT_CANDIDATES = REPO / ".tmp" / "histology-answers" / "candidates.json"
DEFAULT_OUT = REPO / ".tmp" / "histology-answers" / "answers-update.sql"


def norm(text: str) -> str:
    return re.sub(r"[^a-zа-яё0-9]+", " ", str(text).lower()).strip()


def dollar_quote(text: str) -> str:
    tag = "$ans$"
    while tag in text:
        tag = "$ans_" + tag.strip("$") + "$"
    return f"{tag}{text}{tag}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", type=Path, default=DEFAULT_CANDIDATES)
    parser.add_argument("--db-rows", type=Path, help="JSON [{id,text}] из db-gaps.sql")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    if not args.candidates.exists():
        raise SystemExit(f"нет кандидатов: {args.candidates}")
    candidates = [c for c in json.loads(args.candidates.read_text(encoding="utf-8")).get("candidates") or [] if c.get("answer")]
    if not candidates:
        print("кандидатов нет: SQL не нужен — локальных дословных ответов для пустых строк БД нет")
        return 0
    if not args.db_rows:
        print("--db-rows не задан: сначала выгрузите пустые строки по tools/histology/db-gaps.sql")
        return 2

    rows = json.loads(args.db_rows.read_text(encoding="utf-8"))
    if isinstance(rows, dict):
        rows = rows.get("rows") or rows.get("items") or []
    by_text = {norm(row.get("text")): row for row in rows}

    updates = []
    for candidate in candidates:
        row = by_text.get(norm(candidate["text"]))
        if not row or not row.get("id"):
            continue
        updates.append((row["id"], candidate["answer"], candidate["id"]))

    header = [
        "-- Сгенерировано tools/histology/generate_answer_sql.py",
        f"-- кандидатов: {len(candidates)}, совпало со строками БД: {len(updates)}",
        "-- Проверка: сначала выполнить целиком как транзакцию с ROLLBACK,",
        "-- затем заменить последний ROLLBACK на COMMIT только после подтверждения.",
        "begin;",
    ]
    body = [
        f"update public.questions\n   set answer = {dollar_quote(answer)},\n       has_answer = true\n where id = '{qid}'::uuid\n   and (answer is null or btrim(answer) = '');  -- {source}"
        for qid, answer, source in updates
    ]
    footer = ["select count(*) as updated_here from public.questions where id in ("
              + ", ".join(f"'{qid}'::uuid" for qid, _, _ in updates)
              + ") and has_answer;" if updates else "select 0 as updated_here;",
              "rollback;", ""]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text("\n\n".join(header + body + footer), encoding="utf-8")
    print(f"кандидатов: {len(candidates)}, совпало: {len(updates)}")
    print(f"SQL (ROLLBACK, не выполнен): {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
