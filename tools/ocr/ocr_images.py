#!/usr/bin/env python3.13
"""OCR сканов «вуз» → текст, чтобы их можно было разбирать как контент.

    python3.13 tools/ocr/ocr_images.py --subject=anatomy --limit=5      # проба
    python3.13 tools/ocr/ocr_images.py --subject=anatomy                # все картинки
    python3.13 tools/ocr/ocr_images.py --all                            # все предметы

Правило, из-за которого скрипт написан именно так: **страница распознаётся
целиком**. Никаких вырезок и полосок — обрезка по геометрии режет строки на
границах, ломает таблицы и формулы, и текст перестаёт совпадать с источником.
Поэтому tesseract получает полное изображение с `--psm 3` (автоопределение
структуры страницы), а не отдельные фрагменты.

Что делает:
* проходит по папке предмета, берёт png/jpg/jpeg/bmp;
* для каждого файла пишет `data/ocr/<предмет>/<имя>.txt` (utf-8) и обновляет
  `data/ocr/<предмет>/index.json` (размер, символов, слов, время, язык);
* уже распознанные файлы пропускает (`--force`, чтобы переписать);
* не выдумывает: если текста нет или он короче `--min-chars`, помечает
  `"empty": true` — это скан-картинка без текстового слоя.

Требуется tesseract с языками rus+eng (проверено: 5.4.0, `tesseract --list-langs`).
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "ocr"
VUZ = Path(r"C:\Users\MISTACEN\Desktop\вуз")

# папка «вуз» → slug предмета
SUBJECTS = {
    "anatomy": "02_Анатомия",
    "histology": "01_Гистология",
    "biology": "03_Биология и паразитология",
    "chemistry": "04_Химия",
    "physics-math": "05_Физика и математика",
    "physiology": "06_Физиология",
    "latin-english": "07_Латинский и английский",
    "history": "08_История",
    "informatics": "09_Информатика",
}
EXTS = {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"}
TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")


def find_images(dirpath: Path) -> list[Path]:
    return sorted(p for p in dirpath.rglob("*") if p.suffix.lower() in EXTS and p.is_file())


def ocr_one(image: Path, lang: str = "rus+eng") -> tuple[str, float]:
    started = time.time()
    proc = subprocess.run(
        [str(TESSERACT), str(image), "stdout", "-l", lang, "--psm", "3"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )
    if proc.returncode != 0:
        raise RuntimeError(f"tesseract exit {proc.returncode}: {proc.stderr.strip()[:200]}")
    return proc.stdout, time.time() - started


def run_subject(slug: str, folder: str, args) -> dict:
    # --src-folder: любая папка (не только «вуз») — так распознаются, например,
    # сканы химии с рабочего стола и сконвертированные из HEIC JPEG.
    src = Path(args.src_folder) if getattr(args, "src_folder", None) else VUZ / folder
    if not src.exists():
        return {"subject": slug, "error": f"нет папки {src}"}
    dst = OUT / slug
    dst.mkdir(parents=True, exist_ok=True)
    index_path = dst / "index.json"
    index: dict = {"subject": slug, "source": str(src), "updated": None, "files": {}}
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8"))

    images = find_images(src)
    if args.limit:
        images = images[: args.limit]

    done = skipped = empty = 0
    for i, image in enumerate(images, start=1):
        key = image.relative_to(src).as_posix()
        entry = index["files"].get(key) or {}
        txt_path = dst / (key.replace("/", "__").rsplit(".", 1)[0] + ".txt")
        if entry.get("text_file") and txt_path.exists() and not args.force:
            skipped += 1
            continue
        try:
            text, seconds = ocr_one(image)
        except Exception as exc:  # noqa: BLE001 — сбой одного файла не валит прогон
            index["files"][key] = {"error": str(exc)[:200], "bytes": image.stat().st_size}
            print(f"  ! {key}: {exc}")
            continue
        text = text.strip()
        txt_path.write_text(text, encoding="utf-8")
        chars = len(text)
        words = len(text.split())
        is_empty = chars < args.min_chars
        index["files"][key] = {
            "text_file": txt_path.name,
            "bytes": image.stat().st_size,
            "chars": chars,
            "words": words,
            "seconds": round(seconds, 2),
            "empty": is_empty,
        }
        if is_empty:
            empty += 1
        else:
            done += 1
        if args.verbose or i % 25 == 0:
            print(f"  [{i}/{len(images)}] {key[:60]} → {chars} симв., {words} слов, {seconds:.1f} с")
        index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")

    index["updated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    index["stats"] = {
        "images": len(images),
        "with_text": sum(1 for f in index["files"].values() if not f.get("empty") and not f.get("error")),
        "empty": sum(1 for f in index["files"].values() if f.get("empty")),
        "errors": sum(1 for f in index["files"].values() if f.get("error")),
    }
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{slug}: картинок {len(images)}, с текстом {index['stats']['with_text']}, "
          f"пустых {index['stats']['empty']}, ошибок {index['stats']['errors']} (+{done} новых, пропущено {skipped})")
    return index


def main() -> int:
    ap = argparse.ArgumentParser(description="OCR сканов «вуз» (страница целиком)")
    ap.add_argument("--subject", choices=sorted(SUBJECTS), help="один предмет")
    ap.add_argument("--src-folder", help="распознать произвольную папку (путь целиком)")
    ap.add_argument("--slug", help="имя набора в data/ocr при --src-folder")
    ap.add_argument("--all", action="store_true", help="все предметы")
    ap.add_argument("--limit", type=int, help="не больше N картинок на предмет (проба)")
    ap.add_argument("--min-chars", type=int, default=40, help="меньше этого — считать пустым (по умолчанию 40)")
    ap.add_argument("--force", action="store_true", help="переписать уже распознанные")
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    if not TESSERACT.exists():
        sys.exit(f"tesseract не найден: {TESSERACT}")
    if args.src_folder:
        if not args.slug:
            sys.exit("вместе с --src-folder нужен --slug")
        run_subject(args.slug, "", args)
        return 0
    if not args.subject and not args.all:
        sys.exit("укажите --subject=<slug>, --all или --src-folder с --slug")

    targets = [(args.subject, SUBJECTS[args.subject])] if args.subject else list(SUBJECTS.items())
    for slug, folder in targets:
        run_subject(slug, folder, args)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
