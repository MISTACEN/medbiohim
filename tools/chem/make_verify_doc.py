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


PHYSCHEM_PDF = r"C:/Users/MISTACEN/Desktop/вуз/04_Химия/Учебники и атласы/сборная/Пособие_Физическая_химия_Вопросы_и_многовариантные_задачи.pdf"
SCANS_DIR = os.path.join(REPO, "data/chemistry/scans")
MERGED_PDF = r"C:/Users/MISTACEN/Downloads/IMG_7391_merged_compressed.pdf"


def physchem_section(doc: Document) -> dict:
    """Пособие ТОГУ по физхимии: подтверждаем страницу и раздел у каждого банка."""
    import pymupdf

    if not os.path.exists(PHYSCHEM_PDF):
        doc.add_paragraph("Пособие по физической химии не найдено на диске — раздел пропущен.")
        return {}

    pdf = pymupdf.open(PHYSCHEM_PDF)
    pages = [re.sub(r"\s+", " ", re.sub(r"-\s*\n\s*", "", page.get_text("text"))) for page in pdf]
    pdf.close()

    heading = doc.add_paragraph()
    run = heading.add_run(f"Пособие «Физическая химия: вопросы и многовариантные задачи» (ТОГУ, 2017) — {len(pages)} стр.")
    run.bold = True
    run.font.size = Pt(12)
    doc.add_paragraph(
        "Проверка идёт от PDF к сайту: для каждого вопроса банка ищется страница, где он напечатан, "
        "и раздел. Если вопрос не находится — значит он попал в банк не из этого пособия."
    ).runs[0].font.size = Pt(9)

    table = doc.add_table(rows=1, cols=5)
    table.style = "Light Grid Accent 1"
    for cell, head in zip(table.rows[0].cells, ["Банк", "Вопросов", "Найдено в PDF", "Страницы", "Не найдено"]):
        cell.text = head
        for paragraph in cell.paragraphs:
            for run_ in paragraph.runs:
                run_.bold = True
                run_.font.size = Pt(8.5)

    totals = Counter()
    for index in range(1, 6):
        bank_id = f"mc-physchem-selfcheck-{index}"
        questions = read_bank(bank_id)
        found, missing, page_numbers = 0, 0, []
        for question in questions:
            probe = norm(question.get("text", ""))[:55]
            hit = next((i + 1 for i, text in enumerate(pages) if probe and probe in norm(text)), None)
            if hit:
                found += 1
                page_numbers.append(hit)
            else:
                missing += 1
        cells = table.add_row().cells
        cells[0].text = bank_id.replace("mc-", "")
        cells[1].text = str(len(questions))
        cells[2].text = str(found)
        cells[3].text = f"{min(page_numbers)}–{max(page_numbers)}" if page_numbers else "—"
        cells[4].text = str(missing)
        totals["q"] += len(questions)
        totals["found"] += found
        totals["missing"] += missing

    doc.add_paragraph(
        f"Итого по пособию: вопросов {totals['q']}, подтверждено страницей {totals['found']}, не найдено {totals['missing']}."
    ).runs[0].font.size = Pt(9)
    return dict(totals)


def scans_section(doc: Document) -> dict:
    """Пять сканов без текстового слоя: что в них и есть ли это уже на сайте."""
    if not os.path.isdir(SCANS_DIR):
        doc.add_paragraph("Каталог data/chemistry/scans не найден — раздел пропущен.")
        return {}

    heading = doc.add_paragraph()
    run = heading.add_run("Сканы без текстового слоя (5 файлов) — что в них и что с этим на сайте")
    run.bold = True
    run.font.size = Pt(12)
    doc.add_paragraph(
        "Для каждого файла: сколько страниц распознано, сколько строк похоже на задания и какая доля "
        "уже присутствует в банках кафедры (совпадение по значимым словам ≥ 0,7). Новое — это то, "
        "чего в банках нет и что нужно переносить."
    ).runs[0].font.size = Pt(9)

    bank_text = []
    for path in sorted(os.listdir(PORTALS)):
        if path.startswith("mc-chem") and path != "mc-index.json":
            with open(os.path.join(PORTALS, path), encoding="utf-8") as handle:
                data = json.load(handle)
            for question in data.get("questions", []):
                bank_text.append(set(w for w in norm(question.get("text", "")).split() if len(w) >= 5))

    table = doc.add_table(rows=1, cols=5)
    table.style = "Light Grid Accent 1"
    for cell, head in zip(table.rows[0].cells, ["Файл", "Строк", "Уже в банках", "Доля", "Вывод"]):
        cell.text = head
        for paragraph in cell.paragraphs:
            for run_ in paragraph.runs:
                run_.bold = True
                run_.font.size = Pt(8.5)

    totals = Counter()
    for name in sorted(os.listdir(SCANS_DIR)):
        if not name.endswith(".txt"):
            continue
        with open(os.path.join(SCANS_DIR, name), encoding="utf-8") as handle:
            lines = [line.strip() for line in handle if len(line.strip()) >= 40]
        known = 0
        for line in lines:
            tokens = set(w for w in norm(line).split() if len(w) >= 5)
            if len(tokens) < 4:
                continue
            if any(len(tokens & set) / len(tokens) >= 0.7 for set in bank_text):
                known += 1
        cells = table.add_row().cells
        share = known / len(lines) if lines else 0
        # Доля совпадений по строкам — грубый, но честный признак: если строки уже есть
        # в банках, это тот же источник, а не новая методичка.
        # Порог 25%: OCR-строки шумные, дословных совпадений мало даже у дубликата.
        verdict = "тот же источник" if share >= 0.25 else ("частично" if share >= 0.10 else "новое")
        cells[0].text = name[:-4]
        cells[1].text = str(len(lines))
        cells[2].text = str(known)
        cells[3].text = f"{share * 100:.0f}%"
        cells[4].text = verdict
        totals["lines"] += len(lines)
        totals["known"] += known
        totals["new"] += len(lines) - known

    draft = os.path.join(SCANS_DIR, "draft-нафталин.json")
    if os.path.exists(draft):
        with open(draft, encoding="utf-8") as handle:
            data = json.load(handle)
        doc.add_paragraph(
            f"Черновик по нафталину: {data.get('count')} заданий, эталонов в источнике нет — "
            "в каталог не публикуется до ручной сверки."
        ).runs[0].font.size = Pt(9)

    doc.add_paragraph(
        f"Итого по сканам: строк {totals['lines']}, из них уже в банках {totals['known']} "
        f"({totals['known'] / totals['lines'] * 100:.0f}%); остальное — кандидаты на перенос после ручной сверки. "
        "Доля считается по строкам, а не по заданиям: это ориентир, а не приговор."
    ).runs[0].font.size = Pt(9)
    return dict(totals)


def merged_section(doc: Document) -> None:
    """Файл, который не читается: фиксируем это в документе, а не только в чате."""
    heading = doc.add_paragraph()
    run = heading.add_run("IMG_7391_merged_compressed.pdf — файл нечитаем")
    run.bold = True
    run.font.size = Pt(12)
    if not os.path.exists(MERGED_PDF):
        doc.add_paragraph("Файл не найден по пути C:/Users/MISTACEN/Downloads/.").runs[0].font.size = Pt(9)
        return
    size_mb = os.path.getsize(MERGED_PDF) // (1024 * 1024)
    with open(MERGED_PDF, "rb") as handle:
        head = handle.read(20)
        handle.seek(max(0, os.path.getsize(MERGED_PDF) - 4096))
        tail = handle.read()
    has_eof = b"%%EOF" in tail
    paragraph = doc.add_paragraph()
    paragraph.add_run(
        f"Размер {size_mb} МБ, начинается с {head[:8].decode('latin-1', 'ignore')}, "
        f"маркер конца файла %%EOF {'найден' if has_eof else 'ОТСУТСТВУЕТ'}. "
        "PyMuPDF открывает 0 страниц, pypdf падает с «Stream has ended unexpectedly», "
        "спасение JPEG по маркерам даёт битые кадры. Выгрузка недописалась: нужен повторный экспорт."
    )
    paragraph.runs[0].font.size = Pt(9)


LEDGER = os.path.join(REPO, "data/chemistry/book/book-ledger.json")


def ledger_section(doc: Document) -> None:
    """Реестр номеров: что в книге есть, что мы собрали и чего не хватает.

    Это главный ответ на «ничего не пропустить»: у каждого раздела своя нумерация,
    и по ней видно ровно те номера, которых у нас нет.
    """
    if not os.path.exists(LEDGER):
        doc.add_paragraph("Реестр номеров не собран: python3 tools/chem/book_ledger.py").runs[0].font.size = Pt(9)
        return
    with open(LEDGER, encoding="utf-8") as handle:
        data = json.load(handle)

    heading = doc.add_paragraph()
    run = heading.add_run("Реестр номеров заданий: что собрано и чего не хватает")
    run.bold = True
    run.font.size = Pt(12)
    doc.add_paragraph(
        "Нумерация заданий в сборнике сквозная внутри темы. Колонка «пропущено» — это номера, "
        "которых нет в нашем разборе: их надо добрать по указанным страницам. "
        "Темы с текстовым слоем (1.х, 2.х, 3.1) добираются без потерь, у сканов таблицы «на соответствие» "
        "распознаются мусором — это ручная работа."
    ).runs[0].font.size = Pt(9)

    table = doc.add_table(rows=1, cols=6)
    table.style = "Light Grid Accent 1"
    for cell, head in zip(table.rows[0].cells, ["Тема", "Страницы PDF", "Номеров собрано", "Крайний №", "Пропущено", "Слой"]):
        cell.text = head
        for paragraph in cell.paragraphs:
            for run_ in paragraph.runs:
                run_.bold = True
                run_.font.size = Pt(8.5)

    total_found = total_missing = 0
    for theme in data.get("themes", []):
        cells = table.add_row().cells
        cells[0].text = theme["code"]
        cells[1].text = f"{theme['pages'][0]}–{theme['pages'][1]}"
        cells[2].text = str(theme["found"])
        cells[3].text = str(theme["max_number"])
        cells[4].text = str(len(theme["missing"]))
        cells[5].text = "текст" if theme["source"] == "text" else "скан"
        total_found += theme["found"]
        total_missing += len(theme["missing"])
    doc.add_paragraph(
        f"Итого: собрано {total_found} номеров, пропущено {total_missing}. "
        "Пропуски — это либо таблицы «на соответствие», либо потерянные OCR номера."
    ).runs[0].font.size = Pt(9)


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

    doc.add_page_break()
    ledger_section(doc)
    doc.add_page_break()
    physchem = physchem_section(doc)
    doc.add_page_break()
    scans = scans_section(doc)
    doc.add_page_break()
    merged_section(doc)

    book = book_text()
    orphans = site_orphans(book)
    doc.add_page_break()
    add_site_orphans(doc, orphans)

    try:
        doc.save(OUT)
        print("сохранено:", OUT)
    except PermissionError:
        # Файл открыт в Word — сохраняем рядом, чтобы не терять результат.
        alternative = OUT.replace(".docx", "-v2.docx")
        doc.save(alternative)
        print("файл занят (открыт в Word). сохранено:", alternative)
    print("темы в документе:", len(prepared), "| итого:", dict(totals))
    print("физхимия:", physchem)
    print("сканы:", scans)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
