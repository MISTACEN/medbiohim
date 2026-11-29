# -*- coding: utf-8 -*-
"""Сверка формулировок вариантов ответов тестов с методичками.

Сверялись номер верного варианта и тексты вопросов занятий; формулировки
самих вариантов — нет. Этот скрипт берёт тестовые задания (топ-level `banks`
и блоки `tests` в занятиях), находит вопрос в тексте методички и проверяет,
что каждый вариант сайта есть в окне методички после этого вопроса.

Сравнение идёт по нормализованному потоку (см. verify_lessons_exact), поэтому
переносы и дефисы вёрстки («двусто-\nроннее») не мешают. Разбор вариантов
«1) …» намеренно не делается: в PDF-методичках формат другой («1. …»),
и жёсткий разбор давал бы ложные расхождения.

Выход: data/physiology/manuals-2026-11-28/bank-options-diff.json и отчёт в stdout.
"""
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import verify_lessons as V  # noqa: E402
import verify_lessons_exact as E  # noqa: E402

OUTDIR = V.OUTDIR
SITE = V.SITE
ANCHOR = 40
WINDOW = 1500
WINDOW_WIDE = 3000


def test_blocks(doc):
    """Тестовые блоки документа: топ-level banks и блоки tests в занятиях."""
    for bank in doc.get("banks") or []:
        if bank.get("questions"):
            yield bank.get("title") or "банк", bank["questions"]
    for lesson in doc.get("lessons") or []:
        for block in lesson.get("tests") or []:
            if block.get("questions"):
                yield "з.{0} {1}".format(lesson.get("number"), block.get("title") or ""), \
                    block["questions"]


def manual_pages(files):
    """Текст методички без номеров страниц и колонтитулов.

    Колонтитул рвёт слово посередине («эффе-\n\n  46\n\x0cрентные»), из-за
    чего вариант перестаёт находиться. Карта индексов строится по этому же
    очищенному тексту, поэтому смещения согласованы.
    """
    parts = []
    for name in files:
        text = io.open(os.path.join(V.TXT, name), encoding="utf-8-sig",
                       errors="replace").read()
        text = text.replace("\x0c", "\n")
        # страница целиком из одних цифр
        text = re.sub(r"\n[ \t]*\d{1,3}[ \t]*\n", "\n", text)
        # номер вопроса в начале строки — разрывает формулировку в колонке
        text = re.sub(r"(?m)^[ \t]*\d{1,3}\.[ \t]*", "", text)
        parts.append(text)
    text = "\n".join(parts)
    return text, E.stream(text)


def check(question, man_stream, man_map, man_text):
    options = [o for o in (question.get("options") or []) if isinstance(o, str)]
    if not options:
        return None
    stream, _ = E.stream(question.get("text") or "")
    if not stream:
        return None
    anchor = stream[:ANCHOR]
    first = E.stream(options[0])[0]

    positions, cursor = [], 0
    while True:
        found = man_stream.find(anchor, cursor)
        if found < 0:
            break
        positions.append(found)
        cursor = found + 1
    if not positions:
        return {"number": question.get("number"), "status": "вопрос не найден"}

    def score(start):
        raw = man_map[start]
        window, _ = E.stream(man_text[raw:raw + WINDOW_WIDE])
        found = sum(1 for o in options if E.stream(o)[0] in window)
        return (found, 1 if first and first in window[:600] else 0)

    best = max(positions, key=lambda start: score(start))
    found_count, _ = score(best)
    raw = man_map[best]
    for size in (WINDOW, WINDOW_WIDE):
        window, _ = E.stream(man_text[raw:raw + size])
        missing = [o for o in options if E.stream(o)[0] not in window]
        if not missing:
            break
    if not missing:
        return None
    return {"number": question.get("number"), "status": "вариант не найден",
            "text": question.get("text"), "options": missing,
            "found": found_count, "total": len(options)}


def main():
    payload, report = {"banks": []}, []
    totals = {"questions": 0, "exact": 0, "diff": 0, "not_found": 0}
    for bank_name, files in V.MANUALS:
        man_text, (man_stream, man_map) = manual_pages(files)
        doc = json.loads(io.open(os.path.join(SITE, bank_name), encoding="utf-8").read())
        entry = {"bank": bank_name, "blocks": []}
        report.append("\n=== {0}".format(bank_name))
        for title, questions in test_blocks(doc):
            bad = []
            for question in questions:
                result = check(question, man_stream, man_map, man_text)
                if result is None:
                    if question.get("options"):
                        totals["questions"] += 1
                        totals["exact"] += 1
                    continue
                totals["questions"] += 1
                if result["status"] == "вопрос не найден":
                    totals["not_found"] += 1
                else:
                    totals["diff"] += 1
                bad.append(result)
            entry["blocks"].append({"title": title, "questions": bad})
            report.append("  {0}: вопросов {1}, расхождений {2}".format(
                title[:60], len(questions), len(bad)))
            for item in bad:
                if item["status"] != "вариант не найден":
                    report.append("    №{0}: {1}".format(item["number"], item["status"]))
                    continue
                report.append("    №{0}: {1}".format(item["number"], item["text"][:70]))
                for option in item["options"]:
                    report.append("      нет в методичке: {0}".format(option[:80]))
        payload["banks"].append(entry)
        del man_stream, man_map, man_text

    os.makedirs(OUTDIR, exist_ok=True)
    io.open(os.path.join(OUTDIR, "bank-options-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")
    report.append("\nитого: вопросов {questions}, варианты совпадают {exact}, "
                  "расхождений {diff}, вопрос не найден {not_found}".format(**totals))
    out = os.getenv("PYTHONIOENCODING") or sys.stdout.encoding or "utf-8"
    print("\n".join(report).encode(out, "replace").decode(out))


if __name__ == "__main__":
    main()
