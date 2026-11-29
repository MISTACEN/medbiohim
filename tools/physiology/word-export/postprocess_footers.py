# -*- coding: utf-8 -*-
"""Пост-обработка docx для совместимости номеров страниц с WPS.

1. Удаляет пустые <w:pgNumType/> (docx-js пишет их даже для секций без нумерации).
2. По секциям документа находит футер с fmt="upperRoman" и добавляет в его PAGE-поле
   явный переключатель \\* ROMAN, а с fmt="decimal" — \\* arabic (WPS игнорирует pgNumType).
Запуск: python postprocess_footers.py file.docx
"""
import re
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def process(path):
    src = Path(path)
    with zipfile.ZipFile(src) as z:
        names = z.namelist()
        files = {n: z.read(n) for n in names}

    doc = files["word/document.xml"].decode("utf-8")
    rels = files["word/_rels/document.xml.rels"].decode("utf-8")
    rel_map = dict(re.findall(r'<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"', rels))

    # 1) пустые pgNumType — вон
    doc = doc.replace("<w:pgNumType/>", "")

    # 2) для каждой sectPr определить формат и её default-footer
    patched = set()
    for sect in re.findall(r"<w:sectPr[^>]*>.*?</w:sectPr>", doc, re.S):
        fmt = None
        m = re.search(r'<w:pgNumType[^>]*w:fmt="([^"]+)"', sect)
        if m:
            fmt = m.group(1)
        foot_refs = re.findall(
            r'<w:footerReference[^>]*w:type="default"[^>]*r:id="([^"]+)"', sect)
        if not foot_refs:
            foot_refs = re.findall(r'<w:footerReference[^>]*r:id="([^"]+)"[^>]*w:type="default"', sect)
        switch = None
        if fmt in ("upperRoman", "lowerRoman"):
            switch = "ROMAN"
        elif fmt in ("decimal", None):
            switch = "arabic" if fmt == "decimal" else None
        if not switch or not foot_refs:
            continue
        target = rel_map.get(foot_refs[0])
        if not target:
            continue
        fname = "word/" + target.lstrip("/") if not target.startswith("word/") else target
        if fname not in files:
            continue
        xml = files[fname].decode("utf-8")
        xml, n = re.subn(
            r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
            rf"\1 PAGE \\* {switch} \\* MERGEFORMAT \2",
            xml)
        if n:
            files[fname] = xml.encode("utf-8")
            patched.add((fname, switch, n))

    files["word/document.xml"] = doc.encode("utf-8")

    with tempfile.NamedTemporaryFile(suffix=".docx", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, files[n])
    shutil.move(str(tmp_path), str(src))
    for fname, switch, n in sorted(patched):
        print(f"  {src.name}: {fname} -> PAGE \\* {switch} ({n} поля)")
    if not patched:
        print(f"  {src.name}: футеры не требовали патча")


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        process(arg)
