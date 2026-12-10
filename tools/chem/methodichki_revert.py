"""Откат последней записи methodichki_reimport.py по резервной копии.

Берёт `.tmp/methodichki-reimport-<ts>.json` (план с полями `before`) и возвращает
`answer`/`options` тем строкам, которые успели измениться. Тексты не трогает.

    python3.13 tools/chem/methodichki_revert.py .tmp/methodichki-reimport-<ts>.json
"""
from __future__ import annotations

import json
import os
import sys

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


def main() -> int:
    if len(sys.argv) < 2:
        print("укажите файл бэкапа: .tmp/methodichki-reimport-<ts>.json")
        return 2
    path = sys.argv[1]
    if not os.path.isabs(path):
        path = os.path.join(mg.ROOT, path)
    data = json.load(open(path, encoding="utf-8"))
    plan = data.get("plan") if isinstance(data, dict) else data
    plan = plan or []
    fields = {"text", "options", "answer", "media", "type"}
    targets = [item for item in plan if fields & set(item.get("before") or {})]
    print(f"строк к откату: {len(targets)}")

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in targets:
                before = item["before"]
                sets, values = [], []
                if "answer" in before:
                    sets.append("answer = %s")
                    values.append(before["answer"])
                if "text" in before:
                    sets.append("text = %s")
                    values.append(before["text"])
                if "type" in before:
                    sets.append("type = %s::question_type")
                    values.append(before["type"])
                if "media" in before:
                    sets.append("media = %s::jsonb")
                    values.append(json.dumps(before["media"], ensure_ascii=False))
                if "options" in before:
                    sets.append("options = %s::jsonb")
                    values.append(json.dumps(before["options"], ensure_ascii=False))
                if not sets:
                    continue
                values.append(item["source_key"])
                cur.execute(f"update public.questions set {', '.join(sets)} where source_key = %s", values)
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат не выполнен:", exc)
            return 1
    print("готово")
    return 0


if __name__ == "__main__":
    sys.exit(main())
