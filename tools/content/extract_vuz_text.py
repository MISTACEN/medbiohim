#!/usr/bin/env python3
"""Extract plain text from .docx / .pptx by reading the ZIP + XML directly.

No third-party dependencies (python-docx / python-pptx / lxml are NOT required):
both formats are OPC (Open Packaging Convention) ZIP archives whose payloads are
XML.  This module walks `word/document.xml` (WordprocessingML) and
`ppt/slides/slideN.xml` (DrawingML) with regexes, strips presentation-only
artefacts (slide numbers, footers, dates) and normalises whitespace.

Used by the MEDBIOHIM content pipeline to digitise the "ВУЗ" study folders
(latin / english exercises and history presentations) into
`data/content-raw/*.json`.

CLI:
    python extract_vuz_text.py <folder> [<folder> ...] --out <dir> --stats <file>

Importable helpers:
    extract_docx_paragraphs(path) -> list[str]
    extract_pptx_slides(path)     -> list[dict]   # {slide, title, lines}
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import zipfile

# ---------------------------------------------------------------------------
# low-level XML helpers
# ---------------------------------------------------------------------------

_W_T = re.compile(r"<w:t(?:\s[^>]*)?>(.*?)</w:t>", re.S)
_A_T = re.compile(r"<a:t(?:\s[^>]*)?>(.*?)</a:t>", re.S)
_SP_BLOCK = re.compile(r"<p:(sp|graphicFrame)>.*?</p:\1>", re.S)
_PH = re.compile(r"<p:ph([^>]*?)/?>")
_PH_TYPE = re.compile(r'type="([^"]+)"')
_A_PARA = re.compile(r"<a:p>.*?</a:p>", re.S)
_SLIDE_NAME = re.compile(r"^ppt/slides/slide(\d+)\.xml$")

_CTRL = re.compile(r"[\x00-\x08\x0c\x0e-\x1f]")
_WS = re.compile(r"[ \t\u00a0]+")

# placeholder types that only carry page furniture, never real content
_FURNITURE = {"sldNum", "ftr", "dt", "hdr"}


def _unescape(raw: str) -> str:
    """Unescape XML entities and normalise whitespace for a text run."""
    txt = html.unescape(raw)
    txt = txt.replace("\x0b", "\n").replace("\r", "\n")
    txt = _CTRL.sub("", txt)
    txt = _WS.sub(" ", txt)
    # НЕ strip: пробельный прогон между словами — часть текста. Иначе склейка
    # "".join(runs) даёт «Healthprotection» и «Завоеватьдовериепациента»
    # (нашлось 10.12 на латыни/английском). Обрезка — после склейки абзаца.
    return txt


def _is_url(line: str) -> bool:
    return bool(re.match(r"^https?://", line, re.I))


def clean_lines(lines: list[str]) -> list[str]:
    """Drop empty lines, obvious OCR/slide furniture and collapse duplicates."""
    out: list[str] = []
    for ln in lines:
        ln = _WS.sub(" ", ln).strip()
        if not ln:
            continue
        # bare slide numbers / page numbers / lone punctuation
        if re.fullmatch(r"[\d.,:;•·\-–—\s]+", ln):
            continue
        if out and out[-1] == ln:  # collapse immediate repeats (common on slides)
            continue
        out.append(ln)
    return out


# ---------------------------------------------------------------------------
# docx
# ---------------------------------------------------------------------------

def extract_docx_paragraphs(path: str) -> list[str]:
    """Return non-empty paragraph strings from a .docx (WordprocessingML)."""
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        xml = z.read("word/document.xml").decode("utf-8", "replace")
        # footnotes / endnotes carry real citations sometimes; append them
        for extra in ("word/footnotes.xml", "word/endnotes.xml"):
            if extra in names:
                xml += "\n" + z.read(extra).decode("utf-8", "replace")
    lines: list[str] = []
    # each chunk ends at a paragraph boundary -> one logical paragraph
    for chunk in xml.split("</w:p>"):
        runs = _W_T.findall(chunk)
        if not runs:
            continue
        text = _WS.sub(" ", "".join(_unescape(r) for r in runs)).strip()
        if text:
            lines.append(text)
    # docx tables discharge their cells as separate </w:p> chunks already
    return clean_lines(lines)


# ---------------------------------------------------------------------------
# pptx
# ---------------------------------------------------------------------------

def _slide_blocks(xml: str):
    for m in _SP_BLOCK.finditer(xml):
        yield m.group(0)


def _block_ph_type(block: str) -> str | None:
    """Return the placeholder type of a shape, or None when it is not a placeholder."""
    m = _PH.search(block)
    if not m:
        return None
    tm = _PH_TYPE.search(m.group(1))
    return tm.group(1) if tm else "body"


def _block_lines(block: str) -> list[str]:
    lines: list[str] = []
    for para in _A_PARA.findall(block):
        runs = _A_T.findall(para)
        if not runs:
            continue
        text = _WS.sub(" ", "".join(_unescape(r) for r in runs)).strip()
        if text:
            lines.append(text)
    if not lines:  # paragraphs not wrapped in <a:p> (rare) – fall back
        for r in _A_T.findall(block):
            t = _unescape(r)
            if t:
                lines.append(t)
    return lines


def extract_pptx_slides(path: str) -> list[dict]:
    """Return [{slide, title, lines, text}] for every slide of a .pptx."""
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if _SLIDE_NAME.match(n)]

        def _slide_key(n: str) -> int:
            m = _SLIDE_NAME.match(n)
            return int(m.group(1)) if m else 0

        names.sort(key=_slide_key)
        slides: list[dict] = []
        for name in names:
            m = _SLIDE_NAME.match(name)
            num = int(m.group(1)) if m else 0
            xml = z.read(name).decode("utf-8", "replace")
            title: str | None = None
            body: list[str] = []
            for block in _slide_blocks(xml):
                phtype = _block_ph_type(block)
                if phtype in _FURNITURE:
                    continue
                lines = _block_lines(block)
                if not lines:
                    continue
                if phtype in ("title", "ctrTitle") and title is None:
                    title = " ".join(lines).strip()
                    continue
                body.extend(lines)
            body = clean_lines(body)
            if title is None and body:
                title = body[0]
            title = (title or "").strip()
            # full slide text keeps the heading so title-only slides are not
            # mistaken for empty content downstream
            full = ([title] if title else []) + body
            slides.append(
                {
                    "slide": num,
                    "title": title,
                    "lines": body,
                    "text": "\n".join(full),
                }
            )
    return slides


# ---------------------------------------------------------------------------
# high-level per-file extraction
# ---------------------------------------------------------------------------

def file_title_from_name(path: str, first_line: str | None) -> str:
    stem = os.path.splitext(os.path.basename(path))[0].strip()
    stem = re.sub(r"\s+", " ", stem)
    if first_line:
        fl = first_line.strip()
        if (
            fl
            and len(fl) <= 80
            and not _is_url(fl)
            and fl.lower() not in stem.lower()
            and stem.lower() not in fl.lower()
        ):
            return f"{stem} — {fl}"
    return stem


def process_file(path: str) -> dict:
    """Extract one docx/pptx into a normalised record."""
    ext = os.path.splitext(path)[1].lower()
    size = os.path.getsize(path)
    rec: dict = {
        "file": path,
        "ext": ext,
        "size_bytes": size,
        "chars": 0,
        "empty": False,
        "kind": "doc" if ext == ".docx" else "slide",
    }
    try:
        if ext == ".docx":
            lines = extract_docx_paragraphs(path)
            rec["title"] = file_title_from_name(path, lines[0] if lines else None)
            rec["text"] = "\n".join(lines)
            rec["n_units"] = 1 if lines else 0
            rec["slides"] = None
        elif ext == ".pptx":
            slides = extract_pptx_slides(path)
            rec["slides"] = slides
            rec["title"] = (
                next((s["title"] for s in slides if s["title"]), None)
                or os.path.splitext(os.path.basename(path))[0]
            )
            rec["text"] = "\n\n".join(
                f"[Слайд {s['slide']}] {s['title']}\n{s['text']}".strip()
                for s in slides
            )
            rec["n_units"] = len(slides)
        else:
            raise ValueError(f"unsupported extension {ext}")
    except Exception as exc:  # never fabricate: record the failure honestly
        rec["error"] = f"{type(exc).__name__}: {exc}"
        rec.setdefault("title", os.path.splitext(os.path.basename(path))[0])
        rec.setdefault("text", "")
        rec.setdefault("n_units", 0)
        rec.setdefault("slides", None)
    rec["chars"] = len(rec.get("text", ""))
    rec["empty"] = rec["chars"] == 0
    return rec


def _walk(folder: str) -> list[str]:
    found: list[str] = []
    for root, _dirs, files in os.walk(folder):
        for f in files:
            if os.path.splitext(f)[1].lower() in (".docx", ".pptx"):
                found.append(os.path.join(root, f))
    return sorted(found, key=lambda p: p.lower())


# ---------------------------------------------------------------------------
# output builders
# ---------------------------------------------------------------------------

def build_latin_items(records: list[dict]) -> list[dict]:
    items = []
    for r in records:
        items.append(
            {
                "file": r["file"],
                "title": r.get("title", ""),
                "text": r.get("text", ""),
                "chars": r["chars"],
                "empty": r["empty"],
            }
        )
    return items


def build_history_items(records: list[dict]) -> list[dict]:
    """History: for pptx emit one item per slide (titles from the slides),
    for docx emit one item per document (title from the first heading/name)."""
    items = []
    for r in records:
        if r["ext"] == ".pptx" and not r.get("error"):
            for s in r.get("slides") or []:
                items.append(
                    {
                        "file": r["file"],
                        "slide": s["slide"],
                        "title": s["title"] or f"Слайд {s['slide']}",
                        "text": s["text"],
                        "chars": len(s["text"]),
                        "empty": len(s["text"]) == 0,
                        "kind": "slide",
                    }
                )
        else:
            items.append(
                {
                    "file": r["file"],
                    "slide": None,
                    "title": r.get("title", ""),
                    "text": r.get("text", ""),
                    "chars": r["chars"],
                    "empty": r["empty"],
                    "kind": "doc",
                    "error": r.get("error"),
                }
            )
    return items


def convert_paths(records: list[dict], base: str) -> None:
    for r in records:
        try:
            r["file"] = os.path.relpath(r["file"], base).replace("\\", "/")
        except ValueError:
            pass


def write_json(path: str, payload: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folders", nargs="+")
    ap.add_argument("--out", default="data/content-raw")
    ap.add_argument("--stats", default=None)
    args = ap.parse_args(argv)

    latin_files: list[str] = []
    history_files: list[str] = []
    for folder in args.folders:
        files = _walk(folder)
        low = folder.lower()
        if "латин" in low or "англ" in low or "latin" in low:
            latin_files.extend(files)
        else:
            history_files.extend(files)

    latin_recs = [process_file(p) for p in latin_files]
    history_recs = [process_file(p) for p in history_files]

    # normalise every path to a clean relative forward-slash form so the JSON
    # is portable and reproducible across machines
    base = os.path.dirname(os.path.abspath(args.folders[0]))

    def _norm(recs: list[dict]) -> None:
        for r in recs:
            try:
                r["file"] = os.path.relpath(r["file"], base).replace("\\", "/")
            except ValueError:
                r["file"] = r["file"].replace("\\", "/")

    _norm(latin_recs)
    _norm(history_recs)

    latin_items = build_latin_items(latin_recs)
    history_items = build_history_items(history_recs)

    write_json(
        os.path.join(args.out, "latin-english-2026-12-09.json"),
        {
            "schema": "medbiohim.content-raw.v1",
            "source": "ВУЗ/07_Латинский и английский (docx)",
            "subject": "latin-english",
            "count": len(latin_items),
            "items": latin_items,
        },
    )
    write_json(
        os.path.join(args.out, "history-slides-2026-12-09.json"),
        {
            "schema": "medbiohim.content-raw.v1",
            "source": "ВУЗ/08_История (pptx slides + docx)",
            "subject": "history",
            "count": len(history_items),
            "items": history_items,
        },
    )

    stats = {
        "latin": {
            "files": len(latin_recs),
            "items": len(latin_items),
            "chars_total": sum(r["chars"] for r in latin_recs),
            "empty_files": [r["file"] for r in latin_recs if r["empty"]],
            "errors": [{"file": r["file"], "error": r.get("error")} for r in latin_recs if r.get("error")],
            "per_file": [
                {
                    "file": os.path.basename(r["file"]),
                    "relpath": r["file"],
                    "title": r.get("title", ""),
                    "size_bytes": r["size_bytes"],
                    "chars": r["chars"],
                    "n_units": r.get("n_units"),
                    "empty": r["empty"],
                }
                for r in latin_recs
            ],
        },
        "history": {
            "files": len(history_recs),
            "items": len(history_items),
            "chars_total": sum(r["chars"] for r in history_recs),
            "empty_files": [r["file"] for r in history_recs if r["empty"]],
            "errors": [{"file": r["file"], "error": r.get("error")} for r in history_recs if r.get("error")],
            "per_file": [
                {
                    "file": os.path.basename(r["file"]),
                    "title": r.get("title", ""),
                    "size_bytes": r["size_bytes"],
                    "chars": r["chars"],
                    "n_units": r.get("n_units"),
                    "empty": r["empty"],
                }
                for r in history_recs
            ],
        },
    }
    if args.stats:
        write_json(args.stats, stats)

    # human-readable table to stdout
    def table(name: str, rows: list[dict]) -> None:
        print(f"\n=== {name} ===")
        print(f"{'файл':<48} | {'тема':<34} | {'размер':>8} | {'текст':>7}")
        print("-" * 108)
        for d in rows:
            tema = (d["title"] or "")[:33]
            print(
                f"{os.path.basename(d['file'])[:47]:<48} | {tema:<34} | "
                f"{d['size_bytes']:>8} | {d['chars']:>7}"
            )
        print(f"files={len(rows)} chars_total={sum(d['chars'] for d in rows)} "
              f"empty={sum(1 for d in rows if d['empty'])}")

    table("LATIN/ENGLISH (docx)", stats["latin"]["per_file"])
    table("HISTORY (pptx+docx)", stats["history"]["per_file"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
