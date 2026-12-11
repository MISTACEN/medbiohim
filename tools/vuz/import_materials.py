"""Импорт конспектов и сборников «вуз» в раздел «Материалы» на сайте.

Файлы в папке «вуз» названы как угодно: в «Тестах» лежат ответы к экзамену, в
«Прочем» — методички. Поэтому берём не папку, а текст: он уже извлечён в
`.tmp/vuz-text/`, и класс определён (`тест с ответами`, `лекция/конспект`,
`вопросы/билеты`).

Что делает: превращает текст в HTML (абзацы + заголовки нумерованных пунктов) и
кладёт строкой в `public.materials`, откуда сайт показывает раздел
`/materials?subject_slug=…`. Ключ `vuz:<файл>` защищает от повторного импорта.

Запуск: python3.13 tools/vuz/import_materials.py --files=<json> [--apply]
Формат json: [{"subject": "histology", "title": "...", "path": "...", "kind": "docx"}]
"""

from __future__ import annotations

import argparse
import html
import json
import re
from pathlib import Path

import psycopg

TEXT_DIR = Path(".tmp/vuz-text")


def slug(path: str) -> str:
    return re.sub(r"[^\w.-]+", "_", path.replace("\\", "/").split("вуз/")[-1])[:150]


ENUM_TYPES = {
    "doc": "docx", "docx": "docx", "pdf": "pdf", "ppt": "pptx", "pptx": "pptx",
    "xls": "table", "xlsx": "table", "txt": "html", "md": "html", "csv": "table", "html": "html",
}


def material_type(kind: str) -> str:
    """`material_type` — enum в базе; произвольное значение он не примет."""
    return ENUM_TYPES.get((kind or "").lower().lstrip("."), "other")


def to_html(text: str) -> str:
    """Абзацы → <p>, нумерованные пункты → <h3> (по ним работает поиск по разделам)."""
    # PDF-обвязка иногда отдаёт NUL и прочие управляющие байты — Postgres такое
    # в text не принимает и весь пакет падал на одном файле.
    text = text.replace("\x00", "").replace("\x0c", "\n")
    text = "".join(ch for ch in text if ch == "\n" or ch == "\t" or ord(ch) >= 32)
    blocks: list[str] = []
    for raw in text.split("\n"):
        line = raw.strip()
        if not line:
            continue
        escaped = html.escape(line)
        if re.match(r"^\d{1,3}[.)]\s+\S", line) and len(line) < 200:
            blocks.append(f"<h3>{escaped}</h3>")
        else:
            blocks.append(f"<p>{escaped}</p>")
    return "\n".join(blocks)


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--files", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    spec = json.loads(Path(args.files).read_text(encoding="utf-8"))
    db = env()
    added = skipped = 0
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            for item in spec:
                name = slug(item["path"])
                text_path = TEXT_DIR / f"{name}.txt"
                if not text_path.exists():
                    print(f"нет текста: {item['path']}")
                    skipped += 1
                    continue
                text = text_path.read_text(encoding="utf-8", errors="ignore")
                if len(text) < 800:
                    skipped += 1
                    continue
                key = f"vuz:{name}"
                cur.execute("select 1 from public.materials where source_key=%s", (key,))
                if cur.fetchone():
                    skipped += 1
                    continue
                cur.execute(
                    """select id from public.subjects where slug=%s and is_active
                       order by (select count(*) from public.materials m where m.subject_id=subjects.id) desc
                       limit 1""",
                    (item["subject"],),
                )
                row = cur.fetchone()
                if not row:
                    print(f"нет предмета {item['subject']} для {item['path']}")
                    skipped += 1
                    continue
                if args.apply:
                    cur.execute(
                        """insert into public.materials
                             (subject_id, type, title, content_html, is_published, source_key)
                           values (%s, %s, %s, %s, true, %s)""",
                        (row[0], material_type(item.get("kind", "docx")), item["title"], to_html(text), key),
                    )
                added += 1
                print(f"+ {item['subject']:12s} {item['title'][:60]} ({len(text)} знаков)")
        if args.apply:
            conn.commit()

    print(f"\n{'добавлено' if args.apply else 'в плане'}: {added}, пропущено: {skipped}")


if __name__ == "__main__":
    main()
