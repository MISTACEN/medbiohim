"""Сверка переноса сборника ДВГМУ → Word-документ для проверки глазами.

Документ идёт по порядку страниц PDF и номеров заданий: слева то, что в методичке
(распознанный текст как есть), справа — что нашлось на сайте (банк + номер) и статус.
Так видно, что к чему относится, без лазания в код.

Запуск: python3 tools/chem/make_verify_doc.py
Выход:  docs/CHEM-VERIFY-2026-12-08.docx
"""
from __future__ import annotations

import json
import os
import re
from collections import Counter

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, RGBColor, Cm

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TASKS = os.path.join(REPO, "data/chemistry/book/dvGMU-part1-tasks.json")
PORTALS = os.path.join(REPO, "public/content/portals")
OUT = os.path.join(REPO, "docs/CHEM-VERIFY-2026-12-08.docx")

# Тема методички → банки сайта (тот же список, что в tools/chem/coverage.mjs)
THEME_BANKS = {
    "1.1": ["mc-organic-part1-klassifikaciya-i-nomenklatura-or"],
    "1.2": ["mc-organic-part1-himicheskaya-svyaz-elektronnye-e"],
    "1.3": ["mc-organic-part1-enantiomeriya-diastereomeriya-st"],
    "1.4": ["mc-organic-part1-kislotnost-i-osnovnost-organiche"],
    "2.1": ["mc-chem3-2-1-metody-identifikacii-org"],
    "3.1": ["mc-chemistry-organic-part2-alkany-cikloalkany"],
    "3.2": ["mc-chem3-3-2-alkeny-alkiny-dieny"],
    "3.3": ["mc-chem3-3-3-monoyadernye-areny"],
    "3.4": ["mc-chem-book-3-4", "mc-chem3-3-4-galogenproizvodnye-uglev"],
    "3.5": ["mc-chemistry-alcohols-phenols-ethers", "mc-chem-archive-l11"],
    "3.6": ["mc-chemistry-organic-part2-aminy", "mc-chem-archive-t-aminy-i-azokrasiteli"],
    "3.7": ["mc-chem-archive-t-aminy-i-azokrasiteli"],
    "3.8": ["mc-chemistry-organic-part2-aldegidy-ketony", "mc-chem-archive-l14"],
    "3.9": ["mc-chemistry-organic-part2-karbonovaya-kisloty", "mc-chem-archive-l15",
            "mc-chemistry-organic-part2-karbonovye-kisloty"],
    "3.10": ["mc-chemistry-organic-part2-geterofunkcionalnye"],
    "3.11": ["mc-chemistry-organic-part2-geterocikly", "mc-chem-archive-t-geterotsikly"],
    "3.12": ["mc-chemistry-organic-part2-geterocikly", "mc-chem-archive-t-geterotsikly"],
    "3.13": ["mc-chem2-alkaloids", "mc-chem-archive-t-alkaloidy"],
}


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").replace("Ё", "Е").lower()
    return re.sub(r"[^a-zа-я0-9]+", " ", value).strip()


def similarity(left: str, right: str) -> float:
    a = {w for w in norm(left).split() if len(w) >= 5}
    b = {w for w in norm(right).split() if len(w) >= 5}
    if not a or not b:
        return 0.0
    return len(a & b) / len(a)


def read_bank(bank_id: str) -> list[dict]:
    path = os.path.join(PORTALS, f"{bank_id}.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    return [{"bank": bank_id, **q} for q in data.get("questions", [])]


def printed_page(raw_page: int) -> str:
    """Печатный номер страницы из колонтитула OCR (`с. 42`), если он читается."""
    path = os.path.join(
        r"C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/chem-book-ocr400",
        f"p{raw_page:03d}.txt",
    )
    if not os.path.exists(path):
        return "—"
    with open(path, encoding="utf-8") as handle:
        match = re.search(r"(?m)^\s*с\.\s*(\d{2,3})\s*$", handle.read(), re.I)
    return match.group(1) if match else "—"


def build_rows(theme: dict) -> list[dict]:
    site = []
    for bank_id in THEME_BANKS.get(theme["code"], []):
        site.extend(read_bank(bank_id))
    rows = []
    for item in sorted(theme["items"], key=lambda q: (q.get("page") or 0, q["n"])):
        best, score = None, 0.0
        for question in site:
            current = similarity(item["text"], question.get("text", ""))
            if current > score:
                best, score = question, current
        matched = best if score >= 0.7 else None
        if matched and matched.get("needsFigure"):
            status = "на сайте, нужен рисунок"
        elif matched and item.get("suspect"):
            status = "совпало, OCR грязный"
        elif matched:
            status = "совпало"
        elif item.get("suspect"):
            status = "отбраковано OCR"
        else:
            status = "нет на сайте"
        rows.append({
            "n": item["n"],
            "page": item.get("page"),
            "printed": printed_page(item.get("page") or 0),
            "text": item["text"],
            "options": item.get("options") or [],
            "site": f"{matched['bank']} · {matched.get('id')}" if matched else "—",
            "status": status,
            "score": round(score, 2),
        })
    return rows


def style_document(doc: Document) -> None:
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width, section.page_height = section.page_height, section.page_width
    for side in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
        setattr(section, side, Cm(1.4))
    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(9)


def add_table(doc: Document, rows: list[dict]) -> None:
    table = doc.add_table(rows=1, cols=6)
    table.style = "Light Grid Accent 1"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    headers = ["№", "стр. PDF / печатная", "Задание в методичке (OCR как есть)",
               "Варианты", "На сайте", "Статус"]
    for cell, title in zip(table.rows[0].cells, headers):
        cell.text = title
        for paragraph in cell.paragraphs:
            for run in paragraph.runs:
                run.bold = True
                run.font.size = Pt(8.5)
    widths = [Cm(1.1), Cm(3.0), Cm(11.5), Cm(4.6), Cm(4.4), Cm(3.4)]
    for row in rows:
        cells = table.add_row().cells
        cells[0].text = str(row["n"])
        cells[1].text = f"с. {row['page']} / {row['printed']}"
        cells[2].text = row["text"]
        options = row["options"]
        cells[3].text = "\n".join(f"{i + 1}) {o}" for i, o in enumerate(options)) if options else "—"
        cells[4].text = row["site"]
        cells[5].text = row["status"]
        colour = None
        if row["status"] == "нет на сайте":
            colour = RGBColor(0xB4, 0x1B, 0x1B)
        elif row["status"].startswith("отбраковано"):
            colour = RGBColor(0x92, 0x40, 0x0E)
        elif "рисунок" in row["status"]:
            colour = RGBColor(0x1F, 0x4E, 0x79)
        if colour:
            for run in cells[5].paragraphs[0].runs:
                run.font.color.rgb = colour
        for index, cell in enumerate(cells):
            for paragraph in cell.paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(8)
                    if index == 2:
                        run.font.name = "Consolas"
    for row in table.rows:
        for index, cell in enumerate(row.cells):
            cell.width = widths[index]


def book_text() -> str:
    """Полный текст книги: текстовый слой PDF + OCR сканированных страниц."""
    import pymupdf

    pdf = r"C:/Users/MISTACEN/Desktop/вуз/04_Химия/Учебники и атласы/сборная/Органическая химия — тесты, часть I.pdf"
    ocr_dir = r"C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/chem-book-ocr400"
    document = pymupdf.open(pdf)
    parts = []
    for index, page in enumerate(document):
        text = page.get_text("text")
        if len(text.strip()) <= 40:
            path = os.path.join(ocr_dir, f"p{index + 1:03d}.txt")
            text = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
        parts.append(text)
    document.close()
    return re.sub(r"-\s*\n\s*", "", "\n".join(parts))


def site_orphans(book: str) -> list[dict]:
    """Вопросы банков химии, которых нет в методичке (обратная сторона сверки)."""
    words_book = set(norm(book).split())
    rows = []
    for path in sorted(os.listdir(PORTALS)):
        # Архив кафедры — другая методичка: в обратную сверку по этому сборнику не идёт.
        if not (path.startswith("mc-organic-part1") or path.startswith("mc-chem3")
                or path.startswith("mc-chemistry-organic-part2") or path.startswith("mc-chem-book")
                or path in ("mc-chem2-alkaloids.json", "mc-chemistry-alcohols-phenols-ethers.json")):
            continue
        if path == "mc-index.json":
            continue
        bank_id = path[:-5]
        with open(os.path.join(PORTALS, path), encoding="utf-8") as handle:
            data = json.load(handle)
        for question in data.get("questions", []):
            text = str(question.get("text") or "")
            probe = norm(text)[:60]
            if probe and probe in norm(book):
                continue
            tokens = {w for w in norm(text).split() if len(w) >= 5}
            if tokens and len(tokens & words_book) / len(tokens) >= 0.7:
                continue
            rows.append({"bank": bank_id, "id": question.get("id"), "text": text})
    return rows


def add_site_orphans(doc: Document, rows: list[dict]) -> None:
    heading = doc.add_paragraph()
    title = heading.add_run(f"Обратная сверка: вопросы банков, которых нет в методичке ({len(rows)})")
    title.bold = True
    title.font.size = Pt(12)
    doc.add_paragraph(
        "Эти вопросы не находятся ни в текстовом слое книги, ни в OCR её сканов. "
        "Значит источник другой (лекция, другой сборник) либо текст перефразирован — его надо указать в поле source."
    ).runs[0].font.size = Pt(9)
    table = doc.add_table(rows=1, cols=3)
    table.style = "Light Grid Accent 1"
    for cell, head in zip(table.rows[0].cells, ["Банк", "№", "Вопрос"]):
        cell.text = head
        for paragraph in cell.paragraphs:
            for run_ in paragraph.runs:
                run_.bold = True
                run_.font.size = Pt(8.5)
    for row in rows:
        cells = table.add_row().cells
        cells[0].text = row["bank"].replace("mc-", "")
        cells[1].text = str(row["id"])
        cells[2].text = row["text"]
        for cell in cells:
            for paragraph in cell.paragraphs:
                for run_ in paragraph.runs:
                    run_.font.size = Pt(8)


def main() -> int:
    with open(TASKS, encoding="utf-8") as handle:
        parsed = json.load(handle)

    doc = Document()
    style_document(doc)

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = title.add_run("Сверка переноса: «Органическая химия — тесты, часть I» (ДВГМУ, 2016)")
    run.bold = True
    run.font.size = Pt(15)

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.add_run(
        "Документ идёт по порядку страниц PDF и номеров заданий: слева — что в методичке, "
        "справа — что нашлось на сайте. Статус «нет на сайте» означает, что задания нет в банках "
        "портала; «отбраковано OCR» — текст нечитаем и требует сверки с бумагой."
    ).font.size = Pt(9)

    summary = doc.add_table(rows=1, cols=6)
    summary.style = "Light List Accent 1"
    heads = ["Тема", "Страницы PDF", "Распознано", "Совпало", "Нет на сайте", "Отбраковано"]
    for cell, head in zip(summary.rows[0].cells, heads):
        cell.text = head
        for paragraph in cell.paragraphs:
            for run_ in paragraph.runs:
                run_.bold = True

    totals = Counter()
    prepared = []
    for theme in parsed["themes"]:
        if not theme["tasks"]:
            continue
        rows = build_rows(theme)
        counts = Counter(row["status"] for row in rows)
        totals.update(counts)
        pages = sorted({row["page"] for row in rows if row["page"]})
        cells = summary.add_row().cells
        cells[0].text = f"{theme['code']} {theme['title'][:40]}"
        cells[1].text = f"{pages[0]}–{pages[-1]}" if pages else "—"
        cells[2].text = str(len(rows))
        cells[3].text = str(counts.get("совпало", 0))
        cells[4].text = str(counts.get("нет на сайте", 0))
        cells[5].text = str(counts.get("отбраковано OCR", 0))
        prepared.append((theme, rows))

    doc.add_paragraph()
    for theme, rows in prepared:
        heading = doc.add_paragraph()
        heading_run = heading.add_run(f"Тема {theme['code']} — {theme['title']}")
        heading_run.bold = True
        heading_run.font.size = Pt(12)
        add_table(doc, rows)
        doc.add_paragraph()

    footer = doc.add_paragraph()
    footer.add_run(
        f"Итого: распознано {totals.get('совпало', 0) + totals.get('нет на сайте', 0) + totals.get('отбраковано OCR', 0)} заданий, "
        f"совпало с сайтом {totals.get('совпало', 0)}, нет на сайте {totals.get('нет на сайте', 0)}, "
        f"отбраковано OCR {totals.get('отбраковано OCR', 0)}. "
        "Проверка: открыть PDF на указанной странице и сравнить текст левой колонки."
    ).font.size = Pt(9)

    book = book_text()
    orphans = site_orphans(book)
    doc.add_page_break()
    add_site_orphans(doc, orphans)

    doc.save(OUT)
    print("сохранено:", OUT)
    print("темы в документе:", len(prepared), "| итого:", dict(totals))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
