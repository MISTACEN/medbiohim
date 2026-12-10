#!/usr/bin/env python3
"""Extract tabular + textual content from .xlsx / .docx / .pptx / legacy .doc / .ppt.

No third-party dependencies: every OOXML format is an OPC (ZIP + XML) package and
is parsed here with `zipfile` + regexes, mirroring the sibling module
`extract_vuz_text.py`.  Legacy binary formats (.doc / .ppt, OLE compound files)
cannot be parsed structurally; for those we fall back to a best-effort UTF-16LE
text scrape and *flag the low fidelity* instead of pretending it is clean.

Used to finish digitising the "ВУЗ" study folders (physics/math, informatics)
into `data/content-raw/*.json`.

xlsx specifics
--------------
    * `xl/workbook.xml`           -> sheet names + r:id order
    * `xl/_rels/workbook.xml.rels`-> r:id -> xl/worksheets/sheetN.xml
    * `xl/sharedStrings.xml`      -> shared string table (incl. <r><t> runs)
    * `xl/worksheets/sheetN.xml`  -> rows/cells, column letters -> indices,
                                     inline strings, cached formula values.
  Headers *and* every row are kept so column structure survives; leading/trailing
  empty rows & columns and purely decorative cells are trimmed.

quiz markup
-----------
Some files ship ready-made single-choice tests.  The dominant markup here is the
ДВГМУ "Тесты" convention:

    12. Текст вопроса:
    @1. верный вариант
    #2. неверный вариант
    #3. неверный вариант

where `@` marks the correct option and `#` the distractors.  A second, generic
Формат ("а) / б) / в)") detector is also implemented.

CLI:
    python extract_vuz_tables.py --out data/content-raw
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extract_vuz_text as evt  # noqa: E402  (sibling module, no deps)

# ---------------------------------------------------------------------------
# general cleaning
# ---------------------------------------------------------------------------

_CTRL = re.compile(r"[\x00-\x08\x0c\x0e-\x1f]")
_WS = re.compile(r"[ \t\u00a0]+")
# cells that only carry spreadsheet furniture, never real content
_SERVICE = re.compile(
    r"^(итого|всего|примечание|продолжение таблицы|лист\s*\d+|\d+)\s*[:.]?$",
    re.I,
)


def _clean_cell(value: str) -> str:
    if value is None:
        return ""
    txt = html.unescape(str(value))
    txt = txt.replace("\x0b", "\n").replace("\r", "\n")
    txt = _CTRL.sub("", txt)
    txt = _WS.sub(" ", txt)
    return txt.strip()


def _is_blank(value: str) -> bool:
    return not value or value in {"-", "–", "—", "x", "X", "N/A", "n/a", ""}


# ---------------------------------------------------------------------------
# xlsx
# ---------------------------------------------------------------------------

_ROW = re.compile(r"<row(\s[^>]*)?>(.*?)</row>", re.S)
_ROW_R = re.compile(r'\br="(\d+)"')
_CELL = re.compile(r"<c(\s[^>]*)?(/)?>(.*?)</c>|<c(\s[^>]*)?/>", re.S)
_CELL_REF = re.compile(r'\br="([A-Z]+)(\d+)"')
_CELL_T = re.compile(r'\bt="([^"]+)"')
_V = re.compile(r"<v>(.*?)</v>", re.S)
_T = re.compile(r"<t(?:\s[^>]*)?>(.*?)</t>", re.S)
_SI = re.compile(r"<si>(.*?)</si>", re.S)
_SHEET = re.compile(r'<sheet\s[^>]*name="([^"]*)"[^>]*r:id="([^"]*)"[^>]*/?>')
_SHEET_ALT = re.compile(r'<sheet\s[^>]*r:id="([^"]*)"[^>]*name="([^"]*)"[^>]*/?>')
_REL = re.compile(r'<Relationship\s([^>]*)/>')
_REL_ID = re.compile(r'\bId="([^"]+)"')
_REL_TARGET = re.compile(r'\bTarget="([^"]+)"')
_MERGE = re.compile(r'<mergeCell\s+ref="([^"]+)"')


def _col_index(letters: str) -> int:
    n = 0
    for ch in letters:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def _sheet_num(name: str) -> int:
    m = re.search(r"(\d+)", name)
    return int(m.group(1)) if m else 0


def _cell_text(body: str, ctype: str, shared: list[str]) -> str:
    if ctype == "inlineStr":
        return _clean_cell(" ".join(_T.findall(body)))
    m = _V.search(body)
    raw = _clean_cell(m.group(1)) if m else ""
    if ctype == "s":
        try:
            return shared[int(raw)]
        except (ValueError, IndexError):
            return raw
    if ctype == "b":
        return {"1": "ИСТИНА", "0": "ЛОЖЬ"}.get(raw, raw)
    return raw


def read_xlsx(path: str) -> dict:
    """Return {'sheets': [...], 'error': str|None} with full row structure."""
    out: dict = {"sheets": [], "error": None, "n_sheets": 0}
    try:
        with zipfile.ZipFile(path) as z:
            names = set(z.namelist())
            # --- shared strings -------------------------------------------
            shared: list[str] = []
            if "xl/sharedStrings.xml" in names:
                sst = z.read("xl/sharedStrings.xml").decode("utf-8", "replace")
                for si in _SI.findall(sst):
                    shared.append(_clean_cell(" ".join(_T.findall(si))))
            # --- sheet names + rels ---------------------------------------
            wb = z.read("xl/workbook.xml").decode("utf-8", "replace")
            pairs = _SHEET.findall(wb) or [
                (b, a) for a, b in _SHEET_ALT.findall(wb)
            ]
            rels: dict[str, str] = {}
            if "xl/_rels/workbook.xml.rels" in names:
                rx = z.read("xl/_rels/workbook.xml.rels").decode("utf-8", "replace")
                for tag in _REL.findall(rx):
                    rid = _REL_ID.search(tag)
                    tgt = _REL_TARGET.search(tag)
                    if rid and tgt:
                        rels[rid.group(1)] = tgt.group(1)
            # --- fallback when workbook.xml is unparsable ------------------
            if not pairs:
                sheet_files = sorted(
                    (n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
                    key=_sheet_num,
                )
                pairs = [(os.path.basename(n), "") for n in sheet_files]
            for sname, rid in pairs:
                target = rels.get(rid, "")
                target = target.lstrip("/")
                if not target:
                    target = f"xl/worksheets/sheet{len(out['sheets']) + 1}.xml"
                if not target.startswith("xl/"):
                    target = "xl/" + target
                if target not in names:
                    out["sheets"].append(
                        {"name": _clean_cell(sname) or f"Лист{len(out['sheets']) + 1}",
                         "rows": [], "n_rows": 0, "n_cols": 0,
                         "error": f"missing part {target}"}
                    )
                    continue
                sx = z.read(target).decode("utf-8", "replace")
                rows = _parse_sheet(sx, shared)
                merged = _MERGE.findall(sx)
                out["sheets"].append(
                    {
                        "name": _clean_cell(sname) or f"Лист{len(out['sheets']) + 1}",
                        "rows": rows,
                        "n_rows": len(rows),
                        "n_cols": max((len(r) for r in rows), default=0),
                        "merged": merged[:50],
                    }
                )
            out["n_sheets"] = len(out["sheets"])
    except Exception as exc:  # honest failure, никогда не выдумываем
        out["error"] = f"{type(exc).__name__}: {exc}"
    return out


def _parse_sheet(xml: str, shared: list[str]) -> list[list[str]]:
    grid: list[list[str]] = []
    for m in _ROW.finditer(xml):
        body = m.group(2)
        cells: dict[int, str] = {}
        maxc = -1
        for cm in _CELL.finditer(body):
            attrs = cm.group(1) or cm.group(4) or ""
            inner = cm.group(3) or ""
            ref = _CELL_REF.search(attrs)
            if ref:
                ci = _col_index(ref.group(1))
            else:
                ci = 0 if not cells else max(cells) + 1
            t = _CELL_T.search(attrs)
            ctype = t.group(1) if t else "n"
            val = _cell_text(inner, ctype, shared)
            if val:
                cells[ci] = val
                maxc = max(maxc, ci)
        if maxc < 0:
            continue  # row with no content -> pure spacer
        grid.append([cells.get(i, "") for i in range(maxc + 1)])
    return _trim_grid(grid)


def _trim_grid(grid: list[list[str]]) -> list[list[str]]:
    # drop leading/trailing empty columns
    if not grid:
        return []
    width = max(len(r) for r in grid)
    grid = [r + [""] * (width - len(r)) for r in grid]
    keep = [i for i in range(width) if any(r[i] for r in grid)]
    if not keep:
        return []
    lo, hi = keep[0], keep[-1]
    return [r[lo:hi + 1] for r in grid]


def xlsx_summary(rows: list[list[str]]) -> tuple[str, list[str], list[list[str]]]:
    """First non-empty row(s) => label; return joined preview + header rows."""
    header_rows: list[list[str]] = []
    for r in rows:
        filled = [c for c in r if c and not _SERVICE.match(c)]
        if len(filled) >= 2:
            header_rows.append([c for c in r if c])
        if len(header_rows) >= 2:
            break
    labels = header_rows[0] if header_rows else []
    preview = " · ".join(x for x in labels if x)[:200]
    return preview, labels, header_rows


# ---------------------------------------------------------------------------
# legacy .doc / .ppt (OLE compound; best-effort only)
# ---------------------------------------------------------------------------

_RUN16 = re.compile(r"[\u0400-\u04ff0-9 ,.:;()\[\]/+\-=%°№\"'«»—–]{20,}")
_RUN8 = re.compile(rb"[\xc0-\xff][\xc0-\xff0-9 ,.:;()\[\]/+\-=]{20,}")


# ---------------------------------------------------------------------------
# docx (WordprocessingML + OMML equations)
# ---------------------------------------------------------------------------

# Word stores formulas as Office MathML (`m:t`), NOT `w:t`; a formulas-only
# document therefore looks empty to a naive `w:t` reader.  Tokenise both.
_DOCX_TOK = re.compile(
    r"</w:p>"
    r"|<(w|m):t(?:\s[^>]*)?>(.*?)</\1:t>"
    r"|<w:(br|tab)\s*/>",
    re.S,
)


def docx_paragraphs(path: str) -> tuple[list[str], int]:
    """Return (paragraphs, n_math_runs). Math runs are kept, spacing restored."""
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        xml = z.read("word/document.xml").decode("utf-8", "replace")
        for extra in ("word/footnotes.xml", "word/endnotes.xml"):
            if extra in names:
                xml += "\n" + z.read(extra).decode("utf-8", "replace")
    paras: list[str] = []
    buf: list[str] = []
    prev_math = False
    n_math = 0
    for m in _DOCX_TOK.finditer(xml):
        if m.group(0) == "</w:p>":
            line = _clean_cell("".join(buf))
            if line:
                paras.append(line)
            buf, prev_math = [], False
            continue
        if m.group(3):  # <w:br/> or <w:tab/>
            buf.append(" ")
            prev_math = False
            continue
        is_math = m.group(1) == "m"
        txt = html.unescape(m.group(2) or "")
        txt = txt.replace("\x0b", " ").replace("\xa0", " ")
        txt = _CTRL.sub("", txt)
        if is_math:
            n_math += 1
            if prev_math and buf and buf[-1] and not buf[-1].endswith(" "):
                buf.append(" ")  # отдельные m:r-токены формулы не слипаются
        buf.append(txt)
        prev_math = is_math
    line = _clean_cell("".join(buf))
    if line:
        paras.append(line)
    return evt.clean_lines(paras), n_math


def read_legacy_binary(path: str) -> dict:
    """Best-effort UTF-16LE (+ cp1251) text scrape of a legacy OLE file.

    Layout is lost and a little binary noise leaks through, so records built
    from this are marked `fidelity: low` by the caller.
    """
    res = {"fragments": [], "fidelity": "low", "error": None}
    try:
        blob = open(path, "rb").read()
        t16 = blob.decode("utf-16-le", "ignore")
        frags = [f.strip() for f in _RUN16.findall(t16)]
        # Оле-файлы хранят часть текста как ANSI/cp1251
        for m in _RUN8.finditer(blob):
            s = m.group(0).decode("cp1251", "ignore").strip()
            # отсеиваем «шумные» строки, где почти всё — повторы-заполнители
            if s and len(set(s)) > 6:
                frags.append(s)
        # dedupe, keep order
        seen: set[str] = set()
        clean: list[str] = []
        for f in frags:
            f = _WS.sub(" ", f)
            if f and f not in seen:
                seen.add(f)
                clean.append(f)
        res["fragments"] = clean
    except Exception as exc:
        res["error"] = f"{type(exc).__name__}: {exc}"
    return res


# ---------------------------------------------------------------------------
# quiz markup detection
# ---------------------------------------------------------------------------

_Q_AT = re.compile(r"^\s*[@#]\s*\d+\s*[.)]\s*(.+)$")
_Q_NUM = re.compile(r"^\s*(\d{1,3})\s*[.)]\s+(.+)$")
_Q_OPT = re.compile(r"^\s*([а-яa-d])\s*[.)]\s+(.+)$", re.I)


def detect_quiz(text: str) -> dict | None:
    """Detect ready-made single-choice tests in plain text.

    Returns {'format', 'n_questions', 'correct_marker', 'sample'} or None.
    """
    lines = [ln for ln in text.split("\n")]
    # --- ДВГМУ markup: '@N.' correct, '#N.' distractors -----------------
    at_hash = [ln for ln in lines if _Q_AT.match(ln)]
    if len(at_hash) >= 4:
        correct = [ln for ln in at_hash if ln.strip().startswith("@")]
        questions: list[dict] = []
        cur: dict | None = None
        for ln in lines:
            m = _Q_AT.match(ln)
            if m:
                opt = _clean_cell(m.group(1))
                is_ok = ln.strip().startswith("@")
                if cur is None:
                    cur = {"question": "", "options": []}
                    questions.append(cur)
                cur["options"].append({"text": opt, "correct": is_ok})
                continue
            qm = _Q_NUM.match(ln)
            if qm:
                # новая нумерованная строка закрывает предыдущий вопрос
                cur = {"question": _clean_cell(qm.group(2)), "options": []}
                questions.append(cur)
        questions = [q for q in questions if q["options"]]
        if len(questions) >= 3:
            return {
                "format": "at_hash (@ = верный, # = дистрактор)",
                "correct_marker": "@",
                "distractor_marker": "#",
                "n_questions": len(questions),
                "n_correct_marked": len(correct),
                "sample": questions[:3],
                "all": questions,
            }
    # --- generic: 'вопрос?' + 'а) б) в)' ---------------------------------
    qs = []
    cur = None
    for ln in lines:
        om = _Q_OPT.match(ln)
        if om:
            if cur is not None:
                cur["options"].append({"text": _clean_cell(om.group(2)), "correct": None})
            continue
        stripped = _clean_cell(ln)
        if stripped:
            if cur and len(cur["options"]) >= 2:
                qs.append(cur)
            cur = {"question": stripped, "options": []}
    if cur and len(cur["options"]) >= 2:
        qs.append(cur)
    qs = [q for q in qs if len(q["options"]) >= 3]
    if len(qs) >= 3:
        return {
            "format": "generic (а)б)в) — верный вариант не помечен)",
            "correct_marker": None,
            "distractor_marker": None,
            "n_questions": len(qs),
            "n_correct_marked": 0,
            "sample": qs[:3],
            "all": qs,
        }
    return None


# ---------------------------------------------------------------------------
# per-file processing
# ---------------------------------------------------------------------------

def process(path: str) -> dict:
    ext = os.path.splitext(path)[1].lower()
    rec: dict = {
        "file": path,
        "ext": ext,
        "size_bytes": os.path.getsize(path),
        "status": "ok",
        "fidelity": "high",
    }
    if rec["size_bytes"] == 0:
        rec.update(
            status="empty_file",
            title=os.path.splitext(os.path.basename(path))[0],
            chars=0,
            empty=True,
            error=None,
        )
        return rec
    if ext == ".xlsx":
        data = read_xlsx(path)
        rec["n_sheets"] = data.get("n_sheets", 0)
        sheets = []
        for s in data.get("sheets", []):
            sheets.append(
                {
                    "name": s["name"],
                    "n_rows": s["n_rows"],
                    "n_cols": s["n_cols"],
                    "rows": s["rows"],
                    "merged": s.get("merged", []),
                    "error": s.get("error"),
                }
            )
        rec["sheets"] = sheets
        if data.get("error"):
            rec["status"] = "error"
            rec["error"] = data["error"]
        total_cells = sum(
            sum(1 for c in row if c) for s in sheets for row in s["rows"]
        )
        rec["nonempty_cells"] = total_cells
        flat = "\n".join(
            " | ".join(cell for cell in row if cell)
            for s in sheets
            for row in s["rows"]
        )
        rec["chars"] = len(flat)
        rec["empty"] = total_cells == 0
        primary = max(sheets, key=lambda s: s["n_rows"] * max(s["n_cols"], 1), default=None)
        rec["title"] = os.path.splitext(os.path.basename(path))[0]
        if primary:
            prev, labels, header_rows = xlsx_summary(primary["rows"])
            rec["header_labels"] = labels
            rec["sheet_names"] = [s["name"] for s in sheets]
            rec["preview"] = prev
        q = detect_quiz(flat)
        if q:
            rec["quiz"] = q
    elif ext == ".docx":
        try:
            paras, n_math = docx_paragraphs(path)
        except Exception as exc:
            rec["status"] = "error"
            rec["error"] = f"{type(exc).__name__}: {exc}"
            rec["title"] = os.path.splitext(os.path.basename(path))[0]
            rec["text"], rec["chars"], rec["empty"], rec["n_units"] = "", 0, True, 0
            rec["n_math_runs"] = 0
            return rec
        rec["title"] = evt.file_title_from_name(path, paras[0] if paras else None)
        rec["text"] = "\n".join(paras)
        rec["chars"] = len(rec["text"])
        rec["empty"] = rec["chars"] == 0
        rec["n_units"] = len(paras)
        rec["n_math_runs"] = n_math
        q = detect_quiz(rec["text"])
        if q:
            rec["quiz"] = q
    elif ext == ".pptx":
        r = evt.process_file(path)
        rec["title"] = r.get("title") or os.path.splitext(os.path.basename(path))[0]
        rec["text"] = r.get("text", "")
        rec["chars"] = r["chars"]
        rec["empty"] = r["empty"]
        rec["n_units"] = r.get("n_units")
        if r.get("error"):
            rec["status"] = "error"
            rec["error"] = r["error"]
        q = detect_quiz(rec.get("text", ""))
        if q:
            rec["quiz"] = q
    elif ext in (".doc", ".ppt"):
        r = read_legacy_binary(path)
        frags = r.get("fragments", [])
        rec["title"] = os.path.splitext(os.path.basename(path))[0]
        rec["legacy_binary"] = True
        rec["fidelity"] = "low"
        rec["status"] = "ok" if frags else "unreadable"
        rec["chars"] = sum(len(f) for f in frags)
        rec["empty"] = not frags
        rec["text"] = "\n".join(frags)
        if r.get("error"):
            rec["status"] = "error"
            rec["error"] = r["error"]
        q = detect_quiz(rec["text"])
        if q:
            rec["quiz"] = q
    else:
        rec["status"] = "unsupported"
        rec["title"] = os.path.splitext(os.path.basename(path))[0]
        rec["chars"] = 0
        rec["empty"] = True
    return rec


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------

SUBJECT_MAP = [
    ("05_Физика и математика", "math-stats", "Математика и статистика (физика — там же)"),
    ("09_Информатика", "informatics", "Информатика"),
]


def _summary_for(rec: dict) -> str:
    if rec.get("status") == "empty_file":
        return "пустой файл (0 байт)"
    if rec.get("status") == "error":
        return f"не прочитан: {rec.get('error')}"
    if rec.get("status") == "unreadable":
        return "нечитаемый файл (текстовых данных не найдено)"
    ext = rec["ext"]
    if ext == ".xlsx":
        sheets = rec.get("sheets") or []
        parts = [f"{s['name']} ({s['n_rows']}×{s['n_cols']})" for s in sheets if s["n_rows"]]
        prev = rec.get("preview") or ""
        if not parts:
            return "таблица без данных (все листы пустые)"
        return f"таблица, {len(parts)} лист(ов): {', '.join(parts[:5])}; шапка: {prev[:110]}"
    if ext == ".pptx":
        return f"презентация, {rec.get('n_units')} слайд(ов), {rec['chars']} знаков"
    math = rec.get("n_math_runs") or 0
    tail = f", формул-OMML: {math}" if math else ""
    return f"{'документ' if ext == '.docx' else 'legacy-бинарник'}, {rec['chars']} знаков{tail}"


def _write(path: str, payload: dict, compact: bool = False) -> None:
    """Write JSON. Tables are huge and deeply nested, so compact them: with
    indent=2 every one of ~50k cells gets its own indented line (4x bloat)."""
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        if compact:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.write("\n")


def render_note(all_recs: list[dict], per_subject: dict, md_table: str,
                quiz_bank: list[dict]) -> str:
    """Vault note for `08 Черновики` (frontmatter + prose + tables)."""
    n = {k: len(v) for k, v in per_subject.items()}
    useful = {k: sum(1 for r in v if r["useful"]) for k, v in per_subject.items()}
    chars = {k: sum(r.get("chars", 0) for r in v) for k, v in per_subject.items()}
    empt = [r["file"] for r in all_recs if r.get("status") == "empty_file"]
    nodata = [r["file"] for r in all_recs
              if r["ext"] == ".xlsx" and not r.get("nonempty_cells")]
    legacy = [r["file"] for r in all_recs if r["ext"] in (".doc", ".ppt")]
    md = md_table.strip().split("\n")
    table = "\n".join(md)

    # duplicates: identical sheet payloads across workbooks
    sig: dict[str, list[str]] = {}
    for r in all_recs:
        if r["ext"] != ".xlsx":
            continue
        for s in r["sheets"]:
            if not s["rows"]:
                continue
            key = hashlib.md5(
                json.dumps(s["rows"], ensure_ascii=False).encode("utf-8")
            ).hexdigest()
            sig.setdefault(key, []).append(f"{os.path.basename(r['file'])} · {s['name']}")

    dup_pairs: dict[tuple[str, str], int] = {}
    for names in sig.values():
        if len(names) < 2:
            continue
        files = sorted({x.split(" · ")[0] for x in names})
        if len(files) > 1:
            dup_pairs[(files[0], files[1])] = dup_pairs.get((files[0], files[1]), 0) + 1

    quiz_lines = []
    for q in quiz_bank:
        quiz_lines.append(
            f"- `{q['source_file']}` — **{q['n_questions']}** вопр., формат: {q['format']}"
        )
    dup_lines = [
        f"- `{a}` ↔ `{b}` — совпадает листов: **{k}**" for (a, b), k in
        sorted(dup_pairs.items(), key=lambda x: -x[1])
    ]

    return f"""---
permalink: medbio/08-chernoviki/vuz-matematika-informatika-fizika-ocifrovka
title: Оцифровка «вуз» — математика, информатика, физика (10.12.2026)
type: note
tags: [medbiohim, контент, оцифровка, вуз, математика, информатика, физика, 10.12]
created: 2026-12-10
updated: 2026-12-10
---

Часть карты: [[08 Черновики — карта]]

# Оцифровка «вуз» — математика/статистика, информатика, физика

Дооцифровка оставшегося машинно-читаемого из рабочего стола «вуз» после
латыни/английского и истории (09.12). Источники — только чтение, сами файлы не
менялись. Результат — три JSON + отдельный банк готовых тестов.

## Источники (только чтение)

- `C:\\Users\\MISTACEN\\Desktop\\вуз\\05_Физика и математика` — {n.get('math-stats', 0) + n.get('physics', 0)} файлов:
  {len([r for r in all_recs if r['subject'] == 'math-stats' and r['ext'] == '.xlsx'])} `.xlsx`, 20 `.docx`,
  5 `.pptx`, 1 `.doc`. Математика и физика лежат **в одной папке** — разделены по
  содержанию (11 xlsx + 7 docx → математика; 20 файлов → физика).
- `C:\\Users\\MISTACEN\\Desktop\\вуз\\09_Информатика` — {n.get('informatics', 0)} файлов: 11 `.xlsx`,
  14 `.docx`, 6 `.pptx`, 4 `.ppt`, 6 `.doc`, 6 `.md` (шесть `.md` — служебные файлы
  репозитория MEDBIOHIM, к учёбе не относятся).
- Папок `08_Математика и статистика`, `04_Информатика`, `06_Физика` в дереве **нет**
  (проверено `ls`): фактический адрес математики и физики — `05_Физика и математика`,
  информатики — `09_Информатика`. PDF/`.djvu` (Лунгу, лобачевская, руководство по
  матанализу) и картинки не разбирались.

## Метод

Новый скрипт `tools/content/extract_vuz_tables.py` — `zipfile` + регулярки,
**без внешних зависимостей** (openpyxl/python-docx не ставились). Запуск:
`python3.13 tools/content/extract_vuz_tables.py --out data/content-raw`.

- **xlsx**: `xl/workbook.xml` (имена листов + `r:id`) → `xl/_rels/workbook.xml.rels`
  → `xl/worksheets/sheetN.xml`, строки собираются по буквам колонок (`B5` → индекс),
  так что **структура таблицы сохраняется** (`rows[x][y]`, пустая ячейка — `''`),
  пустые строки/колонки по краям обрезаются, `merged`-диапазоны сохраняются
  (до 50 на лист). Формулы не вычисляются — берётся кэшированное значение.
- **docx**: свой токенизатор берёт и `w:t`, и **`m:t`** (формулы OMML). Наивный
  читатель `w:t` считает такие файлы пустыми: `интегралы.docx` — 0 `w:t`, 370 `m:t`;
  `интегрлы.docx` — 384 `m:t`; `физ.docx` — 542 `m:t`. После фикса это 1 004 / 1 113
  / 7 981 знак настоящего текста.
- **pptx**: через `extract_vuz_text.py` (тем же способом, что история 09.12).
- **legacy `.doc`/`.ppt`** ({len(legacy)} файлов, OLE, без ZIP): структурно не читаются.
  Сделан best-effort скан UTF-16LE + cp1251; результат помечен `fidelity: low` —
  текст фрагментарный, часть слов между OLE-потоками теряется (например
  `занятие 3. Граф редактор.doc`: «Графический редактор / выступает как базовое…»).
- Пустые файлы: 0 байт → `status: empty_file`; лист без данных → честная пометка.

## Таблица «предмет | файл | тип | строк/заданий | годится в вопросы | почему нет»

{table}

Итого: **{len(all_recs)}** файлов просканировано, **{sum(useful.values())}** с
содержимым. Математика/статистика — {n.get('math-stats', 0)} файлов,
{chars.get('math-stats', 0):,} знаков; физика — {n.get('physics', 0)} файлов,
{chars.get('physics', 0):,} знаков; информатика — {n.get('informatics', 0)} файлов,
{chars.get('informatics', 0):,} знаков.

## Краткое содержание (по группам)

- **Матстатистика (11 xlsx)** — лабораторные по статистике с расчётами на листах:
  регрессия по вариантам (`Матстатистика_регрессия_варианты`, `Регрессионный анализ —
  эталон + графики`, `Рязанцев МБХ-201`), интервальные ряды и медианы
  (`Матстатистика_интервальный ряд`, `…перерывы в работе_медианы`), дисперсионный
  анализ доз препарата, товарооборот фирм, кредитные вложения, сводные задачи,
  `1411.xlsx` (11 листов с квартилями). Значения извлечены построчно → из таблиц
  собираются задачи с расчётом.
- **Математика (7 docx)** — матрицы (`мат.docx`), СЛАУ (`матем.docx`), векторы
  (`матием.docx`), пределы/функции (`матемпределы и функции.docx`), таблицы
  интегралов (`интегралы.docx`, `интегрлы.docx`), тест по теории вероятностей.
- **Физика (20 файлов)** — колебания и волны, поверхностное натяжение, ток в
  жидкостях/электролиз, магнитная индукция (теорема Гаусса), круговые процессы,
  формулы-таблицы по механике и волнам, семинар по классической механике,
  контрольные вопросы с ответами (`физ.docx`, `физика.docx`).
- **Информатика (47 файлов)** — 11 xlsx-заданий (фильтры, диаграммы, итоги, прайс
  аптеки), ppt-лекции по теории информации, доклады (Стив Джобс, происхождение
  слов), практикумы по графическому редактору и Excel, регрессия в Excel
  (`регресия*.xlsx` — 18 листов с примерами и «Билет №N»).

## Дубликаты (одинаковые листы по сигнатуре)

{chr(10).join(dup_lines) if dup_lines else '- не найдено'}

## Готовые тесты с вариантами ответа

Найдено **{len(quiz_bank)}** файла, **{sum(q['n_questions'] for q in quiz_bank)}** вопросов:

{chr(10).join(quiz_lines)}

Основной формат (ДВГМУ) — построчная разметка прямо в docx:

```
12. Текст вопроса:
@1. верный вариант
#2. неверный вариант
#3. неверный вариант
```

`@N.` — единственный правильный вариант, `#N.` — дистракторы. В
`тест1 Элементы теории вероятностей.docx` это 27 вопросов по 5 вариантов, у всех
ровно один `@`. Разметка распознана в JSON так, что из неё сразу собирается тест:

```json
{{
  "question": "Любой факт, который может произойти или не произойти в результате опыта со случайным исходом в теории вероятностей называют:",
  "options": [
    {{"text": "элементарным событием", "correct": true}},
    {{"text": "общим решением", "correct": false}}
  ]
}}
```

Второй файл (`1.3 Данные.ppt`, legacy-скан) — 4 вопроса с вариантами «а)/б)/в)»,
но **верный ответ не помечен** (`correct: null`) — годится только после ручной
сверки. В папке `09_Информатика/Тесты`: `зачет.docx` — не тест (статья о туризме,
помечено в JSON), `электронная таблица.xlsx` и `графический редактор - задания.doc` —
практические задания без вариантов ответа. В физике готовых тестов нет: есть
контрольные вопросы **с ответами** (открытый формат).

## Артефакты

- `tools/content/extract_vuz_tables.py` — экстрактор таблиц (CLI, `--stats`,
  `--markdown`).
- `data/content-raw/math-stats-2026-12-10.json` — {n.get('math-stats', 0)} записей
  (математика/статистика, включая 11 таблиц со строками).
- `data/content-raw/physics-tasks-2026-12-10.json` — {n.get('physics', 0)} записей
  (физика).
- `data/content-raw/informatics-2026-12-10.json` — {n.get('informatics', 0)} записей.
- `data/content-raw/vuz-tests-quiz-2026-12-10.json` — банк готовых тестов
  ({sum(q['n_questions'] for q in quiz_bank)} вопросов) со схемой
  `medbiohim.content-raw.quiz.v1`.
- `data/content-raw/_extract-tables-stats-2026-12-10.json` — статистика по предметам.
- Схема предметных JSON: `{{"schema":"medbiohim.content-raw.tables.v1","source":…,
  "subject":…,"count":N,"items":[{{…,"sheets":[{{"name","rows","n_rows","n_cols",
  "merged"}}],"quiz":…}}]}}`.

## Что не сделано / риски

- **PDF/`.djvu`** (Лунгу «Сборник задач по высшей математике», лобачевская «Высшая
  математика», `математ_анализ_для_МБХ…pdf`, `Физ.крови-эндМБХ 22.pdf`) не
  разбирались — вне задачи.
- **Legacy `.doc`/`.ppt`** ({len(legacy)} шт.) — текст фрагментарный (`fidelity: low`),
  теряются слова между OLE-потоками; конвертация через LibreOffice не запускалась.
- **Пустые**: {", ".join('`' + os.path.basename(p) + '`' for p in empt) if empt else "нет"} (0 байт);
  {", ".join('`' + os.path.basename(p) + '`' for p in nodata) if nodata else "нет"} — лист без данных
  (данные только в удалённом `[trash]`).
- Деление физика/математика внутри `05_Физика и математика` — эвристика по сильным
  словам темы (файлы лежали вперемешку, имена вроде `вавыа.docx` ничего не говорят);
  пограничные случаи смотри в поле `discipline` каждого JSON-элемента.
- `Физ.крови-эндМБХ 22.doc` по содержанию — методичка кафедры **физиологии**
  (174 тыс. знаков), лежит в папке физики по ошибке сортировки; помечено в JSON
  (`note`), не перемещалось.
- Только черновики контента: на сайт ничего не заливалось, банки заданий в
  Supabase не создавались.

## Связи

- [[Оцифровка «вуз» — латынь и история (09.12.2026)]]
- [[08 Черновики — карта]]
"""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", default=r"C:\Users\MISTACEN\Desktop\вуз")
    ap.add_argument("--out", default="data/content-raw")
    ap.add_argument("--stats", default=None)
    ap.add_argument("--markdown", default=None)
    ap.add_argument("--note", default=None)
    args = ap.parse_args(argv)

    os.makedirs(args.out, exist_ok=True)
    all_recs: list[dict] = []
    per_subject: dict[str, list[dict]] = {}

    for subdir, subject, label in SUBJECT_MAP:
        root = os.path.join(args.root, subdir)
        files: list[str] = []
        for r, _d, fs in os.walk(root):
            for f in fs:
                if f.startswith(".~lock") or f.startswith("~$"):
                    continue
                if os.path.splitext(f)[1].lower() in (
                    ".xlsx", ".docx", ".pptx", ".doc", ".ppt", ".md",
                ):
                    files.append(os.path.join(r, f))
        files.sort(key=lambda p: p.lower())
        recs = [process(p) for p in files]
        for rec in recs:
            rec["subject"] = subject
            rec["subject_label"] = label
            rec["summary_ru"] = _summary_for(rec)
            rec["useful"] = _is_useful(rec)
            rec["reason"] = _reason(rec)
            try:
                rec["file"] = os.path.relpath(rec["file"], args.root).replace("\\", "/")
            except ValueError:
                rec["file"] = rec["file"].replace("\\", "/")
        per_subject[subject] = recs
        all_recs.extend(recs)

    # physics lives in the same 05_ folder: tag every item with its discipline,
    # then split the folder into two disjoint outputs.
    for r in per_subject["math-stats"]:
        r["discipline"] = _discipline(r)
    math_recs = [r for r in per_subject["math-stats"] if r["discipline"] == "math"]
    phys = [r for r in per_subject["math-stats"] if r["discipline"] == "physics"]

    # files that sit in the wrong folder (honest annotation, not a silent fix)
    for r in all_recs:
        base = os.path.basename(r["file"])
        if base.startswith("Физ.крови"):
            r["note"] = (
                "по содержанию — методичка кафедры физиологии (физиология крови/эндокринной "
                "системы), а не физика; лежит в папке 05 по ошибке сортировки"
            )
        elif base == "зачет.docx":
            r["note"] = "по содержанию — статья о новых видах туризма, к информатике не относится"
        elif base == "1.8 Инфрм как слжн систма.pptx":
            r["note"] = "презентация с бытовыми ошибками набора; текст читается, но термины искажены"

    out_files = {
        "math-stats": "math-stats-2026-12-10.json",
        "informatics": "informatics-2026-12-10.json",
    }

    # ready-made single-choice tests -> standalone quiz bank (для сборки тестов)
    quiz_bank = []
    for r in all_recs:
        if not r.get("quiz"):
            continue
        quiz_bank.append(
            {
                "source_file": r["file"],
                "subject": r["subject"],
                "format": r["quiz"]["format"],
                "correct_marker": r["quiz"]["correct_marker"],
                "distractor_marker": r["quiz"]["distractor_marker"],
                "n_questions": r["quiz"]["n_questions"],
                "questions": r["quiz"].pop("all", []),
            }
        )
    _write(
        os.path.join(args.out, "vuz-tests-quiz-2026-12-10.json"),
        {
            "schema": "medbiohim.content-raw.quiz.v1",
            "generated": "2026-12-10",
            "files": len(quiz_bank),
            "n_questions": sum(q["n_questions"] for q in quiz_bank),
            "items": quiz_bank,
        },
    )

    payload_sets = {"math-stats": math_recs, "informatics": per_subject["informatics"]}
    for subject, recs in payload_sets.items():
        payload = {
            "schema": "medbiohim.content-raw.tables.v1",
            "source": f"ВУЗ/{[s for s in SUBJECT_MAP if s[1] == subject][0][0]}",
            "subject": subject,
            "generated": "2026-12-10",
            "count": len(recs),
            "useful_count": sum(1 for r in recs if r["useful"]),
            "rows_format": "rows = массив строк листа; '' = пустая ячейка, позиции колонок сохранены",
            "items": recs,
        }
        _write(os.path.join(args.out, out_files[subject]), payload, compact=True)

    if phys:
        _write(
            os.path.join(args.out, "physics-tasks-2026-12-10.json"),
            {
                "schema": "medbiohim.content-raw.tables.v1",
                "source": "ВУЗ/05_Физика и математика (только физика; отдельной папки 06_Физика в дереве нет)",
                "subject": "physics",
                "generated": "2026-12-10",
                "count": len(phys),
                "useful_count": sum(1 for r in phys if r["useful"]),
                "items": phys,
            },
            compact=True,
        )

    stat_sets = {"math-stats": math_recs, "physics": phys,
                 "informatics": per_subject["informatics"]}
    stats = {
        "generated": "2026-12-10",
        "root": args.root,
        "subjects": {
            s: {
                "files": len(recs),
                "useful": sum(1 for r in recs if r["useful"]),
                "chars_total": sum(r.get("chars", 0) for r in recs),
                "quiz_files": [
                    {"file": r["file"], "n_questions": r["quiz"]["n_questions"],
                     "format": r["quiz"]["format"]}
                    for r in recs if r.get("quiz")
                ],
                "errors": [
                    {"file": r["file"], "error": r.get("error")}
                    for r in recs if r["status"] == "error"
                ],
                "empty": [r["file"] for r in recs if r["status"] == "empty_file"],
                "unreadable": [r["file"] for r in recs if r["status"] == "unreadable"],
            }
            for s, recs in stat_sets.items()
        },
        "files_scanned": len(all_recs),
    }
    if args.stats:
        evt.write_json(args.stats, stats)

    md = _markdown_table(all_recs)
    if args.markdown:
        with open(args.markdown, "w", encoding="utf-8") as fh:
            fh.write(md)
    if args.note:
        note = render_note(all_recs, stat_sets, md, quiz_bank)
        with open(args.note, "w", encoding="utf-8") as fh:
            fh.write(note)
        print(f"note -> {args.note}")
    print(md)
    return 0


_PHYS_TERMS = (
    "поверхностн", "натяжен", "капилляр", "колебан", "осциллятор", "волнов",
    "механи", "кинемат", "термодинам", "молекулярн", "идеальный газ",
    "магнитн", "электрическ", "электролиз", "индукц", "теплот", "энтроп",
    "цикл", "жидкост", "оптик", "фотон", "атомн", "ядерн",
)
_MATH_TERMS = (
    "матриц", "определител", "предел", "производн", "интеграл", "первообразн",
    "вероятност", "дисперс", "регресс", "медиан", "корреляц", "случайная величина",
    "слау", "вектор", "многочлен", "числовой ряд", "функци", "график функци",
)


def _discipline(rec: dict) -> str:
    """Split the shared 05_ folder into physics vs math by filename + opening text.

    The folder mixes both; names alone are unreliable ("вавыа.docx" = доклад по
    поверхностному натяжению), so score strong domain terms instead.
    """
    if rec["ext"] == ".xlsx":
        return "math"  # все таблицы папки — матстатистика
    name = os.path.basename(rec["file"]).lower()
    head = (rec.get("text") or "").lower()
    if "физ" in name:
        return "physics"
    if any(k in name for k in ("матем", "интеграл", "предел", "матием", "тест1")):
        return "math"
    text = name + "\n" + head
    p = sum(text.count(t) for t in _PHYS_TERMS)
    m = sum(text.count(t) for t in _MATH_TERMS)
    return "physics" if p > m else "math"


def _is_useful(rec: dict) -> bool:
    if rec.get("status") in ("error", "unreadable", "empty_file"):
        return False
    if rec["ext"] == ".md":
        return False
    if rec.get("empty"):
        return False
    if rec["ext"] == ".xlsx":
        return (rec.get("nonempty_cells", 0) >= 8)
    return rec.get("chars", 0) >= 120


def _reason(rec: dict) -> str:
    if rec["ext"] == ".md":
        return "служебный файл репозитория, не учебный материал"
    if rec.get("status") == "empty_file":
        return "нулевой размер (0 байт) — файл пуст"
    if rec.get("status") == "error":
        return f"ошибка чтения: {rec.get('error')}"
    if rec.get("status") == "unreadable":
        return "бинарный legacy-формат без извлекаемого текста"
    if rec["ext"] == ".xlsx":
        if not rec.get("nonempty_cells"):
            return "все листы пустые — данных нет (только форматирование/графики)"
        return "числовая таблица — годится только под задачи с расчётом"
    if rec.get("empty"):
        return "пустой файл"
    if not _is_useful(rec):
        return "слишком мало содержимого"
    if rec.get("quiz"):
        return ""
    return "текст/презентация — годится под конспекты и вопросы"


def _markdown_table(recs: list[dict]) -> str:
    head = "| предмет | файл | тип | строк/заданий | годится в вопросы | почему нет |\n"
    head += "|---|---|---|---|---|---|\n"
    rows = []
    order = {"math-stats": 0, "informatics": 1}
    for r in sorted(recs, key=lambda x: (order.get(x["subject"], 9), x["file"])):
        label = "Физика" if r.get("discipline") == "physics" else (
            "Математика и статистика" if r["subject"] == "math-stats" else "Информатика"
        )
        if r["ext"] == ".xlsx":
            units = str(r.get("nonempty_cells", 0))
            typ = "xlsx"
        elif r["ext"] == ".pptx":
            units = f"{r.get('n_units') or 0} сл."
            typ = "pptx"
        elif r["ext"] == ".doc":
            units = f"{r.get('chars', 0)} зн."
            typ = "doc*"
        elif r["ext"] == ".ppt":
            units = f"{r.get('chars', 0)} зн."
            typ = "ppt*"
        elif r["ext"] == ".md":
            units = "—"
            typ = "md"
        else:
            units = f"{r.get('chars', 0)} зн."
            typ = "docx"
        if r.get("quiz"):
            units = f"{r['quiz']['n_questions']} зад."
        yes = "да" if r["useful"] else "нет"
        why = r["reason"] or ("тест с разметкой ответов" if r.get("quiz") else "—")
        rows.append(
            f"| {label} | {os.path.basename(r['file'])} | {typ} | {units} | {yes} | {why} |"
        )
    return head + "\n".join(rows) + "\n"


if __name__ == "__main__":
    sys.exit(main())
