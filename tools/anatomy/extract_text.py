#!/usr/bin/env python3
"""Extract plain text from the study-source corpus (docx/xlsx/doc/txt) without
external Python deps.

- .docx / .xlsx : parsed from the OOXML zip with zipfile + xml (stdlib).
- .doc          : shelled out to `antiword` (OLE Word 97-2003).
- .txt / .md    : copied, encoding guessed.

Usage:
  python tools/anatomy/extract_text.py --src <dir> --out <dir>
Every input file becomes <out>/<relative-path>.txt and a manifest.json records
status per file so nothing silently disappears.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import zipfile
from xml.etree import ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
S = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def _read_xml(zf: zipfile.ZipFile, name: str) -> ET.Element | None:
    try:
        return ET.fromstring(zf.read(name))
    except KeyError:
        return None
    except ET.ParseError:
        return None


def docx_text(path: str) -> str:
    """Paragraphs and table rows; table cells joined with ' | '."""
    with zipfile.ZipFile(path) as zf:
        root = _read_xml(zf, "word/document.xml")
        if root is None:
            raise ValueError("word/document.xml missing")
        body = root.find(f"{W}body")
        if body is None:
            return ""
        out: list[str] = []

        def para(p: ET.Element) -> str:
            return "".join(t.text or "" for t in p.iter(f"{W}t")).strip()

        def walk(node: ET.Element) -> None:
            for child in node:
                tag = child.tag
                if tag == f"{W}p":
                    txt = para(child)
                    if txt:
                        out.append(txt)
                elif tag == f"{W}tbl":
                    for tr in child.findall(f"{W}tr"):
                        cells = []
                        for tc in tr.findall(f"{W}tc"):
                            cells.append(" ".join(para(p) for p in tc.iter(f"{W}p")).strip())
                        if any(cells):
                            out.append(" | ".join(cells))
                elif tag == f"{W}sdt":
                    content = child.find(f"{W}sdtContent")
                    if content is not None:
                        walk(content)
                elif tag in (f"{W}tr", f"{W}tc"):
                    walk(child)

        walk(body)
    return "\n".join(out)


def xlsx_text(path: str, max_cells: int = 200_000) -> str:
    """All sheets, rows as 'sheet!A1.. | ...' lines."""
    with zipfile.ZipFile(path) as zf:
        shared: list[str] = []
        sroot = _read_xml(zf, "xl/sharedStrings.xml")
        if sroot is not None:
            for si in sroot.findall(f"{S}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{S}t")))
        wb = _read_xml(zf, "xl/workbook.xml")
        names: list[str] = []
        if wb is not None:
            for sh in wb.iter(f"{S}sheet"):
                names.append(sh.get("name") or f"sheet{len(names) + 1}")
        sheets = sorted(n for n in zf.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n))
        out: list[str] = []
        seen = 0
        for idx, sname in enumerate(sheets):
            root = _read_xml(zf, sname)
            if root is None:
                continue
            label = names[idx] if idx < len(names) else sname
            out.append(f"### {label}")
            for row in root.iter(f"{S}row"):
                vals: list[str] = []
                for c in row.findall(f"{S}c"):
                    t = c.get("t")
                    v = c.find(f"{S}v")
                    if t == "s" and v is not None:
                        try:
                            vals.append(shared[int(v.text or "0")])
                        except (ValueError, IndexError):
                            vals.append("")
                    elif t == "inlineStr":
                        vals.append("".join(x.text or "" for x in c.iter(f"{S}t")))
                    else:
                        vals.append(v.text if v is not None and v.text else "")
                if any(x.strip() for x in vals):
                    out.append(" | ".join(vals).rstrip(" |"))
                seen += 1
                if seen > max_cells:
                    out.append("### TRUNCATED")
                    return "\n".join(out)
    return "\n".join(out)


def doc_text(path: str) -> str:
    for enc in ("utf-8", "cp1251"):
        try:
            r = subprocess.run(
                ["antiword", "-m", "UTF-8.txt", path],
                capture_output=True, timeout=180,
            )
        except FileNotFoundError:
            raise RuntimeError("antiword not installed")
        if r.returncode == 0 and r.stdout:
            return r.stdout.decode(enc, "replace")
    raise RuntimeError(f"antiword failed rc={r.returncode}: {r.stderr[:200]!r}")


def txt_text(path: str) -> str:
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp1251", "utf-16"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


EXTRACTORS = {".docx": docx_text, ".xlsx": xlsx_text, ".doc": doc_text, ".txt": txt_text, ".md": txt_text}
EXTS = tuple(EXTRACTORS)


def sniff(path: str, ext: str) -> str:
    """Real container wins over the extension: course folders routinely hold
    .docx renamed to .doc and 0-byte placeholders."""
    with open(path, "rb") as fh:
        head = fh.read(8)
    if head.startswith(b"PK\x03\x04"):
        return ".xlsx" if ext == ".xlsx" else ".docx"
    if head.startswith(b"\xd0\xcf\x11\xe0"):
        return ".doc"
    if head.startswith(b"{\\rtf"):
        return ".doc"  # antiword handles RTF only partially; surfaced as error below
    return ext


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    manifest = []
    for root, _dirs, files in os.walk(args.src):
        for fn in files:
            ext = os.path.splitext(fn)[1].lower()
            if ext not in EXTRACTORS:
                continue
            src = os.path.join(root, fn)
            rel = os.path.relpath(src, args.src)
            dst = os.path.join(args.out, rel + ".txt")
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            rec = {"file": rel, "bytes": os.path.getsize(src), "ext": ext}
            real = sniff(src, ext) if rec["bytes"] else ext
            if real != ext:
                rec["actual_container"] = real
            try:
                text = (EXTRACTORS.get(real) or EXTRACTORS[ext])(src)
                open(dst, "w", encoding="utf-8", newline="\n").write(text)
                rec.update(status="ok", chars=len(text), out=dst)
            except Exception as exc:  # noqa: BLE001 - report, never crash the sweep
                rec.update(status="error", error=f"{type(exc).__name__}: {exc}")
            manifest.append(rec)
            print(f"{rec['status']:5} {rec.get('chars', 0):>8} {rel}", flush=True)

    mpath = os.path.join(args.out, "manifest.json")
    json.dump(manifest, open(mpath, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    ok = sum(1 for m in manifest if m["status"] == "ok")
    print(f"\n{ok}/{len(manifest)} extracted -> {mpath}")
    return 0


if __name__ == "__main__":
    sys.exit(main())