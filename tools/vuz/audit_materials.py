"""Аудит материалов одного предмета: мусорные названия, дубли, пустые тексты.

Скрипт ничего не меняет — печатает то, что нужно поправить руками или
`fix_titles.py --apply`, чтобы цикл «проверил в браузере → починил» не
превращался в правку вслепую.

Запуск: python3.13 tools/vuz/audit_materials.py --subject anatomy
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]

# Признаки заголовка-мусора
SIGNALS = [
    (re.compile(r"^(МИНЗДРАВ|МИНИСТЕР|Министерство|федеральное|Государственное|"
                r"Дальневосточный|Кафедра|УДК|УЧЕБНИК)", re.I), "служебная шапка"),
    (re.compile(r"^(---\s*лист|Эталоны ответов к|1\.\s*Ядро)"), "технический лист"),
    (re.compile(r"[A-Za-z]{3,}-zip-"), "имя файла архива"),
    (re.compile(r"^\s*[a-zа-я]"), "начало со строчной"),
    (re.compile(r"[,;:—-]\s*$"), "оборван на знаке"),
    (re.compile(r"\bExif|\bJFIF"), "мусор распознавания"),
]


def junk_reason(title: str) -> str | None:
    title = (title or "").strip()
    if not title:
        return "пустое"
    for pattern, reason in SIGNALS:
        if pattern.search(title):
            return reason
    if len(title) > 110:
        return "длиннее 110 знаков"
    letters = [ch for ch in title if ch.isalpha()]
    if letters:
        readable = sum(1 for ch in letters if ch.isascii() or "а" <= ch.lower() <= "я")
        if readable / len(letters) < 0.75:
            return "нечитаемые символы"
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--subject", required=True)
    args = parser.parse_args()

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(
            """select m.id, m.title, m.source_key, length(coalesce(m.content_html,'')), m.is_published
               from public.materials m join public.subjects s on s.id=m.subject_id
               where s.slug=%s order by m.title""",
            (args.subject,),
        )
        rows = cursor.fetchall()

    published = [row for row in rows if row[4]]
    print(f"{args.subject}: всего {len(rows)}, опубликовано {len(published)}")

    bad = [(title, reason, key) for _, title, key, _, pub in published
           if pub and (reason := junk_reason(title))]
    print(f"\nмусорных названий: {len(bad)}")
    for title, reason, key in bad[:40]:
        print(f"  [{reason:20}] {title[:64]!r}")
        print(f"  {'':22} ← {key[-64:]}")

    seen: dict[str, list[tuple[int, str]]] = {}
    for _, title, _, length, pub in published:
        if pub:
            seen.setdefault((title or "").strip().lower(), []).append((length, title))
    dups = {key: items for key, items in seen.items() if len(items) > 1}
    print(f"\nдублей названий: {len(dups)}")
    for key, items in list(dups.items())[:20]:
        print(f"  {items[0][1][:60]!r} × {len(items)}")

    empty = [title for _, title, _, length, pub in published if pub and length < 200]
    print(f"\nпочти пустых (меньше 200 знаков): {len(empty)}")
    for title in empty[:15]:
        print(f"  {title[:70]!r}")


if __name__ == "__main__":
    main()
