#!/usr/bin/env python3
"""Разбор OCR-страниц методички в задания по темам.

Вход: каталог с `pNNN.txt` (выход tools/chem/ocr_book.py).
Выход: `data/chemistry/book/<slug>-tasks.json` — темы, задания с вариантами,
номер страницы PDF у каждого задания, плюс отчёт о качестве.

Правила разбора (проверены на сборнике ДВГМУ 2016):
* шапка темы — «Тема 3.4. НАЗВАНИЕ»; колонтитул повторяется на каждой странице,
  поэтому блок темы тянется до первой шапки ДРУГОЙ темы;
* задание — «N.» (точка), вариант — «N)» (скобка). Это единственное отличие,
  которое держится в OCR: иначе номера вариантов 1..5 принимаются за задания;
* нумерация заданий внутри темы монотонна; после шапки темы счётчик сбрасывается;
* если номер пропущен в OCR — допускаем скачок до 5; больше — считаем, что это
  чужой список, а не продолжение темы.

Что скрипт НЕ делает: не выдумывает ответы и не «чинит» формулы. Текст с
искажёнными формулами помечается `suspect: true` — такие задания нельзя
публиковать без ручной сверки по изображению страницы.

Использование:
    python3 tools/chem/parse_book.py --ocr data/chemistry/book/ocr
    python3 tools/chem/parse_book.py --ocr <dir> --slug dvGMU-part1 --min-options 3
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

THEME = re.compile(r"Тема\s+(\d+\.\d+)\s*[.\s|:]*\s*([А-ЯЁA-Z][А-ЯЁA-Z ,.\-]{3,70})")
TASK = re.compile(r"^\s*\|?\s*\|?\s*(\d{1,3})\s*\.\s+(.+)$")
OPTION = re.compile(r"^\s*\|?\s*([|1-6])\s*[).}]\s*(.+)$")
PAGE = re.compile(r"^<<PAGE (\d+)>>$")
# Формульные обломки OCR: латинские/кириллические смеси, «$», «;», одиночные символы.
SUSPECT = re.compile(r"\$|\b(?:СН|СЕ|Ма|№|Ауи|Ари)[\s;:=]|[;{}]|\b[А-ЯA-Z]{1,3}\d?[=;]")


def normalize(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("|", " ")).strip(" .·")


def read_pages(ocr_dir: str) -> tuple[str, int]:
    pages: list[tuple[int, str]] = []
    for name in sorted(os.listdir(ocr_dir)):
        if re.fullmatch(r"p\d{3}\.txt", name):
            with open(os.path.join(ocr_dir, name), encoding="utf-8") as handle:
                pages.append((int(name[1:4]), handle.read()))
    if not pages:
        sys.exit(f"В {ocr_dir} нет файлов pNNN.txt — сначала запустите tools/chem/ocr_book.py")
    raw = "".join(f"\n<<PAGE {number}>>\n{text}" for number, text in pages)
    return raw, len(pages)


def theme_blocks(raw: str) -> list[tuple[str, str, int, int]]:
    marks = [
        (match.start(), match.group(1), normalize(match.group(2)))
        for match in THEME.finditer(raw)
    ]
    blocks: list[tuple[str, str, int, int]] = []
    for index, (start, code, title) in enumerate(marks):
        if any(block[0] == code for block in blocks):
            continue
        end = len(raw)
        for later_start, later_code, _ in marks[index + 1:]:
            if later_code != code:
                end = later_start
                break
        blocks.append((code, title, start, end))
    return blocks


def parse_block(block: str, start_page: int | None = None) -> list[dict]:
    tasks: list[dict] = []
    orphans: list[str] = []
    current: dict | None = None
    last = 0
    page = start_page
    for line in block.split("\n"):
        page_match = PAGE.match(line)
        if page_match:
            page = int(page_match.group(1))
            continue
        if THEME.search(line):
            last = 0  # новая страница с колонтитулом — нумерация заданий продолжается
            continue
        task = TASK.match(line)
        if task:
            value = int(task.group(1))
            if value > last and (last == 0 or value - last <= 5):
                if current:
                    tasks.append(current)
                current = {"n": value, "text": normalize(task.group(2)), "options": [], "page": page}
                last = value
                continue
        option = OPTION.match(line)
        if option and current is not None and len(current["options"]) < 6:
            current["options"].append(normalize(option.group(2)))
            continue
        if current is not None:
            if current["options"]:
                # Хвост строки после вариантов: чаще всего это продолжение условия,
                # перенесённое на другую строку, а не вариант. Складываем отдельно.
                orphans.append(normalize(line))
            else:
                current["text"] += " " + normalize(line)
    if current:
        tasks.append(current)

    # Условие, разорванное переносом («...гидролиза трет-» + «бутилхлорида»):
    # склеиваем обрыв с первым подходящим хвостом, иначе студент видит половину.
    for task in tasks:
        if not task["text"].rstrip().endswith("-"):
            continue
        for index, fragment in enumerate(orphans):
            if re.fullmatch(r"[а-яёa-z][а-яёa-z\- ]{2,40}", fragment) and fragment[:1].islower():
                task["text"] = task["text"].rstrip()[:-1] + fragment
                orphans.pop(index)
                break
    return tasks


def main() -> int:
    parser = argparse.ArgumentParser(description="OCR-страницы → задания по темам")
    parser.add_argument("--ocr", required=True, help="каталог с pNNN.txt")
    parser.add_argument("--slug", default=None, help="имя выходного файла (по умолчанию имя каталога)")
    parser.add_argument("--out", default=None, help="каталог вывода (по умолчанию data/chemistry/book)")
    parser.add_argument("--min-options", type=int, default=3, help="минимум вариантов, чтобы задание считалось тестовым")
    parser.add_argument("--json", action="store_true", help="только машинный вывод")
    args = parser.parse_args()

    raw, page_count = read_pages(args.ocr)
    blocks = theme_blocks(raw)
    if not blocks:
        sys.exit("Темы не найдены: в тексте нет шапок «Тема X.Y». Проверьте --psm при OCR.")

    slug = args.slug or os.path.basename(os.path.abspath(args.ocr))
    out_dir = args.out or os.path.join("data", "chemistry", "book")
    os.makedirs(out_dir, exist_ok=True)

    report = {"source_dir": args.ocr, "pages": page_count, "themes": []}
    for code, title, start, end in blocks:
        # Страница, на которой начинается блок: последний маркер до его начала.
        prefix_pages = [int(m.group(1)) for m in re.finditer(r"<<PAGE (\d+)>>", raw[:start])]
        tasks = parse_block(raw[start:end], prefix_pages[-1] if prefix_pages else None)
        for task in tasks:
            task["options"] = [option for option in task["options"] if option]
            task["suspect"] = bool(
                SUSPECT.search(task["text"])
                or len(task["options"]) < args.min_options
            )
        report["themes"].append({
            "code": code,
            "title": title,
            "pages": [start, end],
            "tasks": len(tasks),
            "test": sum(1 for task in tasks if not task["suspect"]),
            "suspect": sum(1 for task in tasks if task["suspect"]),
            "items": tasks,
        })

    out_path = os.path.join(out_dir, f"{slug}-tasks.json")
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=1)

    if not args.json:
        print(f"{'тема':6} {'название':38} {'заданий':>8} {'пригодных':>10} {'отбраковано':>12}")
        for theme in report["themes"]:
            print(
                f"{theme['code']:6} {theme['title'][:38]:40} {theme['tasks']:>8} "
                f"{theme['test']:>10} {theme['suspect']:>12}"
            )
        total = sum(theme["tasks"] for theme in report["themes"])
        usable = sum(theme["test"] for theme in report["themes"])
        print(f"\nвсего заданий: {total} | пригодных без ручной сверки: {usable}")
        print("файл:", out_path)
        print("дальше: node tools/chem/coverage.mjs --tasks", out_path)
    else:
        print(json.dumps({"out": out_path, "themes": len(report["themes"]), "total": sum(t["tasks"] for t in report["themes"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
