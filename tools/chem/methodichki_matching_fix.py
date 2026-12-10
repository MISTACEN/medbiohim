"""Собирает задания-соответствия так, как они напечатаны в книге.

В оцифровке один блок занимает пару номеров (22-23, 24-25 …): таблица «левая
часть → правая часть» плюс буквы ключа на каждый номер. На сайте из этого
получалось два одинаковых вопроса с потерянным эталоном.

Скрипт на каждый блок:
  • берёт левые части в порядке книги и правые части по буквам ключа;
  • пишет одному вопросу стем «Установите соответствие. <кол.1> → <кол.2>.»,
    варианты — левые части, эталон — правые части через « | » в том же порядке;
  • второй номер блока скрывает (`is_published = false`), чтобы не было близнеца.

    python3.13 tools/chem/methodichki_matching_fix.py            # план
    python3.13 tools/chem/methodichki_matching_fix.py --apply
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import methodichki_gaps as mg  # noqa: E402
import psycopg  # noqa: E402

LETTERS = "АБВГДЕ"


def load_url() -> str:
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env["DB_URL"]


def clean(value: str) -> str:
    text = str(value or "").replace("*", "")
    text = re.sub(r"<su[pb]>(.*?)</su[pb]>", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def cells(row: str) -> list[str]:
    return [c.strip() for c in row.strip().strip("|").split("|")]


def parse_block(block: dict) -> tuple[list[str], dict[str, str], tuple[str, str]] | None:
    lefts, rights, header = [], {}, None
    for row in block["table"]:
        parts = cells(row)
        if len(parts) < 2 or parts[0] == "---":
            continue
        left, right = parts[0], parts[1]
        if header is None and not re.match(r"^(\d+\.|[А-ЯA-Z]\.)", left) and right:
            header = (clean(left), clean(right))
            continue
        m = re.match(r"^(\d+)\.\s*(.+)$", left)
        if m:
            lefts.append(clean(m.group(2)))
        m = re.match(r"^([А-ЯA-Z])\.\s*(.+)$", right)
        if m:
            rights.setdefault(m.group(1), clean(m.group(2)))
    if not lefts or not rights or not header:
        return None
    return lefts, rights, header


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    db, _ = mg.load_db()
    rows = {r["source_key"]: r for r in db if str(r.get("source_key") or "").startswith("dvgmu-2016-p1-")}
    keys = mg.parse_keys(os.path.join(mg.MD_DIR, mg.LIB, "otvety.md"))

    blocks = []
    for name in mg.M1_ORDER:
        path = os.path.join(mg.MD_DIR, mg.LIB, name)
        if os.path.exists(path):
            for block in mg.parse_blocks(path):
                block["file"] = name
                blocks.append(block)
    mg.assign_themes(blocks)

    plan, unresolved = [], []
    for block in blocks:
        parsed = parse_block(block)
        if not parsed:
            continue
        lefts, rights, header = parsed
        answers = []
        for num in block["nums"]:
            letter = str(keys.get((block["theme"], num)) or "").strip().upper()
            if letter and letter in rights:
                answers.append(rights[letter])
            elif letter and letter in LETTERS:
                answers.append(letter)
            else:
                answers.append("")
        if not any(answers):
            unresolved.append({"nums": block["nums"], "theme": block["theme"], "why": "нет ключа"})
            continue

        stem = f"Установите соответствие. {header[0]} → {header[1]}."
        first = rows.get(f"dvgmu-2016-p1-{block['theme']}:{block['nums'][0]}")
        if not first:
            unresolved.append({"nums": block["nums"], "theme": block["theme"], "why": "нет строки"})
            continue
        plan.append({
            "source_key": first["source_key"],
            "stem": stem,
            "options": [{"id": "abcde"[i] if i < 5 else str(i), "label": left, "correct": False}
                        for i, left in enumerate(lefts)],
            "answer": " | ".join(a for a in answers if a),
            "hide": [f"dvgmu-2016-p1-{block['theme']}:{n}" for n in block["nums"][1:]],
            "old_answer": str(first.get("answer") or ""),
        })

    print(f"блоков к пересборке: {len(plan)} | без ключа: {len(unresolved)}")
    for item in plan[:8]:
        print(f"  {item['source_key']:26} эталон «{item['old_answer'][:34]}» → «{item['answer'][:44]}» (левых {len(item['options'])})")
    if unresolved:
        print("  без ключа:", [u["nums"] for u in unresolved[:8]])
    if not args.apply:
        print("\nсухой прогон: ничего не записано")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    path = os.path.join(mg.ROOT, ".tmp", f"matching-fix-{stamp}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=1)

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in plan:
                cur.execute(
                    "update public.questions set text = %s, options = %s::jsonb, answer = %s, type = 'matching'"
                    " where source_key = %s",
                    (item["stem"], json.dumps(item["options"], ensure_ascii=False), item["answer"],
                     item["source_key"]))
                for hidden in item["hide"]:
                    cur.execute("update public.questions set is_published = false where source_key = %s",
                                (hidden,))
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1
    print(f"\nобновлено: {len(plan)}; бэкап: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
