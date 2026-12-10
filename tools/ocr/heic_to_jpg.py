#!/usr/bin/env python3.13
"""HEIC → JPEG через ffmpeg: iPhone-снимки методичек иначе не прочитать OCR.

    python3.13 tools/ocr/heic_to_jpg.py "C:/Users/MISTACEN/Desktop/Химия" --out data/chem-scans
    python3.13 tools/ocr/heic_to_jpg.py <папка> --out <папка> --list   # только показать план

Зачем отдельный шаг: Pillow без pillow-heif HEIC не открывает, а ffmpeg декодирует
их нативно (libheif). Дальше JPEG уже понимают и tesseract, и браузер.

Правило размера: длинная сторона не больше `--max-side` (по умолчанию 2600 px),
качество `-q:v 3`. Меньше — теряются подписи в таблицах и формулы; больше —
файлы по 20 МБ, которые незачем хранить.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

EXTS = {".heic", ".heif"}


def convert_one(src: Path, dst: Path, max_side: int) -> tuple[bool, str]:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists():
        return True, "уже есть"
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-i", str(src),
        # без -update: он делает фильтр «сложным», и ffmpeg отказывается
        # совмещать его с простым -vf (проверено 11.12 — 108 из 108 файлов упали).
        "-frames:v", "1",
        # НИКАКОГО -vf: HEIC-декодер уже отдаёт сложный фильтрграф, и ffmpeg
        # отказывается добавлять к нему простой (108 из 108 падали). Уменьшаем
        # после конвертации через Pillow.
        "-q:v", "3",
        str(dst),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, errors="ignore")
    if proc.returncode != 0 or not dst.exists():
        return False, (proc.stderr or "нет файла на выходе").strip()[:200]
    try:  # уменьшение после декодирования
        from PIL import Image
        with Image.open(dst) as img:
            if max(img.size) > max_side:
                img.thumbnail((max_side, max_side), Image.LANCZOS)
                img.convert("RGB").save(dst, "JPEG", quality=85, optimize=True)
    except Exception as exc:  # noqa: BLE001 — размер не критичнее самого файла
        return True, f"без уменьшения: {exc}"
    return True, ""


def main() -> int:
    ap = argparse.ArgumentParser(description="HEIC → JPEG (ffmpeg)")
    ap.add_argument("src", help="папка с HEIC (обходится рекурсивно)")
    ap.add_argument("--out", required=True, help="куда складывать JPEG")
    ap.add_argument("--max-side", type=int, default=2600)
    ap.add_argument("--list", action="store_true", help="только показать план")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg не найден в PATH")
    src_root = Path(args.src)
    out_root = Path(args.out)
    files = sorted(p for p in src_root.rglob("*") if p.suffix.lower() in EXTS)
    if not files:
        print("HEIC не найдено")
        return 0

    ok = fail = 0
    for i, src in enumerate(files, start=1):
        rel = src.relative_to(src_root).with_suffix(".jpg")
        dst = out_root / rel
        if args.force and dst.exists():
            dst.unlink()
        if args.list:
            print(f"  {src.relative_to(src_root)} → {rel}")
            continue
        good, err = convert_one(src, dst, args.max_side)
        if good:
            ok += 1
        else:
            fail += 1
            print(f"  ! {src.name}: {err}")
        if i % 20 == 0:
            print(f"  [{i}/{len(files)}] готово {ok}, ошибок {fail}")
    if not args.list:
        print(f"HEIC: {len(files)} | сконвертировано {ok} | ошибок {fail} → {out_root}")
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
