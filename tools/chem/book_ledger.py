"""Реестр заданий методички: какие номера есть в книге и какие мы уже вытащили.

Смысл: гарантировать «ничего не пропущено». У каждого раздела сборника своя сквозная
нумерация заданий (1..N). Если мы собрали не все номера — видно ровно каких нет,
и дальше добираем их по конкретным страницам, а не «на глаз».

Запуск: python3 tools/chem/book_ledger.py [--json]
Выход: data/chemistry/book/book-ledger.json + таблица в консоли.
"""
from __future__ import annotations

import json
import os
import re
from collections import Counter

import pymupdf

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BOOK = r"C:/Users/MISTACEN/Desktop/вуз/04_Химия/Учебники и атласы/сборная/Органическая химия — тесты, часть I.pdf"
OCR = r"C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/chem-book-ocr400"
OUT = os.path.join(REPO, "data/chemistry/book/book-ledger.json")

THEME = re.compile(r"Тем[аы]\s+(\d+\.\d+)", re.I)
# Задание начинается с номера, точки и слова с заглавной буквы; строки «ОТВЕТ» и колонцифры отсекаем.
TASK_DOT = re.compile(r"(?m)^\s*\|?\s*(\d{1,3})\s*\.\s+(?=[А-ЯЁA-Z])")


def page_text(index: int, page) -> tuple[str, str]:
    """Текст страницы и его источник: `text` (слой PDF) или `ocr`."""
    text = page.get_text("text")
    if len(text.strip()) > 40:
        return text, "text"
    path = os.path.join(OCR, f"p{index + 1:03d}.txt")
    if os.path.exists(path):
        return open(path, encoding="utf-8").read(), "ocr"
    return "", "none"


def main() -> int:
    doc = pymupdf.open(BOOK)
    pages: list[tuple[int, str, str]] = []
    for index, page in enumerate(doc):
        text, source = page_text(index, page)
        pages.append((index + 1, text, source))
    doc.close()

    merged = "".join(f"\n<<PAGE {number}>>\n{text}" for number, text, _ in pages)
    sources = {number: source for number, _, source in pages}

    marks = [(m.start(), m.group(1)) for m in THEME.finditer(merged)]
    blocks: list[tuple[str, int, int]] = []
    for index, (start, code) in enumerate(marks):
        if any(block[0] == code for block in blocks):
            continue
        end = len(merged)
        for later_start, later_code in marks[index + 1:]:
            if later_code != code:
                end = later_start
                break
        blocks.append((code, start, end))

    report = {"book": BOOK, "themes": []}
    print(f"{'тема':6}{'страницы':>16}{'номеров':>9}{'до №':>6}{'слой':>7}{'пропущено':>10}")
    for code, start, end in blocks:
        block = merged[start:end]
        numbers = sorted({int(m.group(1)) for m in TASK_DOT.finditer(block) if 1 <= int(m.group(1)) <= 120})
        if not numbers:
            continue
        page_numbers = [int(m.group(1)) for m in re.finditer(r"<<PAGE (\d+)>>", block)]
        page_list = sorted(set(page_numbers)) or [0]
        kind = Counter(sources.get(number, "none") for number in page_list)
        source_kind = "text" if kind.get("text", 0) >= kind.get("ocr", 0) else "ocr"
        missing = [n for n in range(1, max(numbers) + 1) if n not in numbers]
        report["themes"].append({
            "code": code,
            "pages": [min(page_list), max(page_list)],
            "max_number": max(numbers),
            "found": len(numbers),
            "missing": missing,
            "source": source_kind,
        })
        print(f"{code:6}{f'{min(page_list)}–{max(page_list)}':>16}{len(numbers):>9}{max(numbers):>6}"
              f"{source_kind:>7}{len(missing):>10}")

    total_missing = sum(len(theme["missing"]) for theme in report["themes"])
    total_found = sum(theme["found"] for theme in report["themes"])
    print(f"\nнайдено номеров: {total_found} | пропущено: {total_missing}")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=1)
    print("реестр:", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
