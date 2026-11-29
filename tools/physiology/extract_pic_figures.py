# -*- coding: utf-8 -*-
"""Вырезание рисунков из PDF-методичек для маркеров [pic].

В текстовый слой рисунки не попадают, поэтому в JSON оставался маркер [pic].
Скрипт находит на странице подпись рисунка («Рисунок 4. …») или абзац рядом
с рисунком и рендерит область с изображением в PNG для сайта.

Часть схем в типографском PDF пустая (белый прямоугольник) — они берутся из
DOC-версии методички, сконвертированной LibreOffice (REGION).

Выход: public/content/physiology/images/*.png (белые поля обрезаны).
"""
import os
import sys

import pymupdf as fitz
from PIL import Image, ImageChops

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUTDIR = os.path.join(REPO, "public", "content", "physiology", "images")
PDFDIR = r"C:\Users\MISTACEN\Desktop\вуз\06_Физиология\Учебники и атласы"
DOCPDF = os.path.join(os.environ["TEMP"], "phys", "pdf")

CNS = "Физиология_ЦНС_МБХ_для_практических_работ_и_самостоятельной_работы.pdf"
CNS_DOC = os.path.join(
    DOCPDF, "Физиология_ЦНС_МБХ_для_практических_работ_и_самостоятельной_работы.pdf")
SENS = "Физиол.сенс.сист.ВНД23МБХWord (4).pdf"
DYH = "физиология дых. - выделения МБХ- 23.pdf"

# mode:
#   caption — рисунок над подписью;
#   after   — рисунок под концом абзаца;
#   above   — рисунок над абзацем (в методичке картинка стоит перед текстом);
#   region  — фиксированная страница и рамка (для схем из DOC-версии и парных рисунков).
FIGURES = [
    {"pdf": SENS, "mode": "caption", "page": 14,
     "anchor": "Рисунок 4. Принцип методики исследования", "out": "sens-esthesiometry"},
    {"pdf": SENS, "mode": "caption", "page": 24,
     "anchor": "Рисунок 3. Показатели нормы полей зрения", "out": "sens-visual-fields"},
    {"pdf": SENS, "mode": "caption", "page": 25,
     "anchor": "Рисунок 4. Принципы системы бинаурального слуха", "out": "sens-binaural"},
    # фото снято по рамке самого снимка: подпись «Рисунок 6» на сайте стоит отдельным абзацем
    {"pdf": DYH, "mode": "region", "page": 12, "clip": (85, 316, 288, 418),
     "out": "dyhanie-pulse-oximetry"},

    # ЦНС, занятие 1, работа 1: рефлекторное кольцо и схема дуги с обратной связью
    {"pdf": CNS, "mode": "region", "page": 12, "clip": (60, 116, 545, 442),
     "out": "cns-reflex-ring"},
    {"pdf": CNS, "mode": "region", "page": 12, "clip": (90, 442, 545, 754),
     "out": "cns-reflex-arc"},
    # ЦНС, занятие 1, задание 1: схема дуги с номерами элементов (стр. 7)
    {"pdf": CNS, "mode": "region", "page": 6, "clip": (60, 64, 545, 340),
     "out": "cns-reflex-arc-task"},

    # ЦНС, занятие 2, работа 2: статические и статокинетические рефлексы
    {"pdf": CNS, "mode": "region", "page": 23, "clip": (60, 192, 545, 548),
     "out": "cns-position-scheme"},
    {"pdf": CNS_DOC, "mode": "region", "page": 24, "clip": (60, 60, 545, 325),
     "out": "cns-static-reflexes"},
    {"pdf": CNS, "mode": "region", "page": 24, "clip": (90, 330, 545, 598),
     "out": "cns-righting-reflexes"},
    {"pdf": CNS, "mode": "region", "page": 25, "clip": (60, 110, 545, 384),
     "out": "cns-statokinetic-reflexes"},

    # ЦНС, занятие 2, работа 3: электроэнцефалограмма
    {"pdf": CNS, "mode": "region", "page": 26, "clip": (60, 272, 545, 414),
     "out": "cns-eeg"},
]


def trim(path):
    image = Image.open(path).convert("RGB")
    box = ImageChops.difference(image, Image.new("RGB", image.size, (255, 255, 255))).getbbox()
    if box:
        pad = 10
        box = (max(0, box[0] - pad), max(0, box[1] - pad),
               min(image.width, box[2] + pad), min(image.height, box[3] + pad))
        image = image.crop(box)
    image.save(path)
    return image.size


def drawings(page):
    """Границы настоящих рисунков: мелкие фрагменты формул отбрасываем."""
    boxes = []
    for info in page.get_image_info():
        if info["width"] < 60 or info["height"] < 40:
            continue
        boxes.append(fitz.Rect(info["bbox"]))
    for drawing in page.get_drawings():
        rect = drawing["rect"]
        if rect.width < 60 or rect.height < 40:
            continue
        boxes.append(rect)
    return boxes


def find_anchor(page, anchor):
    """Подпись может быть разбита переносом строки — пробуем хвосты по словам."""
    words = anchor.split()
    for cut in range(len(words), 2, -1):
        hits = page.search_for(" ".join(words[-cut:]))
        if hits:
            return hits[0]
    return None


def band_for_page(page, mode, anchor):
    rect = find_anchor(page, anchor)
    if rect is None:
        return None
    boxes = drawings(page)
    if mode == "caption":
        near = [b for b in boxes
                if b.y1 <= rect.y0 + 40 and b.y1 >= rect.y0 - 260]
    elif mode == "above":
        near = [b for b in boxes
                if b.y1 <= rect.y0 - 2 and b.y1 >= rect.y0 - 500]
    else:
        near = [b for b in boxes
                if b.y0 >= rect.y1 - 4 and b.y0 <= rect.y1 + 500]
    if not near:
        # рисунок — векторная сборка из мелких путей: берём текстовую полосу
        blocks = [b for b in page.get_text("blocks") if b[4].strip()]
        if mode in ("caption", "above"):
            top, bottom = max(0, rect.y0 - 300), rect.y0 - 2
        else:
            following = [b[1] for b in blocks if b[1] >= rect.y1 + 4]
            top = rect.y1 + 4
            bottom = min(following, default=page.rect.y1 - 40) - 2
        if bottom - top < 40:
            return None
        return fitz.Rect(40, top, page.rect.x1 - 40, bottom), rect

    # берём только самый близкий ярус рисунков
    edge = max(b.y1 for b in near) if mode in ("caption", "above") else min(b.y0 for b in near)
    if mode in ("caption", "above"):
        group = [b for b in near if b.y1 >= edge - 30]
    else:
        group = [b for b in near if b.y0 <= edge + 30]
    clip = fitz.Rect(min(b.x0 for b in group), min(b.y0 for b in group),
                     max(b.x1 for b in group), max(b.y1 for b in group))
    clip = fitz.Rect(clip.x0 - 8, clip.y0 - 8, clip.x1 + 8, clip.y1 + 8) & page.rect

    # подпись и соседние абзацы не должны попадать в кадр
    for block in page.get_text("blocks"):
        if not block[4].strip():
            continue
        if block[3] <= clip.y0 + 1 and block[3] > clip.y0 - 40:
            clip.y0 = block[3] + 2
        elif block[1] < clip.y0 < block[3]:
            clip.y0 = block[3] + 2
        if block[1] >= clip.y1 - 1 and block[1] < clip.y1 + 40:
            clip.y1 = block[1] - 2
        elif block[1] < clip.y1 < block[3]:
            clip.y1 = block[1] - 2
    if clip.height < 40:
        return None
    return clip, rect


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    only = sys.argv[1:] or None
    for spec in FIGURES:
        out = spec["out"]
        if only and out not in only:
            continue
        name = spec["pdf"]
        path = name if os.path.isabs(name) else os.path.join(PDFDIR, name)
        if not os.path.exists(path):
            print("%-26s НЕТ ФАЙЛА: %s" % (out, path))
            continue
        doc = fitz.open(path)
        target = os.path.join(OUTDIR, out + ".png")
        if spec["mode"] == "region":
            page = doc[spec["page"]]
            pix = page.get_pixmap(clip=fitz.Rect(*spec["clip"]), matrix=fitz.Matrix(3, 3))
            pix.save(target)
            size = trim(target)
            print("%-26s стр.%-3d рамка %s → %s %dx%d %d КБ" % (
                out, page.number + 1, spec["clip"], os.path.basename(target),
                size[0], size[1], os.path.getsize(target) // 1024))
            continue
        done = False
        for page in doc:
            found = band_for_page(page, spec["mode"], spec["anchor"])
            if not found:
                continue
            clip, _ = found
            pix = page.get_pixmap(clip=clip, matrix=fitz.Matrix(3, 3))
            pix.save(target)
            size = trim(target)
            print("%-26s стр.%-3d кадр с y=%d по y=%d → %s %dx%d %d КБ" % (
                out, page.number + 1, clip.y0, clip.y1, os.path.basename(target),
                size[0], size[1], os.path.getsize(target) // 1024))
            done = True
            break
        if not done:
            print("%-26s ЯКОРЬ НЕ НАЙДЕН: %s" % (out, spec["anchor"][:60]))


if __name__ == "__main__":
    main()
