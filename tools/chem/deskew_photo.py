#!/usr/bin/env python3
"""Выравнивает фотографию страницы по наклону.

Зачем: снимки таблиц ключей сделаны с наклоном, строки «плывут», и резка по линиям
сетки даёт косые полосы — номер и ответ слипаются. Угол подбирается перебором:
максимизируется разброс «тёмности» строк (у ровной таблицы строки чередуются резко).

    python3 tools/chem/deskew_photo.py --image IMG_7706.jpg --out out/
"""
from __future__ import annotations

import argparse
import os

from PIL import Image

ANGLES = [value / 2 for value in range(-10, 11)]


def row_contrast(image: Image.Image) -> float:
    """Разброс доли тёмных пикселей по строкам: у ровной сетки он максимален."""
    width, height = image.size
    pixels = image.load()
    values = []
    step = max(1, width // 400)
    for y in range(0, height, 3):
        dark = sum(1 for x in range(0, width, step) if pixels[x, y] < 120)
        values.append(dark / max(1, len(range(0, width, step))))
    if not values:
        return 0.0
    mean = sum(values) / len(values)
    return sum((value - mean) ** 2 for value in values) / len(values)


def main() -> int:
    parser = argparse.ArgumentParser(description="Выравнивание фото по наклону")
    parser.add_argument("--image", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    image = Image.open(args.image).convert("L")
    probe = image.resize((image.width // 4, image.height // 4))

    best_score, best_angle = -1.0, 0.0
    for angle in ANGLES:
        score = row_contrast(probe.rotate(angle, expand=False, fillcolor=255))
        if score > best_score:
            best_score, best_angle = score, angle

    rotated = image.rotate(best_angle, expand=True, fillcolor=255)
    stem = os.path.splitext(os.path.basename(args.image))[0]
    target = os.path.join(args.out, f"{stem}-deskew.png")
    rotated.save(target)
    print(f"угол: {best_angle}° | сохранено: {target} | {rotated.size[0]}x{rotated.size[1]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
