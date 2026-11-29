# -*- coding: utf-8 -*-
"""Дословная сверка вопросов и задач с методичками.

verify_lessons.py отвечает на вопрос «этот пункт вообще есть в методичке?»
и смотрит только начало формулировки. Этот скрипт отвечает на другой вопрос:
«совпадает ли текст целиком?».

Сравнение идёт по нормализованному потоку символов (регистр, ё, гомоглифы,
надстрочные цифры, пунктуация), поэтому «6·10¹²» и «61012» из методички
считаются одинаковыми. Для каждого расхождения обратным отображением
восстанавливаются читаемые куски: что стоит на сайте и что в методичке.

Выход: data/physiology/manuals-2026-11-28/lessons-exact-diff.json и отчёт в stdout.
"""
import difflib
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import verify_lessons as V  # noqa: E402  — списки методичек, нормализация

OUTDIR = V.OUTDIR
SITE = V.SITE
ANCHOR = 30      # символов-якорь для поиска пункта в методичке
PAD = 80         # запас символов окна методички
MAX_SHOW = 90    # символов исходного текста в отчёте

DROP = re.compile(r"[^а-яa-z0-9]+")


def stream(text):
    """Нормализованный поток символов и карта «индекс потока → индекс исходника»."""
    text = (text or "").lower().replace("ё", "е").translate(V.SUPERS).translate(V.HOMOGLYPHS)
    out, index_map = [], []
    for i, ch in enumerate(text):
        if DROP.match(ch):
            continue
        out.append(ch)
        index_map.append(i)
    return "".join(out), index_map


def manual_stream(files):
    parts = []
    for name in files:
        path = os.path.join(V.TXT, name)
        if not os.path.exists(path):
            raise SystemExit("нет текста методички: {0}".format(path))
        parts.append(io.open(path, encoding="utf-8-sig", errors="replace").read())
    return stream("\n".join(parts))


def snippet(text, index_map, start, end):
    if start >= end:
        return ""
    return text[index_map[start]:index_map[end - 1] + 1][:MAX_SHOW]


def compare_item(item, man_stream, man_map, man_text):
    site_stream, site_map = stream(item)
    if not site_stream:
        return {"text": item, "status": "пусто"}
    if site_stream in man_stream:
        return {"text": item, "status": "совпадает"}

    anchor = site_stream[:ANCHOR]
    start = man_stream.find(anchor)
    if start < 0:
        return {"text": item, "status": "не найден"}
    window = man_stream[start:start + len(site_stream) + PAD]

    diffs = []
    matcher = difflib.SequenceMatcher(None, site_stream, window, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal" or i1 >= len(site_stream):
            # равно или хвост окна — это уже следующий пункт методички
            continue
        diffs.append({
            "kind": tag,
            "at": item[:site_map[i1]] if i1 < len(site_map) else item,
            "site": snippet(item, site_map, i1, i2),
            "manual": snippet(man_text, man_map, start + j1, start + j2),
        })
    # номер пункта и номер страницы методички, прилипшие к тексту, — не расхождение
    def numbering(value):
        return bool(value.strip()) and not re.search(r"[^0-9\s]", value)

    diffs = [d for d in diffs if not (
        (not d["site"].strip() and numbering(d["manual"]))
        or (not d["manual"].strip() and numbering(d["site"])))]
    if not diffs:
        return {"text": item, "status": "совпадает"}
    return {"text": item, "status": "расходится", "diffs": diffs}


def main():
    payload, report = {"banks": []}, []
    totals = {"items": 0, "exact": 0, "diff": 0, "missing": 0}
    for bank_name, files in V.MANUALS:
        man_stream, man_map = manual_stream(files)
        man_text = "\n".join(io.open(os.path.join(V.TXT, name), encoding="utf-8-sig",
                                     errors="replace").read() for name in files)
        doc = json.loads(io.open(os.path.join(SITE, bank_name), encoding="utf-8").read())
        entry = {"bank": bank_name, "lessons": []}
        report.append("\n=== {0}".format(bank_name))
        for lesson in doc.get("lessons") or []:
            questions = [q for q in (lesson.get("questions") or []) if isinstance(q, str)]
            tasks = [t for t in (lesson.get("situational") or []) if isinstance(t, str)]
            q = [compare_item(x, man_stream, man_map, man_text) for x in questions]
            t = [compare_item(x, man_stream, man_map, man_text) for x in tasks]
            entry["lessons"].append({"id": lesson.get("id"), "number": lesson.get("number"),
                                     "questions": q, "situational": t})
            bad = [x for x in q + t if x["status"] != "совпадает"]
            totals["items"] += len(q) + len(t)
            totals["exact"] += len(q) + len(t) - len(bad)
            totals["diff"] += sum(1 for x in bad if x["status"] == "расходится")
            totals["missing"] += sum(1 for x in bad if x["status"] == "не найден")
            if not bad:
                continue
            report.append("  занятие {0}: расхождений {1} из {2}".format(
                lesson.get("number"), len(bad), len(q) + len(t)))
            for item in bad:
                if item["status"] == "не найден":
                    report.append("    нет в методичке: {0}".format(item["text"][:MAX_SHOW]))
                    continue
                report.append("    пункт: {0}".format(item["text"][:MAX_SHOW]))
                for d in item["diffs"]:
                    report.append("      сайт: [{0}]  методичка: [{1}]".format(
                        d["site"][:MAX_SHOW] or "—", d["manual"][:MAX_SHOW] or "—"))
        payload["banks"].append(entry)

    os.makedirs(OUTDIR, exist_ok=True)
    io.open(os.path.join(OUTDIR, "lessons-exact-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    report.append("\nитого: пунктов {items}, дословно {exact}, расхождений {diff}, "
                  "не найдено {missing}".format(**totals))
    out = os.getenv("PYTHONIOENCODING") or sys.stdout.encoding or "utf-8"
    print("\n".join(report).encode(out, "replace").decode(out))


if __name__ == "__main__":
    main()
