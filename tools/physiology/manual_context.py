# -*- coding: utf-8 -*-
"""Печатает контекст методички для каждого расхождения из answers-diff.json."""
import io
import json
import os
import re
import sys

TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28")
OUT = os.path.join(DATA, "manual-context.txt")

FILES = {
    "cns": "src_Физиология_ЦНС_МБХ_для_практических_работ_и_самостоятельной_работы.txt",
    "krov-endokrin": "src_Физ.крови-эндМБХ_22.txt",
    "serdce-sosudistaya": "src_Физиол._с.-с._с._для_МБХ_22.txt",
}


def norm(s):
    return re.sub(r"[^а-яa-z0-9]+", "", (s or "").lower())


def main():
    diff = json.load(io.open(os.path.join(DATA, "answers-diff.json"), encoding="utf-8"))
    out = io.StringIO()
    for slug, d in diff.items():
        if slug not in FILES or not d["mismatches"]:
            continue
        lines = io.open(os.path.join(TXT, FILES[slug]), encoding="utf-8-sig",
                        errors="replace").read().replace("\r\n", "\n").split("\n")
        flat = " ".join(lines)
        out.write("\n\n##### {0}\n".format(slug))
        for m in d["mismatches"]:
            out.write("\n--- №{number} (сайт: {site}, методичка: {manual})\n".format(**m))
            key = norm(m["question"])[:60]
            hit = -1
            for i, line in enumerate(lines):
                if norm(line).find(key) >= 0 and key:
                    hit = i
                    break
            if hit < 0:
                # ищем по короткому фрагменту
                key = norm(m["question"].split()[0:4])
                for i, line in enumerate(lines):
                    if norm(line).find(key) >= 0:
                        hit = i
                        break
            if hit < 0:
                out.write("  [не найдено в тексте]\n")
                continue
            block = []
            for line in lines[hit:hit + 12]:
                s = line.strip()
                if not s:
                    continue
                block.append(s)
                if len(block) >= 8:
                    break
            for b in block:
                out.write("    {0}\n".format(b[:180]))
    io.open(OUT, "w", encoding="utf-8", newline="\n").write(out.getvalue())
    print("ok", OUT)


if __name__ == "__main__":
    sys.exit(main())
