"""Прячет дубли вопросов методички: одинаковый стем и одинаковые варианты.

В книге один блок на две левые части оцифрован двумя номерами, поэтому в банке
появляются вопросы-близнецы. Скрипт оставляет первый (по номеру) и снимает с
публикации остальные — данные не удаляются, история попыток цела.

    python3.13 tools/chem/methodichki_hide_dups.py            # план
    python3.13 tools/chem/methodichki_hide_dups.py --apply
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import methodichki_gaps as mg  # noqa: E402
import psycopg  # noqa: E402


def load_url() -> str:
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env["DB_URL"]


def order_key(source_key: str) -> tuple:
    tail = source_key.split("-p1-")[1]
    theme, num = tail.split(":")
    return ([int(p) for p in theme.split(".")], int(num))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    db, _ = mg.load_db()
    rows = [r for r in db if re.match(r"dvgmu-2016-p1-", r.get("source_key") or "")]
    groups = defaultdict(list)
    for row in rows:
        options = tuple(mg.norm(str(o.get("label"))) for o in (row.get("options") or []))
        text = mg.norm(str(row.get("text") or ""))
        if not text or len(text) < 12:
            continue
        groups[(text, options)].append(row)

    plan = []
    for key, group in groups.items():
        if len(group) < 2:
            continue
        ordered = sorted(group, key=lambda r: order_key(r["source_key"]))
        keep = ordered[0]["source_key"]
        for row in ordered[1:]:
            if row.get("is_published") is False:
                continue
            plan.append({"hide": row["source_key"], "keep": keep,
                         "text": str(row.get("text"))[:70]})

    print(f"к скрытию: {len(plan)}")
    for item in plan[:10]:
        print(f"  скрыть {item['hide']:26} (оставить {item['keep']}) — «{item['text'][:44]}»")
    if not args.apply:
        print("\nсухой прогон: ничего не записано")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    path = os.path.join(mg.ROOT, ".tmp", f"hidden-dups-{stamp}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=1)

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in plan:
                cur.execute("update public.questions set is_published = false where source_key = %s",
                            (item["hide"],))
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1
    print(f"\nскрыто: {len(plan)}; бэкап: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
