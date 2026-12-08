#!/usr/bin/env python3
"""Разбор набранных страниц сборника ДВГМУ 2016 (книга 2) в вопросы с ответами.

Книга — гибрид: часть тем набрана текстом (вопрос, варианты, `ОТВЕТ: N`), часть
пришла сканом. Набранные страницы несут готовый ключ, поэтому разбираем именно их.
Формат блока:

    12
    Текст вопроса
    1)
    вариант
    ...
    ОТВЕТ: 3

Задания «на соответствие» склеены попарно: `6–7` и ответ `ОТВЕТ: 6 — В; 7 — Д`.
"""
from __future__ import annotations

import argparse
import json
import re
import sys

HEADER = re.compile(r"ТЕМА\s*(\d+\.\d+)\s*\n?\s*(.+?)\n\s*(\d+)\s*вопрос", re.S)
QNUM = re.compile(r"(?m)^\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*$\n")
OPTION = re.compile(r"(?m)^\s*([1-5]|[А-Д])\s*\)\s*(.+?)\s*$|^\s*([1-5])\s*$\n\s*(.+?)\s*$")
ANSWER = re.compile(r"ОТВЕТ\s*[:：]\s*(.+)")


def split_themes(pages: list[str]) -> list[dict]:
    full = "\n".join(pages)
    marks = list(HEADER.finditer(full))
    themes = []
    for index, mark in enumerate(marks):
        end = marks[index + 1].start() if index + 1 < len(marks) else len(full)
        themes.append({
            "code": mark.group(1),
            "title": " ".join(mark.group(2).split()),
            "declared": int(mark.group(3)),
            "body": full[mark.end():end],
        })
    return themes


def parse_theme(theme: dict) -> list[dict]:
    """Режем тело темы по блокам «номер … ОТВЕТ»."""
    body = theme["body"]
    starts = [m for m in QNUM.finditer(body)]
    questions = []
    for index, start in enumerate(starts):
        end = starts[index + 1].start() if index + 1 < len(starts) else len(body)
        block = body[start.end():end]
        answer_match = ANSWER.search(block)
        if not answer_match:
            continue
        answer = answer_match.group(1).strip()
        before = block[:answer_match.start()]
        # Варианты бывают и каждый с новой строки, и в одну строку через «2)» — режем по маркерам.
        flat = " ".join(before.split())
        options = []
        for option in re.finditer(r"(?:^|\s)([1-5])\)\s*(.*?)(?=(?:\s[1-5]\))|$)", flat):
            value = option.group(2).strip(" ;,.")
            if value:
                options.append(value)
        # Текст вопроса — всё до первого варианта.
        first_option = OPTION.search(before)
        stem = " ".join((before[:first_option.start()] if first_option else before).split())
        if not stem:
            continue
        questions.append({
            "number": int(start.group(1)),
            "number_to": int(start.group(2)) if start.group(2) else None,
            "theme": theme["code"],
            "text": stem,
            "options": options,
            "answer": answer,
        })
    return questions


def main() -> int:
    parser = argparse.ArgumentParser(description="Разбор набранных страниц сборника ДВГМУ")
    parser.add_argument("--pages", required=True, help="JSON со списком текстов страниц")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    pages = json.load(open(args.pages, encoding="utf-8"))
    themes = split_themes(pages)
    if not themes:
        sys.exit("заголовков тем не найдено")
    result = []
    total = 0
    print(f"{'тема':16}{'объявлено':>10}{'разобрано':>10}  {'с ответом':>10}  вариантов")
    for theme in themes:
        questions = parse_theme(theme)
        total += len(questions)
        with_options = sum(1 for q in questions if len(q["options"]) >= 2)
        print(f"{theme['code']:6} {theme['title'][:26]:26}{theme['declared']:>8}{len(questions):>10}{with_options:>11}")
        result.append({**{k: theme[k] for k in ("code", "title", "declared")}, "questions": questions})
    payload = {"source": "Сборник ДВГМУ 2016, часть I — набранные страницы", "themes": result, "parsed": total}
    json.dump(payload, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"\nвсего вопросов: {total} | тем: {len(themes)}")
    print("сохранено:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
