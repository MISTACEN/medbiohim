# -*- coding: utf-8 -*-
"""Приведение ответов сайта к эталонам печатных методичек.

Источник — таблицы «Эталоны ответов» в тексте методичек (тот же разбор, что в
verify_site_answers.py). Скрипт сравнивает ответ по номеру вопроса и правит
только те поля, где набор цифр расходится с ключом. Пустая ячейка эталона и
вопросы без ключа не трогаются: по ним нужен бумажный оригинал.

Порядок цифр сохраняется — это важно для заданий «расположите в правильной
последовательности» (ключ «3651427» даёт «3,6,5,1,4,2,7»).

Run: python tools/physiology/apply_manual_keys.py
"""
from __future__ import annotations

import io
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from verify_site_answers import MANUALS, SITE, parse_answer_runs, pick_table, read_lines  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUTDIR = ROOT / "data" / "physiology" / "manuals-2026-11-28"


def digits(value: str) -> list[int]:
    return [int(char) for char in re.findall(r"\d", str(value or ""))]


def question_groups(doc: dict):
    """Банки/тесты сайта в том же порядке, что их читает сверка."""
    groups = []
    for bank in doc.get("banks") or []:
        groups.append((bank.get("title", ""), bank.get("questions") or []))
    for lesson in doc.get("lessons") or []:
        for test in lesson.get("tests") or []:
            title = "{0} · {1}".format(lesson.get("title", "")[:40], test.get("title", "")[:40])
            groups.append((title, test.get("questions") or []))
    return [(title, questions) for title, questions in groups if questions]


def save(path: Path, doc: dict) -> None:
    raw = path.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    text = json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    io.open(path, "w", encoding="utf-8", newline="").write(text)


def main() -> int:
    changes: list[str] = []
    skipped: list[str] = []
    for slug, (txt_name, site_name) in MANUALS.items():
        tables = parse_answer_runs(read_lines(txt_name))
        path = Path(SITE) / site_name
        doc = json.loads(io.open(path, encoding="utf-8").read())
        groups = question_groups(doc)
        by_order = len(tables) >= len(groups)
        for index, (title, questions) in enumerate(groups):
            numeric = [q for q in questions if not q.get("match")]
            numbers = [q.get("number") for q in numeric]
            table = tables[index] if by_order else pick_table(tables, numbers)
            for question in numeric:
                number = question.get("number")
                if number not in table:
                    skipped.append("{0} №{1}: ключа нет в эталоне".format(slug, number))
                    continue
                manual = digits(table[number])
                was = str(question.get("answer", ""))
                if manual == digits(was):
                    continue
                question["answer"] = ",".join(str(d) for d in manual)
                changes.append("{0} №{1}: {2} → {3} (ключ «{4}») — {5}".format(
                    slug, number, was, question["answer"], table[number],
                    (question.get("text") or "")[:90]))
        save(path, doc)
    # Журнал не затираем пустым прогоном: повторный запуск не должен стирать
    # историю уже сделанных правок.
    journal = OUTDIR / "manual-key-fixes.txt"
    if changes or not journal.exists():
        report = "\n".join(changes) + "\n\nБЕЗ КЛЮЧА В ЭТАЛОНЕ:\n" + "\n".join(skipped) + "\n"
        io.open(journal, "w", encoding="utf-8", newline="\n").write(report)
    print("ok: правок {0}, без ключа {1}".format(len(changes), len(skipped)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
