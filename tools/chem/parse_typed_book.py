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
    """Тема определяется по заголовку, а вопросы — постранично: страницы идут по порядку."""
    themes: list[dict] = []
    current = None
    for number, text in enumerate(pages, start=1):
        if not text.strip():
            continue
        for mark in HEADER.finditer(text):
            current = {"code": mark.group(1), "title": " ".join(mark.group(2).split()),
                       "declared": int(mark.group(3)), "questions": [], "pages": []}
            themes.append(current)
        if current is None:
            continue
        current["pages"].append(number)
        current["questions"].extend(parse_page(text))
    # склеиваем одинаковые темы, если заголовок повторился
    merged: dict[str, dict] = {}
    for theme in themes:
        if theme["code"] in merged:
            merged[theme["code"]]["questions"].extend(theme["questions"])
            merged[theme["code"]]["pages"].extend(theme["pages"])
        else:
            merged[theme["code"]] = theme
    # Хвост за пределами объявленного числа вопросов — это страницы следующих тем,
    # у которых заголовок остался сканом. Их нельзя приписывать предыдущей теме:
    # номера совпадут с чужими, и пара «вопрос ↔ банк» получится ложной.
    result = []
    tail = []
    for theme in merged.values():
        limit = theme["declared"] or len(theme["questions"])
        result.append({**theme, "questions": theme["questions"][:limit]})
        tail.extend(theme["questions"][limit:])
    if tail:
        result.append({"code": "без темы", "title": "Страницы без набранного заголовка",
                       "declared": len(tail), "pages": [], "questions": tail})
    return result


def parse_page(text: str) -> list[dict]:
    """Вопросы одной страницы: «номер» → текст → варианты → «ОТВЕТ»."""
    questions = []
    starts = [m for m in re.finditer(r"(?m)^\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*$", text)]
    for index, start in enumerate(starts):
        end = starts[index + 1].start() if index + 1 < len(starts) else len(text)
        block = text[start.end():end]
        answer_match = ANSWER.search(block)
        if not answer_match:
            continue
        before = block[:answer_match.start()]
        flat = " ".join(before.split())
        options = [m.group(2).strip(" ;,.") for m in
                   re.finditer(r"(?:^|\s)([1-5])\)\s*(.*?)(?=(?:\s[1-5]\))|$)", flat)]
        options = [option for option in options if option]
        first_option = re.search(r"(?:^|\s)[1-5]\)", flat)
        stem = (flat[:first_option.start()] if first_option else flat).strip()
        if not stem:
            continue
        questions.append({"number": int(start.group(1)),
                          "number_to": int(start.group(2)) if start.group(2) else None,
                          "text": stem, "options": options,
                          "answer": answer_match.group(1).strip()})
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
        questions = theme["questions"]
        total += len(questions)
        with_options = sum(1 for q in questions if len(q["options"]) >= 2)
        print(f"{theme['code']:6} {theme['title'][:26]:26}{theme['declared']:>8}{len(questions):>10}{with_options:>11}")
        result.append({**{k: theme[k] for k in ("code", "title", "declared")}, "pages": theme["pages"], "questions": questions})
    payload = {"source": "Сборник ДВГМУ 2016, часть I — набранные страницы", "themes": result, "parsed": total}
    json.dump(payload, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"\nвсего вопросов: {total} | тем: {len(themes)}")
    print("сохранено:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
