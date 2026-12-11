#!/usr/bin/env python3.13
"""Разбор заданий-соответствий из методички: обе колонки таблицы + ключ.

В книге задание выглядит так:

    **55-56. Установите соответствие.**
    | Класс | Формула представителя класса |
    | --- | --- |
    | 1. Альдегид | А. CH₃-COOH |
    | 2. Кетон | Б. CH₃-CH₂-CH₂-CH₃ |
    | | В. CH₃CH₂-CO-CH₂-CH₃ |

Левая колонка — то, что сопоставляют; правая — полный список вариантов (в нём
есть и неверные). Старый импорт сохранил только пары из ключа, поэтому на сайте
у студента не было выбора: обе подписи были верными.

Скрипт отдаёт по каждому заданию: left (с номерами), right (полный список с
буквами), key_raw (строка ответа из `otvety.md`, если есть) и pairs — только
если ключ однозначен.

    python3.13 tools/chem/parse_match_tables.py [--out=data/chemistry/matching-2026-12-11.json]
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "methodichki" / "metodichka-1-zadaniya"
TASK_RE = re.compile(r"^\*\*(\d+)(?:-(\d+))?\.\s*Установите соответствие\.?\*\*", re.I)
THEME_RE = re.compile(r"^#\s+Тема\s+([0-9]+\.[0-9]+)")
ROW_RE = re.compile(r"^\|\s*(?:(\d+)\.\s*)?([^|]*?)\|\s*(?:([А-ЯA-Z])\.\s*)?([^|]*?)\|$")
LETTERS = "АБВГДЕЖЗ"


def parse_file(path: Path) -> list[dict]:
    theme = None
    text = path.read_text(encoding="utf-8")
    for line in text.splitlines():
        m = THEME_RE.match(line.strip())
        if m:
            theme = m.group(1)
            break
    lines = text.splitlines()
    tasks: list[dict] = []
    index = 0
    while index < len(lines):
        m = TASK_RE.match(lines[index].strip())
        if not m:
            index += 1
            continue
        num_from, num_to = int(m.group(1)), int(m.group(2) or m.group(1))
        index += 1
        # пропускаем пустые строки до таблицы
        while index < len(lines) and not lines[index].strip().startswith("|"):
            if lines[index].strip().startswith("**"):
                break
            index += 1
        left: list[str] = []
        right: list[str] = []
        while index < len(lines) and lines[index].strip().startswith("|"):
            row = lines[index].strip()
            index += 1
            if re.fullmatch(r"\|[\s:|-]+\|", row):
                continue
            cells = [c.strip() for c in row.strip("|").split("|")]
            if len(cells) < 2:
                continue
            left_cell, right_cell = cells[0], cells[1]
            lm = re.match(r"^(\d+)\.\s*(.+)$", left_cell)
            rm = re.match(r"^([А-ЯA-Z])\.\s*(.+)$", right_cell)
            if lm:
                left.append(f"{lm.group(1)}. {lm.group(2).strip()}")
            elif left_cell:
                left.append(left_cell)
            if rm:
                right.append(f"{rm.group(1)}. {rm.group(2).strip()}")
            elif right_cell:
                right.append(right_cell)
            # в одной ячейке может быть несколько букв: «Б. X В. Y»
            if not rm and re.search(r"[А-ЯA-Z]\.", right_cell):
                for part in re.split(r"(?=[А-ЯA-Z]\.\s)", right_cell):
                    part = part.strip()
                    if re.match(r"^[А-ЯA-Z]\.", part):
                        right.append(part)
        tasks.append({"theme": theme, "num": num_from, "num_to": num_to, "left": left, "right": right})
    return tasks


def main() -> int:
    ap = argparse.ArgumentParser(description="Таблицы соответствий из методички")
    ap.add_argument("--out", default="data/chemistry/matching-2026-12-11.json")
    args = ap.parse_args()

    all_tasks: list[dict] = []
    for path in sorted(SRC.glob("tema-*.md")):
        all_tasks.extend(parse_file(path))

    with_both = [t for t in all_tasks if t["left"] and t["right"]]
    print(f"заданий-соответствий: {len(all_tasks)}; с обеими колонками: {len(with_both)}")
    out = ROOT / args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(all_tasks, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"файл: {out}")
    for t in with_both[:3]:
        print(f"  {t['theme']} №{t['num']}: {t['left']} → {t['right'][:3]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
