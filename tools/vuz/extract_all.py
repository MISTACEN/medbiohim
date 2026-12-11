"""Извлекает текст из каждого документа «вуз» — чтобы дальше разбирать по содержимому.

Название папки не совпадает с содержимым (в «Тестах» лежат конспекты, в
«Прочем» — лекции), поэтому решение о том, что это за файл, принимается по
тексту, а не по пути.

Поддерживается: .docx (python-docx), .doc (antiword), .pdf (pypdf), .pptx,
.xlsx, .txt/.md/.csv. Картинки и архивы пропускаются — для них нужен OCR,
он делается отдельным проходом.

Выход: .tmp/vuz-text/<slug>.txt + .tmp/vuz-text/index.json
"""

from __future__ import annotations

import csv
import json
import re
import subprocess
import sys
from pathlib import Path

import docx
import openpyxl
from pptx import Presentation
from pypdf import PdfReader

OUT = Path(".tmp/vuz-text")
INVENTORY = Path(r"C:\Users\MISTACEN\Desktop\вуз\00_ИНДЕКС\inventory-2026-11-20b.csv")
DOC_EXT = {".doc", ".docx", ".pdf", ".ppt", ".pptx", ".xls", ".xlsx", ".txt", ".md", ".csv", ".html"}
MAX_CHARS = 400_000


def slug(path: str) -> str:
    value = re.sub(r"[^\w.-]+", "_", path.replace("\\", "/").split("вуз/")[-1])
    return value[:150]


def from_docx(path: Path) -> str:
    document = docx.Document(str(path))
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells))
    return "\n".join(parts)


def from_doc(path: Path) -> str:
    result = subprocess.run(
        ["antiword", "-m", "UTF-8.txt", str(path)],
        capture_output=True,
        timeout=120,
    )
    if result.returncode != 0 or not result.stdout:
        raise RuntimeError(result.stderr.decode("utf-8", "ignore")[:200] or "antiword: пусто")
    return result.stdout.decode("utf-8", "ignore")


def from_pdf(path: Path) -> str:
    reader = PdfReader(str(path))
    chunks: list[str] = []
    for page in reader.pages:
        try:
            chunks.append(page.extract_text() or "")
        except Exception:
            chunks.append("")
    text = "\n".join(chunks)
    if not text.strip():
        raise RuntimeError("текстового слоя нет (скан)")
    return text


def from_pptx(path: Path) -> str:
    deck = Presentation(str(path))
    chunks: list[str] = []
    for number, slide in enumerate(deck.slides, start=1):
        chunks.append(f"\n--- слайд {number} ---")
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False):
                chunks.append(shape.text)
            if getattr(shape, "has_table", False):
                for row in shape.table.rows:
                    chunks.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(chunks)


def from_xlsx(path: Path) -> str:
    book = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
    chunks: list[str] = []
    for sheet in book.worksheets:
        chunks.append(f"\n--- лист: {sheet.title} ---")
        for row in sheet.iter_rows(values_only=True):
            cells = [str(cell) for cell in row if cell is not None]
            if cells:
                chunks.append(" | ".join(cells))
    return "\n".join(chunks)


def extract(path: Path, ext: str) -> tuple[str, str]:
    if ext == ".docx":
        return from_docx(path), "docx"
    if ext == ".doc":
        return from_doc(path), "antiword"
    if ext == ".pdf":
        return from_pdf(path), "pypdf"
    if ext in (".pptx", ".ppt"):
        if ext == ".ppt":
            raise RuntimeError("старый ppt: нужен антиворд/конвертер")
        return from_pptx(path), "pptx"
    if ext in (".xlsx", ".xls"):
        if ext == ".xls":
            raise RuntimeError("старый xls: нужен конвертер")
        return from_xlsx(path), "openpyxl"
    return path.read_text(encoding="utf-8", errors="ignore"), "text"


def main() -> None:
    rows = [
        row
        for row in csv.DictReader(INVENTORY.read_text(encoding="utf-8-sig").splitlines())
        if row["ext"].lower() in DOC_EXT and "вуз" in row["path"] and "00_ИНДЕКС" not in row["path"]
    ]
    OUT.mkdir(parents=True, exist_ok=True)
    index: list[dict] = []
    ok = failed = 0
    for number, row in enumerate(rows, start=1):
        path = Path(row["path"])
        ext = row["ext"].lower()
        name = slug(row["path"])
        target = OUT / f"{name}.txt"
        entry = {
            "path": row["path"],
            "subject": row["subject"],
            "type": row["type"],
            "ext": ext,
            "size": int(row["size"] or 0),
        }
        if target.exists():
            entry["chars"] = target.stat().st_size
            entry["method"] = "cached"
            index.append(entry)
            ok += 1
            continue
        try:
            text, method = extract(path, ext)
            text = text[:MAX_CHARS]
            target.write_text(text, encoding="utf-8")
            entry.update({"chars": len(text), "method": method})
            ok += 1
        except Exception as error:  # noqa: BLE001 — важно продолжать пачку
            entry.update({"chars": 0, "method": "fail", "error": str(error)[:180]})
            failed += 1
        index.append(entry)
        if number % 50 == 0:
            print(f"{number}/{len(rows)}: ок {ok}, ошибок {failed}", flush=True)

    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nготово: файлов {len(rows)}, текст снят с {ok}, ошибок {failed}")


if __name__ == "__main__":
    sys.exit(main())
