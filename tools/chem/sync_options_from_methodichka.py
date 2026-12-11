#!/usr/bin/env python3.13
"""Выправить варианты и ответы химии там, где номер задания известен точно.

Строки с ключом `chem-part1-t<тема>-q<номер>` привязаны к заданию методички по
номеру, поэтому здесь не нужно угадывать соответствие: берём задание из разбора
и переносим из него варианты и ответ.

Не трогаем то, что нельзя проверить:
* варианты книги с повторами или следами OCR (`?`, `J` вместо `I`);
* задания-соответствия (у них нет набора вариантов);
* строки без точного номера.

    python3.13 tools/chem/sync_options_from_methodichka.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"
KEY_RE = re.compile(r"^chem-part1-t([0-9]+)_([0-9]+)-q([0-9]+)$")


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def core(value: str) -> str:
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", v)


def sane(labels: list[str]) -> bool:
    return (len(labels) >= 2
            and len({core(x) for x in labels}) == len(labels)
            and all("?" not in x and not re.search(r"(^|[^A-Za-z])J([^A-Za-z]|$)", x) for x in labels))


def trusted(answer: str) -> bool:
    a = (answer or "").strip()
    return bool(a) and "?" not in a and not re.search(r"(^|[^A-Za-z])J([^A-Za-z]|$)", a)


def main() -> int:
    ap = argparse.ArgumentParser(description="Варианты и ответы химии из методички")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    src = json.loads(SRC.read_text(encoding="utf-8"))["themes"]
    env = load_env()
    stats: Counter[str] = Counter()
    pending = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, coalesce(q.source_key, ''), q.options, btrim(coalesce(q.answer, ''))
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'chemistry_organic_physical' and q.source_key like 'chem-part1%'
        """)
        rows = {}
        for qid, key, options, answer in cur.fetchall():
            m = KEY_RE.match(key)
            if m:
                rows[(f"{m.group(1)}.{m.group(2)}", int(m.group(3)))] = (str(qid), options, answer)

        for theme, block in src.items():
            for item in block["items"]:
                if item["kind"] != "mcq":
                    continue
                row = rows.get((theme, item["num"]))
                if not row:
                    stats["нет строки с точным номером"] += 1
                    continue
                qid, db_options, db_answer = row
                labels = [o["label"] for o in item["options"]]

                if not sane(labels):
                    stats["варианты книги не годятся"] += 1
                    continue
                db_fp = sorted(core(x if isinstance(x, str) else x.get("label", "")) for x in db_options or [])
                if db_fp == sorted(core(x) for x in labels):
                    stats["варианты уже совпали"] += 1
                else:
                    stats["варианты выправлены"] += 1
                    pending.append(("options", qid, labels))

                src_answer = (item.get("answer") or "").strip()
                if src_answer and trusted(src_answer) and core(db_answer) != core(src_answer):
                    stats["ответы выправлены"] += 1
                    pending.append(("answer", qid, src_answer))

        if args.apply:
            for what, qid, value in pending:
                if what == "options":
                    cur.execute("update public.questions set options = %s::jsonb where id = %s",
                                (json.dumps([{"key": str(i + 1), "label": v} for i, v in enumerate(value)],
                                            ensure_ascii=False), qid))
                else:
                    cur.execute("update public.questions set answer = %s, answer_status = 'known' where id = %s",
                                (value, qid))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: изменений {len(pending)}")
    for k, v in stats.most_common():
        print(f"  {v:5d}  {k}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
