"""Разбор банка «Физ.крови-эндМБХ 22.doc»: задания + эталоны ответов.

Документ устроен так: сначала идут тестовые задания (нумерация с 1 в каждом
блоке), затем таблицы «Эталоны ответов». В таблицах колонка «№ тестового
задания» пустая, а ответы идут в четыре колонки — то есть ответы лежат
столбцами: первый столбец — задания 1..R, второй — R+1..2R и так далее.
Проверяем это не на глаз: сопоставляем разобранные задания с базой и считаем,
при каком правиле чтения ответ совпадает с уже известным эталоном.

Запуск: python3.13 tools/physiology/parse_blood_endo_doc.py
Выход: data/physiology/blood-endo-2026-12-11.json
"""

from __future__ import annotations

import json
import re
from pathlib import Path

TXT = Path(".tmp/phys-blood.doc.txt")
OUT = Path("data/physiology/blood-endo-2026-12-11.json")

TASK_RE = re.compile(r"^\s*(\d{1,3})\.\s+(.+)$")
OPT_RE = re.compile(r"^\s*(\d)\)\s*(.*)$")


def read_lines() -> list[str]:
    return TXT.read_text(encoding="utf-8", errors="ignore").split("\n")


def parse_tasks(lines: list[str], start: int, end: int) -> list[dict]:
    """Задания блока: номер, текст (может переноситься), варианты."""
    tasks: list[dict] = []
    current: dict | None = None
    for line in lines[start - 1 : end - 1]:
        option = OPT_RE.match(line)
        if option and current is not None:
            current["options"].append(option.group(2).strip())
            continue
        task = TASK_RE.match(line)
        if task:
            if current is not None and current["options"]:
                tasks.append(current)
            current = {"num": int(task.group(1)), "text": task.group(2).strip(), "options": []}
            continue
        if current is not None and not current["options"] and line.strip():
            # Продолжение условия на следующей строке (в docx.txt переносы).
            if not line.strip().startswith("|"):
                current["text"] += " " + line.strip()
    if current is not None and current["options"]:
        tasks.append(current)
    return tasks


def parse_answer_tables(lines: list[str]) -> list[list[list[str]]]:
    """Таблицы эталонов: список таблиц, каждая — строки из 8 ячеек."""
    tables: list[list[list[str]]] = []
    current: list[list[str]] = []
    for line in lines:
        if not line.startswith("|"):
            if current:
                tables.append(current)
                current = []
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        # Строка с ответами: первая ячейка пустая, во второй — ответ.
        if len(cells) >= 2 and cells[0] == "" and re.fullmatch(r"[\d,\s]+", cells[1]):
            current.append(cells)
    if current:
        tables.append(current)
    return tables


def column_answers(table: list[list[str]]) -> list[str]:
    """Ответы по столбцам: сначала весь первый столбец, потом второй и т.д."""
    out: list[str] = []
    width = max((len(row) for row in table), default=0)
    for column in range(0, width, 2):
        for row in table:
            if column + 1 < len(row) and row[column + 1].strip():
                out.append(row[column + 1].strip())
    return out


def row_answers(table: list[list[str]]) -> list[str]:
    """Ответы построчно (для проверки гипотезы)."""
    out: list[str] = []
    for row in table:
        for column in range(1, len(row), 2):
            if row[column].strip():
                out.append(row[column].strip())
    return out


def main() -> None:
    lines = read_lines()
    blood = parse_tasks(lines, 2564, 4193)
    endo = parse_tasks(lines, 4193, 5206)
    tables = parse_answer_tables(lines)
    print(f"заданий: кровь {len(blood)}, эндокринная {len(endo)}")
    print(f"таблиц эталонов: {len(tables)} со строками {[len(t) for t in tables]}")

    payload = {
        "blood": blood,
        "endocrine": endo,
        "tables": {
            "column": [column_answers(t) for t in tables],
            "row": [row_answers(t) for t in tables],
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    for index, table in enumerate(tables):
        print(f"  таблица {index}: столбцами {len(column_answers(table))}, построчно {len(row_answers(table))}")


if __name__ == "__main__":
    main()
