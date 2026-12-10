"""Чистка стемов заданий-соответствий: убирает дублирующиеся левые части.

Что видит студент сейчас: «Установите соответствие. Название соединения:
Формула — 2-этоксипропан: диизопропилкетон», а ниже те же левые части ещё раз
как строки для сопоставления. Причина — стем собирали из заголовка таблицы
вместе с левой колонкой.

Скрипт ставит стем из книги: инструкция + контекст + «колонка1 → колонка2»,
без левых частей. Затрагивает только строки типа `matching`.

    python3.13 tools/chem/methodichki_clean_matching.py            # план
    python3.13 tools/chem/methodichki_clean_matching.py --apply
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

OUT = os.path.join(mg.ROOT, ".tmp")


def load_url() -> str:
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env["DB_URL"]


def clean(value: str) -> str:
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", str(value or ""))
    text = text.replace("*", "")
    text = re.sub(r"<su[pb]>(.*?)</su[pb]>", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def headers(block: dict) -> tuple[str, str] | None:
    for row in block["table"]:
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if len(cells) >= 2 and cells[0] and not re.match(r"^(\d+\.|[А-ЯA-Z]\.|---)", cells[0]) \
                and not re.match(r"^(\d+\.|[А-ЯA-Z]\.|---)", cells[1]):
            return clean(cells[0]), clean(cells[1])
    return None


def context(block: dict) -> str:
    parts = []
    for line in block["body"]:
        raw = line.strip()
        if not raw or raw == "---" or raw.startswith("|"):
            continue
        if mg.IMG_RE.search(raw) or mg.OPT_RE.match(raw) or mg.LET_RE.match(raw):
            continue
        # Сноски оцифровки («*Варианты В, Г, Д напечатаны в …*») и строки из
        # отдельных букв — не часть задания.
        if raw.startswith("*") or "напечатан" in raw.lower() or re.fullmatch(r"[\sА-ЯA-Z.,;—-]*", raw):
            continue
        if re.fullmatch(r"установите соответствие\.?", clean(raw), flags=re.IGNORECASE):
            continue
        parts.append(clean(raw))
    return " ".join(p for p in parts if p)


def stem(block: dict) -> str:
    pair = headers(block)
    body = context(block)
    if pair:
        head = f"{pair[0]} → {pair[1]}"
        return f"Установите соответствие. {body} {head}." if body else f"Установите соответствие. {head}."
    return f"Установите соответствие. {body}".strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    db, _ = mg.load_db()
    rows = {r["source_key"]: r for r in db if str(r.get("source_key") or "").startswith("dvgmu-2016-p1-")}

    blocks = []
    for name in mg.M1_ORDER:
        path = os.path.join(mg.MD_DIR, mg.LIB, name)
        if os.path.exists(path):
            for block in mg.parse_blocks(path):
                block["file"] = name
                blocks.append(block)
    mg.assign_themes(blocks)

    plan = []
    for block in blocks:
        if not block.get("table") or not headers(block):
            continue
        new = stem(block)
        if len(new) < 12:
            continue
        for num in block["nums"]:
            row = rows.get(f"dvgmu-2016-p1-{block['theme']}:{num}")
            if not row or str(row.get("type")) != "matching":
                continue
            old = str(row.get("text") or "")
            if mg.norm(old) == mg.norm(new):
                continue
            plan.append({"source_key": row["source_key"], "old": old, "new": new})

    print(f"к чистке: {len(plan)}")
    for item in plan[:8]:
        print(f"  {item['source_key']:26} «{item['old'][:56]}» → «{item['new'][:56]}»")

    if not args.apply:
        print("\nсухой прогон: ничего не записано")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    backup = os.path.join(OUT, f"matching-stems-{stamp}.json")
    os.makedirs(OUT, exist_ok=True)
    with open(backup, "w", encoding="utf-8") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=1)

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in plan:
                cur.execute("update public.questions set text = %s where source_key = %s",
                            (item["new"], item["source_key"]))
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1
    print(f"\nзаписано: {len(plan)}; бэкап: {backup}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
