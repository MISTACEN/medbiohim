#!/usr/bin/env python3.13
"""Нарезает недостающие рисунки методички 1 в webp для сайта.

Читает `data/chemistry/methodichki-2026-12-09/attach.json` → `to_make`:
каждой записи соответствует PNG, вырезанный из фотографии
(`docs/methodichki/metodichka-1-zadaniya/img/…`), которого ещё нет в
`public/content/portals/figures/chem-p1/`. Скрипт переводит его в webp
(quality 82, ширина до 1600 px) под тем же именем, что ждёт `attach.json`.

    python3.13 tools/chem/make_methodichki_figures.py            # план
    python3.13 tools/chem/make_methodichki_figures.py --apply    # запись

Код возврата: 0 — успех, 1 — нечего резать/нет файла, 2 — нет attach.json.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "data", "chemistry", "methodichki-2026-12-09", "attach.json")
OUT_DIR = os.path.join(ROOT, "public", "content", "portals", "figures", "chem-p1")
MAX_WIDTH = 1600
QUALITY = 82


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    if not os.path.exists(DATA):
        print("нет", DATA, "— сначала tools/chem/methodichki_gaps.py")
        return 2
    plan = json.load(open(DATA, encoding="utf-8"))
    items = plan.get("to_make") or []
    if not items:
        print("нарезать нечего: все рисунки методички уже есть на сайте")
        return 0

    from PIL import Image

    made, skipped = 0, 0
    for item in items:
        src, out = item["md"], os.path.join(OUT_DIR, item["out"])
        if not os.path.exists(src):
            print("НЕТ ИСХОДНИКА", src)
            skipped += 1
            continue
        if os.path.exists(out):
            print("уже есть      ", item["out"])
            skipped += 1
            continue
        with Image.open(src) as im:
            im = im.convert("RGB")
            if im.width > MAX_WIDTH:
                height = round(im.height * MAX_WIDTH / im.width)
                im = im.resize((MAX_WIDTH, height), Image.LANCZOS)
            size = f"{im.width}x{im.height}"
            if args.apply:
                im.save(out, "WEBP", quality=QUALITY, method=6)
        print(("пишу          " if args.apply else "план          "),
              item["out"], size, f"{os.path.getsize(src) // 1024} КБ → webp")
        made += 1

    print(f"\nсделано: {made}, пропущено: {skipped}, apply={args.apply}")
    return 0 if made or skipped else 1


if __name__ == "__main__":
    sys.exit(main())
