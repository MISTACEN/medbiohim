#!/usr/bin/env python3
"""Извлечение текста и картинок из файлов кафедры (docx / doc / pdf).

Источник истины — сам файл: текст переносится дословно, картинки вырезаются в
отдельную папку в порядке появления в документе, чтобы агент мог привязать
«рисунок → подпись» и положить его в контент, а не пересказывать словами.

Запуск:
    python tools/content/extract_source.py <файл> --out .tmp/extract/<slug>

Результат:
    <out>/text.md          — текст с разметкой абзацев и таблиц
    <out>/images/001.png   — картинки в порядке документа
    <out>/manifest.json    — карта: картинка → абзац, ближайшая подпись, размер
    <out>/raw/<original>   — копия исходника (чтобы сверять цитаты)

Ограничения, о которых скрипт говорит честно: .doc (OLE) читается antiword —
текст есть, картинок нет; .pdf — pdftotext, картинки не извлекаются (нет
pdftoppm/pdfimages на хосте).
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}


def clean(text: str) -> str:
    return re.sub(r"[ \t]+", " ", text).strip()


def docx_text_and_images(path: Path, out: Path) -> tuple[str, list[dict]]:
    with zipfile.ZipFile(path) as zf:
        document = zf.read("word/document.xml")
        rels_xml = zf.read("word/_rels/document.xml.rels")

    rels = dict(re.findall(rb'Id="([^"]+)"[^>]*Target="([^"]+)"', rels_xml))
    rels = {k.decode(): v.decode() for k, v in rels.items()}

    images_dir = out / "images"
    images_dir.mkdir(parents=True, exist_ok=True)
    media_cache: dict[str, str] = {}
    manifest: list[dict] = []
    blocks: list[str] = []
    paragraph = 0
    last_caption = ""

    import xml.etree.ElementTree as ET

    root = ET.fromstring(document)
    body = root.find("w:body", NS)
    for child in body if body is not None else []:
        tag = child.tag.split("}")[-1]
        if tag == "p":
            paragraph += 1
            texts = [t.text or "" for t in child.iter("{%s}t" % NS["w"])]
            line = clean("".join(texts))
            if line:
                blocks.append(line)
                last_caption = line
            for blip in child.iter("{%s}blip" % NS["a"]):
                rid = blip.get("{%s}embed" % NS["r"])
                target = rels.get(rid or "")
                if not target:
                    continue
                if target not in media_cache:
                    source = "word/" + target
                    try:
                        with zipfile.ZipFile(path) as zf:
                            data = zf.read(source)
                    except KeyError:
                        continue
                    name = f"{len(manifest) + 1:03d}{Path(source).suffix.lower()}"
                    (images_dir / name).write_bytes(data)
                    media_cache[target] = name
                    manifest.append(
                        {
                            "image": f"images/{name}",
                            "paragraph": paragraph,
                            "caption_before": last_caption[:200],
                            "bytes": len(data),
                        }
                    )
        elif tag == "tbl":
            rows = []
            for row in child.iter("{%s}tr" % NS["w"]):
                cells = [clean("".join(t.text or "" for t in cell.iter("{%s}t" % NS["w"]))) for cell in row.iter("{%s}tc" % NS["w"])]
                if any(cells):
                    rows.append(" | ".join(cells))
            if rows:
                blocks.append("\n".join(rows))
    return "\n\n".join(blocks), manifest


def doc_text(path: Path) -> str:
    result = subprocess.run(["antiword", "-m", "UTF-8.txt", str(path)], capture_output=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode("utf-8", "replace")[:200])
    return result.stdout.decode("utf-8", "replace")


def pdf_text(path: Path) -> str:
    result = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(path), "-"], capture_output=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode("utf-8", "replace")[:200])
    return result.stdout.decode("utf-8", "replace")


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    source = Path(sys.argv[1])
    out_arg = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--out=")), None)
    if "--out" in sys.argv:
        out_arg = sys.argv[sys.argv.index("--out") + 1]
    out = Path(out_arg) if out_arg else Path(".tmp/extract") / source.stem[:40]
    out.mkdir(parents=True, exist_ok=True)
    (out / "raw").mkdir(exist_ok=True)
    shutil.copy2(source, out / "raw" / source.name)

    suffix = source.suffix.lower()
    manifest: list[dict] = []
    if suffix == ".docx":
        text, manifest = docx_text_and_images(source, out)
    elif suffix == ".doc":
        text = doc_text(source)
    elif suffix == ".pdf":
        text = pdf_text(source)
    elif suffix in {".txt", ".md"}:
        text = source.read_text(encoding="utf-8", errors="replace")
    else:
        raise SystemExit(f"неизвестный формат: {suffix}")

    (out / "text.md").write_text(text, encoding="utf-8")
    (out / "manifest.json").write_text(
        json.dumps(
            {
                "source": str(source),
                "format": suffix,
                "chars": len(text),
                "blocks": len(text.split("\n\n")),
                "images": manifest,
                "note": "" if manifest else "картинки не извлекались (doc/pdf) или их нет",
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    print(json.dumps({"out": str(out), "chars": len(text), "images": len(manifest)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
