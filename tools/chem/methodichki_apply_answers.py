"""Переставить эталоны mcq по ключу методички (сайт ← оцифровка).

Берёт `data/chemistry/methodichki-2026-12-09/answer-diff.json`, отбирает только
однозначные случаи — одиночный номер варианта (1–5) у вопроса с текстовыми
вариантами — и записывает эталон из книги: `answer` = текст варианта, флаг
`correct` = у этого варианта.

Последовательности («123»), буквы А–Д и соответствия НЕ трогает: там номер
варианта в ключе не равен порядку в `options`, нужна сверка глазами.

    python3.13 tools/chem/methodichki_apply_answers.py            # план
    python3.13 tools/chem/methodichki_apply_answers.py --apply    # запись

Резервная копия — .tmp/methodichki-answers-backup-<ts>.json.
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

DIFF = os.path.join(mg.ROOT, "data", "chemistry", "methodichki-2026-12-09", "answer-diff.json")


def load_url() -> str:
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env["DB_URL"]


def md_options() -> dict[tuple[str, int], list[str]]:
    """Варианты из оцифровки: (тема, номер) → список текстов в порядке книги."""
    blocks = []
    for name in mg.M1_ORDER:
        path = os.path.join(mg.MD_DIR, mg.LIB, name)
        if os.path.exists(path):
            for block in mg.parse_blocks(path):
                block["file"] = name
                blocks.append(block)
    mg.assign_themes(blocks)
    table = {}
    for block in blocks:
        for num in block["nums"]:
            if block.get("options"):
                table[(block["theme"], num)] = block["options"]
    return table


def md_order_matches(item: dict, table: dict) -> bool:
    """Порядок вариантов в БД совпадает с книгой — тогда номер ключа = индекс."""
    theme, num = item["source_key"].split("-p1-")[1].split(":")
    book = table.get((theme, int(num)))
    if not book:
        return False
    db = [mg.norm(str(o)) for o in item.get("options") or []]
    src = [mg.norm(str(o)) for o in book]
    if len(db) != len(src) or len(db) < 2:
        return False
    return sum(1 for a, b in zip(db, src) if a == b or a in b or b in a) >= len(db) - 1


def candidates() -> list[dict]:
    data = json.load(open(DIFF, encoding="utf-8"))
    table = md_options()
    out = []
    for item in data["diffs"]:
        if item.get("type") != "mcq":
            continue
        key = str(item.get("key") or "").strip()
        options = item.get("options") or []
        if not re.fullmatch(r"[1-5]", key) or len(options) < 2:
            continue
        index = int(key) - 1
        if index >= len(options):
            continue
        target = str(options[index] or "").strip()
        if not target or target == item.get("db"):
            continue
        if not md_order_matches(item, table):
            # Порядок вариантов в базе не совпадает с книгой — номер ключа
            # нельзя переводить в индекс, такие случаи только на вычитку.
            item["skipped_reason"] = "порядок вариантов не совпадает с книгой"
            out.append({**item, "index": index, "target": target, "apply": False})
            continue
        out.append({**item, "index": index, "target": target, "apply": True})
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    plan = candidates()
    ready = [i for i in plan if i.get("apply")]
    print(f"кандидатов: {len(plan)}, к записи: {len(ready)}")
    for item in plan:
        mark = "✓" if item.get("apply") else "·"
        print(f"  {mark} {item['source_key']:26} было «{str(item['db'])[:30]}» → «{item['target'][:30]}»")
    plan = ready
    if not args.apply:
        print("\nсухой прогон: ничего не записано (--apply чтобы применить)")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    backup_path = os.path.join(mg.ROOT, ".tmp", f"methodichki-answers-backup-{stamp}.json")
    backup = []

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in plan:
                cur.execute(
                    "select id::text, answer, options from public.questions where source_key = %s",
                    (item["source_key"],))
                row = cur.fetchone()
                if not row:
                    continue
                qid, answer, options = row
                opts = options if isinstance(options, list) else json.loads(options or "[]")
                if not opts:
                    continue
                new_options = []
                for i, opt in enumerate(opts):
                    new_options.append({**opt, "correct": i == item["index"]})
                backup.append({"id": qid, "source_key": item["source_key"],
                               "answer": answer, "options": opts})
                cur.execute(
                    "update public.questions set answer = %s, options = %s::jsonb where id = %s",
                    (item["target"], json.dumps(new_options, ensure_ascii=False), qid))
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1

    os.makedirs(os.path.dirname(backup_path), exist_ok=True)
    with open(backup_path, "w", encoding="utf-8") as fh:
        json.dump(backup, fh, ensure_ascii=False, indent=1)
    print(f"\nзаписано: {len(backup)}; резервная копия: {backup_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
