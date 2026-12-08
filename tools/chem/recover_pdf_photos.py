#!/usr/bin/env python3
"""Спасание фотографий из повреждённого PDF и их OCR.

Зачем: сканы методичек приходят как PDF, собранные из фотографий. Если файл оборван
(нет %%EOF), обычные библиотеки его не открывают — но сами фотографии внутри целы:
они лежат объектами `/Subtype /Image` с фильтром `[FlateDecode DCTDecode]`.
Скрипт вытаскивает их прямо из байтов, восстанавливает порядок страниц и по желанию
сразу распознаёт текст.

    python3 tools/chem/recover_pdf_photos.py --pdf "IMG_7391.pdf" --out data/chemistry/merged
    python3 tools/chem/recover_pdf_photos.py --pdf book.pdf --out out --ocr

Что делает:
1. Ищет объекты изображений, распаковывает поток (zlib → JPEG), проверяет декодирование.
2. Собирает порядок страниц по объектам `/Type /Page` и ссылкам `/XObject`.
3. Пишет `pages.json` (страница → файл картинки).
4. С `--ocr` распознаёт каждую страницу (Tesseract, rus) в `text/pNNN.txt`.

Порядок страниц может быть неточным, если каталог PDF в оборванной части: тогда
страницы нумеруются по объектам, а не по документу — это видно по `pages.json`.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import zlib

from PIL import Image

TESS_CANDIDATES = [
    "tesseract",
    r"C:/Program Files/Tesseract-OCR/tesseract.exe",
    r"C:/Program Files (x86)/Tesseract-OCR/tesseract.exe",
]


def find_tesseract() -> str | None:
    for candidate in TESS_CANDIDATES:
        if os.path.basename(candidate) == candidate:
            found = shutil.which(candidate)
            if found:
                return found
        elif os.path.exists(candidate):
            return candidate
    return None


def extract_images(raw: bytes, out_dir: str) -> dict[int, str]:
    """object id → путь к декодированной картинке."""
    images: dict[int, str] = {}
    for match in re.finditer(rb"(\d+)\s+0\s+obj\b", raw):
        header_end = raw.find(b"stream", match.end())
        if header_end < 0 or header_end - match.end() > 4096:
            continue
        header = raw[match.end():header_end]
        if b"/Subtype /Image" not in header:
            continue
        length = re.search(rb"/Length\s+(\d+)", header)
        if not length:
            continue
        start = header_end + len(b"stream")
        if raw[start:start + 2] == b"\r\n":
            start += 2
        elif raw[start:start + 1] in (b"\n", b"\r"):
            start += 1
        body = raw[start:start + int(length.group(1))]
        data = body
        if b"FlateDecode" in header:
            try:
                data = zlib.decompress(body)
            except zlib.error:
                try:
                    data = zlib.decompressobj().decompress(body)
                except zlib.error:
                    continue
        try:
            image = Image.open(io.BytesIO(data))
            image.load()
        except Exception:
            continue
        number = int(match.group(1))
        path = os.path.join(out_dir, f"obj{number:05d}.jpg")
        if image.mode not in ("L", "RGB"):
            image = image.convert("RGB")
        image.save(path, quality=88)
        images[number] = path
    return images


def page_order(raw: bytes, images: dict[int, str]) -> list[dict]:
    ordered = []
    for match in re.finditer(rb"(\d+)\s+0\s+obj[^>]*?/Type\s*/Page\b", raw, re.S):
        block_end = raw.find(b"endobj", match.end())
        block = raw[match.start():block_end if block_end > 0 else match.end() + 2000]
        xref = re.search(rb"/XObject\s*<<\s*/X\d+\s+(\d+)\s+0\s+R", block)
        if xref and int(xref.group(1)) in images:
            ordered.append({"page_object": int(match.group(1)),
                            "image_object": int(xref.group(1)),
                            "path": images[int(xref.group(1))]})
    return ordered


def ocr_pages(pages: list[dict], out_dir: str, width: int) -> int:
    tesseract = find_tesseract()
    if not tesseract:
        print("Tesseract не найден — OCR пропущен. Windows: winget install UB-Mannheim.TesseractOCR")
        return 0
    text_dir = os.path.join(out_dir, "text")
    os.makedirs(text_dir, exist_ok=True)
    env = dict(os.environ)
    tessdata = os.path.join(os.path.dirname(tesseract), "tessdata")
    if os.path.isdir(tessdata):
        env["TESSDATA_PREFIX"] = tessdata
    done = 0
    for index, page in enumerate(pages, start=1):
        target = os.path.join(text_dir, f"p{index:03d}.txt")
        if os.path.exists(target) and os.path.getsize(target) > 80:
            done += 1
            continue
        small = os.path.join(text_dir, f"p{index:03d}.png")
        if not os.path.exists(small):
            image = Image.open(page["path"]).convert("L")
            height = round(image.height * width / image.width)
            resample = getattr(Image, "Resampling", Image).LANCZOS
            image.resize((width, height), resample).save(small)
        result = subprocess.run([tesseract, small, target[:-4], "-l", "rus", "--psm", "6"],
                                capture_output=True, text=True, env=env)
        if result.returncode == 0:
            done += 1
        if index % 20 == 0:
            print(f"  OCR {index}/{len(pages)}")
    return done


def main() -> int:
    parser = argparse.ArgumentParser(description="Фотографии из повреждённого PDF + OCR")
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--ocr", action="store_true", help="сразу распознать страницы")
    parser.add_argument("--width", type=int, default=2400, help="ширина при OCR, px")
    args = parser.parse_args()

    if not os.path.exists(args.pdf):
        sys.exit(f"Нет файла: {args.pdf}")
    os.makedirs(args.out, exist_ok=True)

    raw = open(args.pdf, "rb").read()
    print(f"файл: {len(raw) // 1024 // 1024} МБ")
    images = extract_images(raw, args.out)
    print("декодировано изображений:", len(images))
    if not images:
        print("целых изображений нет: файл оборван раньше первого кадра")
        return 1

    pages = page_order(raw, images)
    print(f"страниц с картинкой: {len(pages)}")
    with open(os.path.join(args.out, "pages.json"), "w", encoding="utf-8") as handle:
        json.dump(pages, handle, ensure_ascii=False, indent=1)

    if args.ocr and pages:
        done = ocr_pages(pages, args.out, args.width)
        print("распознано страниц:", done)
    print("готово:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
