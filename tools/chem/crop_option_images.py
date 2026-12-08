#!/usr/bin/env python3
"""Вырезает из сборника ДВГМУ строку варианта, на который указывает ОТВЕТ.

Зачем: у части вопросов варианты — структурные формулы. Они нарисованы векторно
(не картинками), поэтому `get_image_info()` их не видит: в тексте остаются только
маркеры `1) … 5)`, а справа от маркера — формула. Чтобы прочитать её глазами,
достаточно отрендерить прямоугольник строки варианта.

    python3 tools/chem/crop_option_images.py --pdf book.pdf --questions book2-typed.json --out out/
"""
from __future__ import annotations

import argparse
import json
import os
import re

import pymupdf

QUESTION_LINE = re.compile(r"^\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*$")
OPTION_MARK = re.compile(r"^\s*([1-5])\)\s*$")


def rows_of(page: "pymupdf.Page") -> list[dict]:
    """Список строк-вариантов: номер вопроса, номер варианта и вертикальные границы."""
    blocks = [b for b in page.get_text("blocks") if b[6] == 0]
    blocks.sort(key=lambda b: b[1])
    rows = []
    question = None
    option = None
    start_y = None
    for index, block in enumerate(blocks):
        first_line = block[4].strip().split("\n")[0]
        question_match = QUESTION_LINE.match(first_line)
        option_match = OPTION_MARK.match(first_line)
        if option_match:
            # закрываем предыдущую строку варианта
            if start_y is not None and rows:
                rows[-1]["y1"] = block[1]
            option = int(option_match.group(1))
            start_y = block[3]
            rows.append({"question": question, "option": option, "y0": start_y, "y1": None, "x0": block[2]})
        elif question_match:
            if start_y is not None and rows and rows[-1]["y1"] is None:
                rows[-1]["y1"] = block[1]
            question = int(question_match.group(1))
            option = None
            start_y = None
        elif first_line.startswith("ОТВЕТ"):
            if start_y is not None and rows and rows[-1]["y1"] is None:
                rows[-1]["y1"] = block[1]
            start_y = None
    if start_y is not None and rows and rows[-1]["y1"] is None:
        rows[-1]["y1"] = start_y + 40
    return [row for row in rows if row["question"] is not None and row["y1"]]


def main() -> int:
    parser = argparse.ArgumentParser(description="Кропы вариантов, на которые указывает ключ")
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--questions", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--zoom", type=float, default=3.0)
    parser.add_argument("--full", action="store_true", help="резать весь вопрос вместе со строкой ОТВЕТ")
    args = parser.parse_args()

    book = json.load(open(args.questions, encoding="utf-8"))
    answers = {}
    for theme in book["themes"]:
        for question in theme["questions"]:
            if question["answer"].strip().isdigit():
                answers[question["number"]] = question["answer"].strip()

    os.makedirs(args.out, exist_ok=True)
    document = pymupdf.open(args.pdf)
    saved = 0
    manifest = []
    for page_number in range(document.page_count):
        page = document[page_number]
        rows = rows_of(page)
        if args.full:
            by_question: dict[int, list[dict]] = {}
            for row in rows:
                by_question.setdefault(row["question"], []).append(row)
            for question, group in by_question.items():
                top = min(row["y0"] for row in group) - 24
                bottom = max(row["y1"] for row in group) + 26
                rect = pymupdf.Rect(0, max(0, top), page.rect.width, min(page.rect.height, bottom))
                if rect.height < 20:
                    continue
                pixmap = page.get_pixmap(clip=rect, matrix=pymupdf.Matrix(args.zoom, args.zoom))
                name = f"full-q{question:03d}-p{page_number + 1}.png"
                pixmap.save(os.path.join(args.out, name))
                manifest.append({"question": question, "option": None, "page": page_number + 1,
                                 "file": name, "kind": "full"})
                saved += 1
            continue
        for row in rows:
            target = answers.get(row["question"])
            if target is None or int(target) != row["option"]:
                continue
            width = page.rect.width
            # берём всю ширину строки: вариант бывает и текстом, и формулой справа
            rect = pymupdf.Rect(0, row["y0"] - 2, width, row["y1"] + 2)
            if rect.width < 30 or rect.height < 8:
                continue
            pixmap = page.get_pixmap(clip=rect, matrix=pymupdf.Matrix(args.zoom, args.zoom))
            name = f"q{row['question']:03d}-opt{row['option']}-p{page_number + 1}.png"
            pixmap.save(os.path.join(args.out, name))
            manifest.append({"question": row["question"], "option": row["option"],
                             "page": page_number + 1, "file": name})
            saved += 1

    json.dump(manifest, open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"кропов сохранено: {saved}")
    print("каталог:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
