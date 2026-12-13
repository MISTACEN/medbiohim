"""Привязка структур по номеру задания из `source_key` (B-277, остаток).

У вопросов химии ключи двух видов, и оба несут номер задания в книге:

  dvgmu-2016-p1-3.13:12   → тема 3.13, задание 12
  dvgmu-orgchem-2016:3.6-30 → тема 3.6, задание 30

Значит картинку можно поставить без сверки текста: находим в markdown
методички пункт с этим номером и берём его `img/…png` (webp уже нарезаны).
Это точная связка — не «похожий стем», а номер из источника.

    python3.13 tools/content/attach_figures_by_number.py            # сухой прогон
    python3.13 tools/content/attach_figures_by_number.py --apply
"""
from __future__ import annotations

import json
import re
import sys
import pathlib

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
ITEMS = ROOT / "data/chemistry/methodichka-2026-12-14.json"
SLUG = "chemistry_organic_physical"

KEY_PATTERNS = [
    re.compile(r"^dvgmu-2016-p1-(\d+\.\d+):(\d+)$"),
    re.compile(r"^dvgmu-orgchem-2016:(\d+\.\d+)-(\d+)$"),
]


def load_env() -> dict[str, str]:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip('"').strip("'")
    return env


def main() -> None:
    apply = "--apply" in sys.argv
    items = json.loads(ITEMS.read_text(encoding="utf-8"))

    index: dict[tuple[str, int], dict] = {}
    for item in items:
        topic = re.search(r"Тема (\d+\.\d+)", item["topic"])
        if not topic:
            continue
        images = re.findall(r"!\[[^\]]*\]\(([^)]+)\)", item["text"])
        if not images:
            continue
        for number in item["nums"]:
            index[(topic.group(1), number)] = {"image": images[0], "text": item["text"][:50]}
    print("пунктов с картинкой в указателе:", len(index))

    env = load_env()
    conn = env["DB_URL"].replace("sslmode=require", "sslmode=disable")
    with psycopg.connect(conn, sslmode="require") as db:
        rows = db.execute(
            """select q.id, q.source_key, q.media from public.questions q
               join public.subjects s on s.id = q.subject_id
               where s.slug = %s and q.archived_at is null and q.source_key is not null""",
            (SLUG,),
        ).fetchall()

        planned = []
        for question_id, source_key, media in rows:
            if media and len(media):
                continue
            parsed = None
            for pattern in KEY_PATTERNS:
                match = pattern.match(source_key)
                if match:
                    parsed = (match.group(1), int(match.group(2)))
                    break
            if not parsed:
                continue
            item = index.get(parsed)
            if not item:
                continue
            planned.append((source_key, question_id, item["image"], item["text"]))

        print("к привязке по номеру:", len(planned))
        for row in planned[:10]:
            print(f"  · {row[0]} ← {pathlib.Path(row[2]).name}")
        if not apply:
            print("сухой прогон")
            return

        attached = 0
        for source_key, question_id, image, _ in planned:
            name = pathlib.Path(image).stem
            media = [{
                "url": f"/library/chem-methodichka/{name}.webp",
                "kind": "figure",
                "label": f"Структура к заданию {source_key.rsplit(':', 1)[-1]}",
            }]
            db.execute("update public.questions set media = %s where id = %s", (json.dumps(media), question_id))
            attached += 1
        db.commit()
        print("привязано:", attached)


if __name__ == "__main__":
    main()
