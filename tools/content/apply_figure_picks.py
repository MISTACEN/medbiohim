"""Применяет выбор ручной сверки структур (B-277).

На вход — JSON вида [{"image": "m1-p022-t48", "question_id": "…"}], который
выгружает страница `tmp/figure-review/index.html` (кнопка «Собрать JSON»).

    python3.13 tools/content/apply_figure_picks.py figure-picks.json [--apply]
"""
from __future__ import annotations

import json
import re
import sys
import pathlib

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]


def load_env() -> dict[str, str]:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip('"').strip("'")
    return env


def main() -> None:
    args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    if not args:
        print("нужен путь к figure-picks.json")
        return
    picks = json.loads(pathlib.Path(args[0]).read_text(encoding="utf-8"))
    apply = "--apply" in sys.argv
    env = load_env()
    conn = env["DB_URL"].replace("sslmode=require", "sslmode=disable")
    with psycopg.connect(conn, sslmode="require") as db:
        n = 0
        for pick in picks:
            image = str(pick["image"])
            num = image.rsplit("-t", 1)[-1].lstrip("0") or "1"
            media = [{"url": f"/library/chem-methodichka/{image}.webp", "kind": "figure",
                      "label": f"Структура к заданию {num}"}]
            print(f"· {image} → {pick['question_id']}")
            if apply:
                result = db.execute(
                    "update public.questions set media = %s where id = %s and jsonb_array_length(media) = 0",
                    (json.dumps(media), pick["question_id"]),
                )
                n += result.rowcount
        if apply:
            db.commit()
    print(("привязано: " + str(n)) if apply else "сухой прогон")


if __name__ == "__main__":
    main()
