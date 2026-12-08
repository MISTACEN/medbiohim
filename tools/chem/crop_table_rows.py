#!/usr/bin/env python3
"""Режет фотографию таблицы ответов на строки по линиям сетки.

Зачем: целая таблица не распознаётся — строки низкие, буквы ответов узкие, рядом
структуры. Если разрезать страницу по горизонтальным линиям сетки, каждая строка
читается отдельно (tesseract или глазами), и колонка «номер | ответ» не разъезжается.

    python3 tools/chem/crop_table_rows.py --image IMG_7706.jpg --out rows/
"""
from __future__ import annotations

import argparse
import os

from PIL import Image


def horizontal_lines(image: Image.Image, threshold: float = 0.32) -> list[int]:
    """Ищет горизонтальные линии: строки, где тёмных пикселей больше порога."""
    gray = image.convert("L")
    width, height = gray.size
    pixels = gray.load()
    dark_rows = []
    for y in range(height):
        dark = sum(1 for x in range(0, width, 3) if pixels[x, y] < 150)
        if dark / (width / 3) > threshold:
            dark_rows.append(y)
    # склеиваем соседние линии в одну
    lines: list[int] = []
    for y in dark_rows:
        if not lines or y - lines[-1] > 6:
            lines.append(y)
    return lines


def main() -> int:
    parser = argparse.ArgumentParser(description="Строки таблицы ответов")
    parser.add_argument("--image", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--min-height", type=int, default=28)
    parser.add_argument("--width", type=int, default=1300)
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    image = Image.open(args.image)
    lines = horizontal_lines(image)
    print(f"горизонтальных линий: {len(lines)}")
    if len(lines) < 10:
        # Линии не найдены — режем страницу на равные полосы, чтобы не терять материал.
        height = image.height
        step = height // 40
        lines = list(range(0, height, step))
        print("линий сетки нет — режу на равные полосы:", len(lines))

    saved = 0
    for index in range(len(lines) - 1):
        top, bottom = lines[index], lines[index + 1]
        if bottom - top < args.min_height:
            continue
        strip = image.crop((0, max(0, top - 2), image.width, min(image.height, bottom + 2)))
        # для чтения глазами строка уменьшается: полноразмерный снимок не пролезает
        width = args.width
        if strip.width > width:
            height = max(1, round(strip.height * width / strip.width))
            resample = getattr(Image, "Resampling", Image).LANCZOS
            strip = strip.resize((width, height), resample)
        name = f"row{index + 1:03d}.png"
        strip.save(os.path.join(args.out, name))
        saved += 1
    print("строк сохранено:", saved)
    print("каталог:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
