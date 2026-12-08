#!/usr/bin/env python3
"""OCR страниц методички (сканы) → постраничные .txt.

Зачем: у сборников кафедры половина страниц — сканы без текстового слоя
(в сборнике ДВГМУ 2016 таких 95 из 176). Без этого шага нельзя ни сверить
перенос, ни вычитать пропущенные задания.

Использование:
    python3 tools/chem/ocr_book.py --pdf "path/to/book.pdf"
    python3 tools/chem/ocr_book.py --pdf book.pdf --dpi 400 --psm 6 --lang rus
    python3 tools/chem/ocr_book.py --pdf book.pdf --out data/chemistry/book/ocr \
        --pages 72-80 --force

Что делает:
1. Находит страницы без текстового слоя (или указанные в --pages).
2. Рендерит их в PNG (по умолчанию 400 dpi) и распознаёт Tesseract.
3. Кладёт `pNNN.txt` (NNN — номер страницы PDF) и `pNNN.png` рядом.
4. Уже распознанные страницы пропускает, если не указан --force.

Tesseract ищется в PATH, затем в стандартных путях Windows. Русский язык
обязателен: без `rus` в tessdata скрипт падает с подсказкой, а не молча
выдаёт латиницу.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import time

try:
    import pymupdf
except ImportError:  # pragma: no cover - подсказка вместо трейсбека
    sys.exit("Нужен pymupdf: python3 -m pip install pymupdf")

TESS_CANDIDATES = [
    "tesseract",
    r"C:/Program Files/Tesseract-OCR/tesseract.exe",
    r"C:/Program Files (x86)/Tesseract-OCR/tesseract.exe",
]


def find_tesseract() -> str:
    for candidate in TESS_CANDIDATES:
        found = shutil.which(candidate) if os.path.basename(candidate) == candidate else (
            candidate if os.path.exists(candidate) else None
        )
        if found:
            return found
    sys.exit(
        "Tesseract не найден. Установите его (Windows: winget install UB-Mannheim.TesseractOCR)\n"
        "и проверьте, что в tessdata есть rus: tesseract --list-langs"
    )


def tessdata_prefix(tesseract: str) -> str | None:
    base = os.path.dirname(tesseract)
    candidate = os.path.join(base, "tessdata")
    return candidate if os.path.isdir(candidate) else None


def parse_pages(spec: str | None, total: int) -> list[int] | None:
    """`72-80,95` → [71..79, 94] (нумерация с нуля, как в pymupdf)."""
    if not spec:
        return None
    pages: list[int] = []
    for chunk in spec.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        if "-" in chunk:
            start, end = chunk.split("-", 1)
            pages.extend(range(int(start) - 1, int(end)))
        else:
            pages.append(int(chunk) - 1)
    return [page for page in pages if 0 <= page < total]


def main() -> int:
    parser = argparse.ArgumentParser(description="OCR сканированных страниц PDF")
    parser.add_argument("--pdf", required=True, help="путь к PDF")
    parser.add_argument("--out", default=None, help="каталог для txt/png (по умолчанию рядом со скриптом)")
    parser.add_argument("--dpi", type=int, default=400)
    parser.add_argument("--psm", default="6", help="режим сегментации Tesseract (6 — построчно)")
    parser.add_argument("--lang", default="rus")
    parser.add_argument("--pages", default=None, help="диапазон страниц, напр. 72-80")
    parser.add_argument("--force", action="store_true", help="перераспознать уже готовые страницы")
    parser.add_argument("--min-text", type=int, default=40, help="порог «страница уже с текстом»")
    args = parser.parse_args()

    if not os.path.exists(args.pdf):
        sys.exit(f"Нет файла: {args.pdf}")

    tesseract = find_tesseract()
    env = dict(os.environ)
    prefix = tessdata_prefix(tesseract)
    if prefix:
        env["TESSDATA_PREFIX"] = prefix

    out_dir = args.out or os.path.join(os.path.dirname(os.path.abspath(args.pdf)), "ocr")
    os.makedirs(out_dir, exist_ok=True)

    doc = pymupdf.open(args.pdf)
    requested = parse_pages(args.pages, doc.page_count)
    if requested is None:
        targets = [i for i, page in enumerate(doc) if len(page.get_text("text").strip()) <= args.min_text]
    else:
        targets = requested

    print(f"PDF: {args.pdf}")
    print(f"страниц всего: {doc.page_count} | к распознаванию: {len(targets)} | вывод: {out_dir}")
    started = time.time()
    done = 0

    for page_no in targets:
        txt_path = os.path.join(out_dir, f"p{page_no + 1:03d}.txt")
        if not args.force and os.path.exists(txt_path) and os.path.getsize(txt_path) > 80:
            continue
        png_path = os.path.join(out_dir, f"p{page_no + 1:03d}.png")
        if args.force or not os.path.exists(png_path):
            doc[page_no].get_pixmap(dpi=args.dpi).save(png_path)
        result = subprocess.run(
            [tesseract, png_path, txt_path[:-4], "-l", args.lang, "--psm", args.psm],
            capture_output=True,
            text=True,
            env=env,
        )
        if result.returncode != 0:
            print(f"  стр.{page_no + 1}: ошибка — {result.stderr.strip()[:160]}")
            continue
        done += 1
        if done % 10 == 0:
            print(f"  {done} страниц, {round(time.time() - started)} с")

    doc.close()
    print(f"готово: распознано {done} страниц за {round(time.time() - started)} с")
    print("дальше: python3 tools/chem/parse_book.py --ocr <каталог>")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
