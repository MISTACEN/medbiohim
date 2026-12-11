"""Статус каждого документа «вуз»: уже на сайте или ещё нет.

Источник списка — инвентарь `00_ИНДЕКС/inventory-2026-11-20b.csv` (там у каждого
файла предмет и тип). Проверяем три места, куда файл мог попасть:

1. `data/**/*.json` — разборы, из которых импортировали банки;
2. `public/content/**` — контент портала (лекции, атласы, банки);
3. `questions.source_key` в прод-базе — то, что реально дошло до студента.

Сопоставление по имени файла (без расширения, нормализованному): разборы хранят
путь источника, а не хеш, поэтому точнее не получится — зато видно, что осталось
нетронутым.

Запуск: python3.13 tools/vuz/status.py
Выход: .tmp/vuz-status.json + сводка в stdout
"""

from __future__ import annotations

import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

INVENTORY = Path(r"C:\Users\MISTACEN\Desktop\вуз\00_ИНДЕКС\inventory-2026-11-20b.csv")
OUT = Path(".tmp/vuz-status.json")
DOC_EXT = {".doc", ".docx", ".pdf", ".ppt", ".pptx", ".xls", ".xlsx", ".txt", ".md", ".csv", ".html", ".djvu"}


def core(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", value)


def repo_text() -> str:
    chunks: list[str] = []
    for pattern in ("data/**/*.json", "public/content/**/*.json"):
        for path in Path(".").glob(pattern):
            try:
                chunks.append(path.read_text(encoding="utf-8", errors="ignore"))
            except OSError:
                pass
    return "\n".join(chunks)


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def main() -> None:
    rows = [
        row
        for row in csv.DictReader(INVENTORY.read_text(encoding="utf-8-sig").splitlines())
        if row["ext"].lower() in DOC_EXT and "вуз" in row["path"]
    ]
    corpus = core(repo_text())
    db = env()
    with psycopg.connect(db["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("select distinct coalesce(source_key,'') from public.questions")
        keys = core(" ".join(row[0] for row in cur.fetchall()))

    status: list[dict] = []
    for row in rows:
        name = Path(row["path"]).stem
        token = core(name)
        # Короткие имена («01», «Тесты») дают ложные совпадения — их проверяем
        # только по точному вхождению.
        in_data = bool(token) and len(token) >= 6 and token in corpus
        in_db = bool(token) and len(token) >= 6 and token in keys
        status.append(
            {
                "path": row["path"],
                "subject": row["subject"],
                "type": row["type"],
                "ext": row["ext"],
                "size": int(row["size"] or 0),
                "in_data": in_data,
                "in_db": in_db,
                "status": "в базе" if in_db else "разобрано, не в базе" if in_data else "не тронуто",
            }
        )

    OUT.write_text(json.dumps(status, ensure_ascii=False, indent=1), encoding="utf-8")

    by_subject: dict[str, Counter] = defaultdict(Counter)
    for item in status:
        by_subject[item["subject"] or "(без предмета)"][item["status"]] += 1
    print(f"документов: {len(status)}")
    for subject, counts in sorted(by_subject.items(), key=lambda kv: -sum(kv[1].values())):
        total = sum(counts.values())
        print(f"{total:4d}  {subject:24s} " + " · ".join(f"{k}: {v}" for k, v in counts.most_common()))
    untouched = [item for item in status if item["status"] == "не тронуто"]
    print(f"\nне тронуто всего: {len(untouched)}")
    tests = [item for item in untouched if item["type"] in ("tests", "control", "exam")]
    print(f"из них похожи на тесты/контроль: {len(tests)}")


if __name__ == "__main__":
    main()
