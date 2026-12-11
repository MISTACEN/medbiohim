#!/usr/bin/env python3.13
"""Соответствия химии: из методички в базу — обе колонки, как в книге.

Как сейчас (проверено на сайте 11.12): в банке у задания-соответствия видно
только левую колонку, а «эталон не сопоставлен с вариантами»; выбрать неверную
правую часть нельзя, потому что список правых собирается из самого эталона.

Как надо: у вопроса две стороны —
* `options` = левые части (`side:"left"`) **и** все правые части из книги, включая
  неверные (`side:"right"`);
* `answer` = правильные правые значения в порядке левых.

Тогда интерфейс показывает слева обе подписи, а в списке справа — весь набор из
книги, и «угадать» нельзя.

    python3.13 tools/chem/import_matching_1to1.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
KEYED = ROOT / ".tmp" / "agents" / "matching-keyed.json"
TABLES = ROOT / "data" / "chemistry" / "matching-2026-12-11.json"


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


def main() -> int:
    ap = argparse.ArgumentParser(description="Соответствия химии один в один с методичкой")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    keyed = json.loads(KEYED.read_text(encoding="utf-8"))
    tables = json.loads(TABLES.read_text(encoding="utf-8"))
    headers = {(t["theme"], t["num"]): (t["left"][0] if t["left"] else "", t["right"][0] if t["right"] else "")
               for t in tables}

    env = load_env()
    stats: Counter[str] = Counter()
    plan: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, q.text, q.options, q.answer
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'chemistry_organic_physical' and q.type = 'matching'
        """)
        rows = cur.fetchall()

        by_left: dict[tuple, list] = defaultdict(list)
        for qid, text, options, answer in rows:
            labels = tuple(core((o.get("label") if isinstance(o, dict) else o) or "") for o in options or [])
            by_left[labels].append((str(qid), text, options, answer))

        for item in keyed:
            key = tuple(core(l) for l in item["lefts"])
            hits = [r for r in by_left.get(key, []) if (r[2] or [])]
            if not hits:
                stats["нет строки с такими левыми вариантами"] += 1
                continue
            qid = hits[0][0]
            left_header, right_header = headers.get((item["theme"], item["num"]), ("", ""))
            text = "Установите соответствие" + (f": {left_header} → {right_header}" if left_header and right_header else ".")
            options = ([{"key": str(index + 1), "label": label, "side": "left"} for index, label in enumerate(item["lefts"])]
                       + [{"key": chr(0x410 + index), "label": label, "side": "right"}
                          for index, label in enumerate(item["rights"])])
            answer = "|".join(item["answer"])
            plan.append({"id": qid, "theme": item["theme"], "num": item["num"], "text": text,
                         "options": options, "answer": answer})
            stats["переписать"] += 1

        if args.apply:
            for entry in plan:
                cur.execute("""update public.questions set text = %s, options = %s::jsonb, answer = %s,
                               answer_status = 'known' where id = %s""",
                            (entry["text"], json.dumps(entry["options"], ensure_ascii=False), entry["answer"], entry["id"]))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: {len(plan)}")
    for k, v in stats.most_common():
        print(f"  {v:4d}  {k}")
    if plan:
        sample = plan[0]
        print(f"\nпример: {sample['theme']} №{sample['num']} — {sample['text']}")
        print("  левые:", [o["label"] for o in sample["options"] if o["side"] == "left"])
        print("  правые:", [o["label"] for o in sample["options"] if o["side"] == "right"])
        print("  ответ :", sample["answer"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
