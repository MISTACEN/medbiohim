# -*- coding: utf-8 -*-
"""Сверка контрольных вопросов и ситуационных задач сайта с методичками.

Сверяются не номера (в методичках нумерация местми сбита вёрсткой Word:
после пункта 5 снова идёт пункт 1), а сами тексты: вопрос сайта ищется
в нормализованном тексте методички по первым значимым символам.

Для каждого занятия печатается, сколько вопросов и задач нашлось в эталоне
и какие не нашлись — это и есть список подозрительных мест.

Выход: data/physiology/manuals-2026-11-28/lessons-diff.json и отчёт в stdout.
"""
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
OUTDIR = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28")
SITE = os.path.join(REPO, "public", "content", "physiology")

# банк сайта -> тексты методички (docx/doc через LibreOffice или pdftotext -enc UTF-8)
MANUALS = [
    ("cns.json", ["pdf-цнс.txt"]),
    ("krov-endokrin.json", ["src_Физ.крови-эндМБХ_22.txt"]),
    ("serdce-sosudistaya.json", ["src_Физиол._с.-с._с._для_МБХ_22.txt"]),
    ("vozbudimye-sistemy.json", [
        "src_Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.txt"]),
    ("pishchevarenie-obmen.json", ["src_Пищ.обмен_toМБХ22.txt"]),
    ("sensornye-vnd.json", ["pdf-сенсорные.txt"]),
    ("dyhanie-vydelenie.json", ["pdf-дыхание.txt"]),
]

HOMOGLYPHS = str.maketrans("aceopxykmthb", "асеорхукмтнв")
# в методичке степени набирались надстрочными цифрами, а в тексте они теряются:
# «6·10¹²» на сайте и «61012» в методичке — это одно и то же
SUPERS = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹", "0123456789")


def norm(text):
    text = (text or "").lower().replace("ё", "е").translate(SUPERS).translate(HOMOGLYPHS)
    return re.sub(r"[^а-яa-z0-9]+", "", text)


def manual_text(files):
    parts = []
    for name in files:
        path = os.path.join(TXT, name)
        if not os.path.exists(path):
            raise SystemExit("нет текста методички: {0}".format(path))
        parts.append(norm(io.open(path, encoding="utf-8-sig", errors="replace").read()))
    return "\n".join(parts)


def prefix(text, size):
    return norm(text)[:size]


def check(items, manual, size):
    found, missing = 0, []
    for item in items:
        key = prefix(item, size)
        if len(key) < 12:
            missing.append({"text": item[:140], "reason": "слишком короткий текст"})
            continue
        if key in manual:
            found += 1
        else:
            missing.append({"text": item[:140], "reason": "нет в методичке"})
    return found, missing


def main():
    report, payload = [], {"banks": []}
    for bank_name, files in MANUALS:
        manual = manual_text(files)
        doc = json.loads(io.open(os.path.join(SITE, bank_name), encoding="utf-8").read())
        entry = {"bank": bank_name, "lessons": []}
        report.append("\n=== {0}".format(bank_name))
        for lesson in doc.get("lessons") or []:
            questions = [q for q in (lesson.get("questions") or []) if isinstance(q, str)]
            tasks = [t for t in (lesson.get("situational") or []) if isinstance(t, str)]
            q_found, q_missing = check(questions, manual, 40)
            t_found, t_missing = check(tasks, manual, 60)
            entry["lessons"].append({
                "id": lesson.get("id"), "number": lesson.get("number"),
                "questions": len(questions), "questions_found": q_found,
                "questions_missing": q_missing,
                "situational": len(tasks), "situational_found": t_found,
                "situational_missing": t_missing,
            })
            report.append(
                "  занятие {0}: вопросы {1}/{2}, задачи {3}/{4}".format(
                    lesson.get("number"), q_found, len(questions), t_found, len(tasks)))
            for item in q_missing:
                report.append("    вопрос: {0}".format(item["text"]))
            for item in t_missing:
                report.append("    задача: {0}".format(item["text"]))
        payload["banks"].append(entry)

    os.makedirs(OUTDIR, exist_ok=True)
    io.open(os.path.join(OUTDIR, "lessons-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    out = os.getenv("PYTHONIOENCODING") or sys.stdout.encoding or "utf-8"
    print("\n".join(report).encode(out, "replace").decode(out))


if __name__ == "__main__":
    main()
