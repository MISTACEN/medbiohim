#!/usr/bin/env python3
"""Инвентаризация фотографий методичек: что за страница, какая тема, есть ли ключи.

На вход — папки с фото (JPG/HEIC). Для каждой фотографии:
1. если рядом лежит .jpg того же имени, .HEIC пропускается (это тот же кадр);
2. изображение уменьшается и распознаётся (tesseract rus);
3. из текста вытаскиваются признаки: «Тема X.X», номера заданий, строки «ОТВЕТ».

Результат — JSON-индекс с путём, размером, первыми строками и признаками.

    python3 tools/chem/index_photos.py --dirs "C:/.../методиска 1" "C:/.../методичка 2" --out data/chemistry/photos/index.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess

from PIL import Image

TESS_CANDIDATES = ["tesseract", r"C:/Program Files/Tesseract-OCR/tesseract.exe"]


def find_tesseract() -> str | None:
    for candidate in TESS_CANDIDATES:
        if os.path.basename(candidate) == candidate:
            found = shutil.which(candidate)
            if found:
                return found
        elif os.path.exists(candidate):
            return candidate
    return None


def collect(directory: str) -> list[str]:
    files = []
    for name in sorted(os.listdir(directory)):
        path = os.path.join(directory, name)
        if not os.path.isfile(path):
            continue
        lower = name.lower()
        if lower.endswith(".heic"):
            twin = os.path.join(directory, os.path.splitext(name)[0] + ".jpg")
            if os.path.exists(twin):
                continue
        if lower.endswith((".jpg", ".jpeg", ".png")):
            files.append(path)
    return files


def main() -> int:
    parser = argparse.ArgumentParser(description="Индекс фотографий методичек")
    parser.add_argument("--dirs", nargs="+", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--work", required=True, help="каталог для уменьшенных копий и текста")
    parser.add_argument("--width", type=int, default=1700)
    args = parser.parse_args()

    tesseract = find_tesseract()
    if not tesseract:
        raise SystemExit("Tesseract не найден")
    env = dict(os.environ)
    tessdata = os.path.join(os.path.dirname(tesseract), "tessdata")
    if os.path.isdir(tessdata):
        env["TESSDATA_PREFIX"] = tessdata

    os.makedirs(args.work, exist_ok=True)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)

    index = []
    total = 0
    for directory in args.dirs:
        files = collect(directory)
        folder = os.path.basename(directory.rstrip("/\\"))
        print(f"{folder}: {len(files)} кадров")
        for number, path in enumerate(files, start=1):
            total += 1
            stem = f"{re.sub(r'[^0-9a-zA-Z]+', '_', folder)}_{os.path.splitext(os.path.basename(path))[0]}"
            small = os.path.join(args.work, stem + ".png")
            text_path = os.path.join(args.work, stem)
            if not os.path.exists(small):
                try:
                    image = Image.open(path)
                    image = image.convert("L")
                except Exception as error:
                    index.append({"path": path, "error": type(error).__name__})
                    continue
                width = args.width
                height = round(image.height * width / image.width)
                resample = getattr(Image, "Resampling", Image).LANCZOS
                image.resize((width, height), resample).save(small)
            if not os.path.exists(text_path + ".txt"):
                subprocess.run([tesseract, small, text_path, "-l", "rus", "--psm", "6"],
                               capture_output=True, text=True, env=env)
            text = ""
            if os.path.exists(text_path + ".txt"):
                text = open(text_path + ".txt", encoding="utf-8", errors="ignore").read()
            flat = " ".join(text.split())
            themes = re.findall(r"Тем[аы]\s*(\d+\.\d+)", text)
            answers = len(re.findall(r"ОТВЕТ\s*[:：]", text))
            numbers = sorted({int(x) for x in re.findall(r"(?m)^\s*(\d{1,3})\s*$", text)})
            index.append({
                "path": path,
                "stem": stem,
                "chars": len(flat),
                "themes": sorted(set(themes)),
                "answers": answers,
                "numbers": numbers[:12],
                "head": flat[:160],
            })
            if number % 25 == 0:
                print(f"  {number}/{len(files)}")

    json.dump(index, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    empty = sum(1 for item in index if item.get("chars", 0) < 40)
    with_answers = sum(1 for item in index if item.get("answers"))
    print(f"\nвсего кадров: {total} | почти пустой текст: {empty} | со строкой ОТВЕТ: {with_answers}")
    print("индекс:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
