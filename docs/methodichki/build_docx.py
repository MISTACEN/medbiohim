"""Собирает Word-файл с оцифрованными методичками из markdown-разделов.

Запуск (из корня репозитория):
    python docs/methodichki/build_docx.py

Требуется python-docx и Pillow. Скрипт читает файлы, перечисленные в PARTS,
и складывает один .docx рядом с папкой docs/methodichki.
"""

import os
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Cm, Pt
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "MEDBIOHIM-organic-chemistry-methodichki.docx")

# А4, поля 2,5 см по бокам: картинки не должны выходить за поля
PAGE_W_CM, PAGE_H_CM = 21.0, 29.7
MARGIN_CM = 2.5
TEXT_W_CM = PAGE_W_CM - 2 * MARGIN_CM
# картинка чуть уже текста: LibreOffice сдвигает строку, если картинка ровно
# по ширине набора, и правый край выходит за поле
IMG_W_CM = TEXT_W_CM - 0.6
MAX_H_CM = 10.0

M1 = os.path.join(HERE, "metodichka-1-zadaniya")
M2 = os.path.join(HERE, "metodichka-2-uprazhneniya")

# порядок разделов в книге
PARTS = [
    ("Методичка 1. Теоретические основы органической химии", [
        os.path.join(M1, "tema-1-1.md"),
        os.path.join(M1, "tema-1-2.md"),
        os.path.join(M1, "tema-1-3.md"),
        os.path.join(M1, "tema-1-4.md"),
        os.path.join(M1, "razdel-2-metody-analiza.md"),
        os.path.join(M1, "tema-3-1.md"),
        os.path.join(M1, "tema-3-2.md"),
        os.path.join(M1, "tema-3-3.md"),
        os.path.join(M1, "tema-3-4.md"),
        os.path.join(M1, "tema-3-5.md"),
        os.path.join(M1, "tema-3-6.md"),
        os.path.join(M1, "tema-3-7.md"),
        os.path.join(M1, "tema-3-8.md"),
        os.path.join(M1, "tema-3-9.md"),
        os.path.join(M1, "tema-3-10.md"),
        os.path.join(M1, "tema-3-11.md"),
        os.path.join(M1, "tema-3-12.md"),
        os.path.join(M1, "tema-3-13.md"),
        os.path.join(M1, "otvety.md"),
        os.path.join(M1, "prilozheniya.md"),
    ]),
    ("Методичка 2. Задачи и упражнения", [
        os.path.join(M2, "razdel-1-teoreticheskie-osnovy.md"),
        os.path.join(M2, "razdel-2-uglevodorody.md"),
        os.path.join(M2, "razdel-3-geterocikly-i-priroda.md"),
        os.path.join(M2, "testovye-zadaniya.md"),
    ]),
]

IMG_RE = re.compile(r"^!\[(?P<alt>[^\]]*)\]\((?P<src>[^)]+)\)\s*$")
BOLD_RE = re.compile(r"\*\*(.+?)\*\*")
SUB_RE = re.compile(r"<(sub|sup)>(.+?)</\1>")


def add_inline(par, text):
    """Добавляет текст с поддержкой **жирного** и <sub>/<sup>."""
    pos = 0
    for m in SUB_RE.finditer(text):
        if m.start() > pos:
            add_bold(par, text[pos:m.start()])
        run = par.add_run(m.group(2))
        if m.group(1) == "sub":
            run.font.subscript = True
        else:
            run.font.superscript = True
        pos = m.end()
    if pos < len(text):
        add_bold(par, text[pos:])


def add_bold(par, text):
    """Добавляет текст, разбирая **жирный**."""
    pos = 0
    for m in BOLD_RE.finditer(text):
        if m.start() > pos:
            par.add_run(text[pos:m.start()])
        run = par.add_run(m.group(1))
        run.bold = True
        pos = m.end()
    if pos < len(text):
        par.add_run(text[pos:])


def add_image(doc, base, src, alt):
    path = os.path.normpath(os.path.join(base, src))
    if not os.path.exists(path):
        doc.add_paragraph(f"[нет файла: {src}]")
        return
    with Image.open(path) as im:
        w, h = im.size
    aspect = h / w
    width = Cm(IMG_W_CM)
    if aspect * IMG_W_CM > MAX_H_CM:  # слишком высокая картинка
        width = Cm(MAX_H_CM / aspect)
    doc.add_picture(path, width=width)
    doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    if alt:
        cap = doc.add_paragraph(alt)
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        for run in cap.runs:
            run.italic = True
            run.font.size = Pt(9)


def add_table(doc, rows):
    header = rows[0]
    body = rows[1:]
    table = doc.add_table(rows=1, cols=len(header))
    table.style = "Table Grid"
    for i, cell_text in enumerate(header):
        cell = table.rows[0].cells[i]
        cell.text = ""
        run = cell.paragraphs[0].add_run(cell_text)
        run.bold = True
    for row in body:
        cells = table.add_row().cells
        for i in range(len(header)):
            txt = row[i] if i < len(row) else ""
            cells[i].text = ""
            add_inline(cells[i].paragraphs[0], txt)
    doc.add_paragraph()


def add_markdown(doc, path):
    base = os.path.dirname(path)
    with open(path, encoding="utf-8") as fh:
        lines = fh.read().split("\n")

    i = 0
    table_rows = []
    in_code = False

    def flush_table():
        nonlocal table_rows
        if table_rows:
            add_table(doc, table_rows)
            table_rows = []

    while i < len(lines):
        line = lines[i].rstrip()

        if line.startswith("```"):
            flush_table()
            in_code = not in_code
            i += 1
            continue

        if in_code:
            par = doc.add_paragraph()
            run = par.add_run(line)
            run.font.name = "Consolas"
            par.paragraph_format.left_indent = Cm(1)
            par.paragraph_format.space_after = Pt(0)
            i += 1
            continue

        if line.startswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if all(set(c) <= set("-: ") for c in cells):
                i += 1
                continue
            table_rows.append(cells)
            i += 1
            continue

        flush_table()

        if not line.strip():
            i += 1
            continue

        m = IMG_RE.match(line)
        if m:
            add_image(doc, base, m.group("src"), m.group("alt"))
            i += 1
            continue

        if line.startswith("### "):
            doc.add_heading(line[4:].strip(), level=3)
        elif line.startswith("## "):
            doc.add_heading(line[3:].strip(), level=2)
        elif line.startswith("# "):
            doc.add_heading(line[2:].strip(), level=1)
        elif line.startswith("> "):
            par = doc.add_paragraph()
            run = par.add_run(line[2:].strip())
            run.italic = True
            run.font.size = Pt(9.5)
        elif line.strip() == "---":
            doc.add_paragraph()
        else:
            par = doc.add_paragraph()
            par.paragraph_format.space_after = Pt(6)
            add_inline(par, line)
        i += 1

    flush_table()


def main():
    doc = Document()

    sec = doc.sections[0]
    sec.page_width = Cm(PAGE_W_CM)
    sec.page_height = Cm(PAGE_H_CM)
    sec.left_margin = Cm(MARGIN_CM)
    sec.right_margin = Cm(MARGIN_CM)
    sec.top_margin = Cm(MARGIN_CM)
    sec.bottom_margin = Cm(MARGIN_CM)

    style = doc.styles["Normal"]
    style.font.name = "Times New Roman"
    style.font.size = Pt(11)

    title = doc.add_heading("MEDBIOHIM — оцифровка методичек по органической химии", 0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER

    note = doc.add_paragraph(
        "Перепечатка с фотографий методичек. Текст воспроизведён в порядке оригинала; "
        "скелетные формулы и проекционные формулы Фишера вырезаны из фотографий. "
        "Нумерация заданий и страниц — как в печатном издании."
    )
    note.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    for section, files in PARTS:
        doc.add_page_break()
        doc.add_heading(section, 1)
        for path in files:
            if not os.path.exists(path):
                continue
            add_markdown(doc, path)

    doc.save(OUT)
    print("saved:", OUT)


if __name__ == "__main__":
    main()
