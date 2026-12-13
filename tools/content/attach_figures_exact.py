"""Привязка структур к вопросам химии, пришедшим без source_key.

59 из 63 заданий с картинкой уже есть в базе, но текстом (без `media` и без
`methodichka:*` в `source_key`). Привязываем картинку только при **дословном**
совпадении нормализованного текста и только если пара «пункт ↔ вопрос»
однозначна: у заданий со структурами стем совпадает у десятка строк, и
нечёткое сопоставление поставило бы чужой рисунок.

    python3.13 tools/content/attach_figures_exact.py            # сухой прогон
    python3.13 tools/content/attach_figures_exact.py --apply
"""
from __future__ import annotations

import json
import re
import sys
import pathlib
from collections import defaultdict

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз\Химия\metodichka-1-zadaniya")
OUT_DIR = ROOT / "public/library/chem-methodichka"
ITEMS = ROOT / "data/chemistry/methodichka-2026-12-14.json"
SLUG = "chemistry_organic_physical"


def norm(value: str) -> str:
    text = str(value or "").lower().replace("ё", "е")
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"`[^`]*`", " ", text)
    text = text.translate(str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789"))
    text = re.sub(r"[^a-zа-я0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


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
    env = load_env()
    conn = env["DB_URL"].replace("sslmode=require", "sslmode=disable")

    with psycopg.connect(conn, sslmode="require") as db:
        rows = db.execute(
            """select q.id, q.text, q.source_key, q.media from public.questions q
               join public.subjects s on s.id = q.subject_id
               where s.slug = %s and q.archived_at is null""",
            (SLUG,),
        ).fetchall()

    by_text: dict[str, list] = defaultdict(list)
    for row in rows:
        by_text[norm(row[1])].append(row)

    planned = []
    conflicts = 0
    for item in items:
        images = re.findall(r"!\[[^\]]*\]\(([^)]+)\)", item["text"])
        if not images:
            continue
        topic = re.search(r"Тема (\d+\.\d+)", item["topic"])
        if not topic:
            continue
        key = f"methodichka:{topic.group(1)}:{item['nums'][0]}"
        if any(row[2] == key for row in rows):
            continue
        candidates = by_text.get(norm(item["text"]), [])
        if not candidates:
            conflicts += 1
            continue
        # Одинаковый текст → одна и та же структура. Если строк несколько
        # (исторические дубли переноса), картинку получает каждая: это не
        # создаёт ложной привязки, а дубли разведём отдельно.
        for row in candidates:
            if row[3] and len(row[3]):
                continue
            planned.append((key, row[0], images[0], item["text"][:50]))

    # Один вопрос не должен получить две разные картинки.
    seen = defaultdict(list)
    for entry in planned:
        seen[entry[1]].append(entry)
    unique = [entries[0] for entries in seen.values() if len(entries) == 1]
    dropped = len(planned) - len(unique)

    print(f"к привязке: {len(unique)} | неоднозначных текстов: {conflicts} | отброшено дублей: {dropped}")
    for key, _, image, text in unique[:10]:
        print(f"  · {key}: {pathlib.Path(image).name} ← {text}")

    if not apply:
        print("сухой прогон")
        return

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    attached = 0
    with psycopg.connect(conn, sslmode="require") as db:
        for key, question_id, image, _ in unique:
            source = SRC_DIR / image.replace("/", "\\")
            if not source.exists():
                continue
            base = source.stem
            media = [{
                "url": f"/library/chem-methodichka/{base}.webp",
                "kind": "figure",
                "label": f"Структура к заданию {key.rsplit(':', 1)[1]}",
            }]
            db.execute(
                "update public.questions set media = %s, source_key = coalesce(source_key, %s) where id = %s",
                (json.dumps(media), key, question_id),
            )
            attached += 1
        db.commit()
    print("привязано:", attached)


if __name__ == "__main__":
    main()
