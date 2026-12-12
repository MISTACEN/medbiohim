"""OCR сканированных PDF из папки «вуз»: страница распознаётся целиком.

У 97 документов нет текстового слоя (это фотографии страниц). Правило проекта:
страницу отдаём tesseract целиком (`--psm 3`, автоструктура), без вырезок и
полос — обрезка режет строки на границах и ломает таблицы.

Ограничения: большие учебники (сотни страниц) не распознаём — они уже лежат в
«Материалах» ссылкой на PDF, а OCR всего Афанасьева займёт часы. Порог задаётся
`--max-pages`.

Запуск:
    python3.13 tools/vuz/ocr_pdfs.py --max-pages=60            # сухой прогон
    python3.13 tools/vuz/ocr_pdfs.py --max-pages=60 --apply
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import pymupdf

TEXT_DIR = Path(".tmp/vuz-text")
TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
SCRATCH = Path(".tmp/ocr-pages")


def slug(path: str) -> str:
    return re.sub(r"[^\w.-]+", "_", path.replace("\\", "/").split("вуз/")[-1])[:150]


def ocr_image(png: Path) -> str:
    result = subprocess.run(
        [str(TESSERACT), str(png), "stdout", "-l", "rus+eng", "--psm", "3"],
        capture_output=True,
        timeout=180,
    )
    return result.stdout.decode("utf-8", "ignore")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-pages", type=int, default=60)
    parser.add_argument("--apply", action="store_true")
    # --only=подстрока[,подстрока]: распознать только выбранные файлы (для
    # больших томов, которые целиком распознавать часами не нужно)
    parser.add_argument("--only", default="")
    args = parser.parse_args()

    index_path = TEXT_DIR / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    scanned = [item for item in index if item.get("method") == "fail" and item["ext"] == ".pdf"]
    print(f"сканированных PDF: {len(scanned)}")

    SCRATCH.mkdir(parents=True, exist_ok=True)
    todo, skipped = [], []
    for item in scanned:
        try:
            doc = pymupdf.open(item["path"])
            pages = doc.page_count
            doc.close()
        except Exception as error:  # noqa: BLE001
            skipped.append((item["path"], f"не открывается: {error}"))
            continue
        if pages > args.max_pages:
            skipped.append((item["path"], f"{pages} страниц — крупный учебник, оставляем ссылкой"))
            continue
        todo.append((item, pages))

    print(f"к распознаванию: {len(todo)}; пропущено: {len(skipped)}")
    for path, reason in skipped[:6]:
        print(f"   - {path.split('вуз/')[-1][:60]} — {reason}")
    if args.only:
        needles = [part.strip().lower() for part in args.only.split(",") if part.strip()]
        todo = [(item, pages) for item, pages in todo
                if any(needle in item["path"].lower() for needle in needles)]
        print(f"отфильтровано по --only: {len(todo)}")

    if not args.apply:
        for item, pages in todo[:8]:
            print(f"   · {pages:3d} стр · {item['path'].split('вуз/')[-1][:70]}")
        return

    done = 0
    for item, pages in todo:
        target = TEXT_DIR / f"{slug(item['path'])}.txt"
        if target.exists():
            continue
        try:
            document = pymupdf.open(item["path"])
            chunks: list[str] = []
            for number in range(pages):
                page = document.load_page(number)
                pixmap = page.get_pixmap(matrix=pymupdf.Matrix(2.2, 2.2))
                png = SCRATCH / f"page-{number}.png"
                pixmap.save(png)
                chunks.append(ocr_image(png))
                png.unlink(missing_ok=True)
            document.close()
            text = "\n".join(chunks)
            if len(text.strip()) < 200:
                item.update({"chars": len(text), "method": "pdf-ocr-empty"})
                continue
            target.write_text(text, encoding="utf-8")
            item.update({"chars": len(text), "method": "pdf-ocr", "pages": pages})
            done += 1
            print(f"+ {pages:3d} стр · {len(text):7d} знаков · {item['path'].split('вуз/')[-1][:60]}", flush=True)
        except Exception as error:  # noqa: BLE001
            item.update({"error": f"ocr: {error}"[:180]})
            print(f"! {item['path'].split('вуз/')[-1][:60]}: {error}", flush=True)

    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nраспознано: {done}")


if __name__ == "__main__":
    sys.exit(main())
