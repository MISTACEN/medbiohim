# -*- coding: utf-8 -*-
"""Дозаполнение банка крови заданиями, потерянными при импорте.

В методичке «Физ.крови-эндМБХ 22» есть задания №101, №209 и №261, но в
public/content/physiology/krov-endokrin.json их нет: у №101 варианты начинаются
в той же строке, что и вопрос, у №209 и №261 первый вариант записан без пробела
после скобки («1)плазмин»), и разбор вариантов их пропускал.

Тексты и варианты взяты из самой методички (DOC -> DOCX); ответ не хардкодится,
а берётся из таблицы «Эталоны ответов» и сверяется с ожидаемым.

Run: python tools/physiology/import_krov_gaps.py
"""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from apply_manual_keys import save  # noqa: E402
from verify_site_answers import MANUALS, SITE, parse_answer_runs, read_lines  # noqa: E402

OUTDIR = Path(__file__).resolve().parents[2] / "data" / "physiology" / "manuals-2026-11-28"

GAPS = [
    {
        "number": 101,
        "text": "Показатель относительного насыщения эритроцитов гемоглобином – это:",
        "options": ["цветовой", "гематокрит", "СОЭ", "Сали", "количество гемоглобина"],
        "expected": "1",
    },
    {
        "number": 209,
        "text": "Расщепление фибрина осуществляет фермент _____.",
        "options": ["плазмин", "тромбин", "гепарин", "протромбиназа", "фибринстабилизирующий фактор"],
        "expected": "1",
    },
    {
        "number": 261,
        "text": ("При переливании эритроцитарной массы резус–отрицательного донора "
                 "резус–положительному реципиенту резус–конфликт:"),
        "options": [
            "отсутствует",
            "может быть при переливании большого количества эритромассы",
            "может быть, если реципиент женщина с несколькими беременностями в анамнезе",
            "может быть, если донор - женщина с несколькими беременностями в анамнезе",
        ],
        "expected": "1",
    },
]


def main() -> int:
    tables = parse_answer_runs(read_lines(MANUALS["krov-endokrin"][0]))
    table = tables[0]
    path = Path(SITE) / MANUALS["krov-endokrin"][1]
    doc = json.loads(io.open(path, encoding="utf-8").read())
    bank = doc["banks"][0]
    questions = bank["questions"]
    have = {q.get("number") for q in questions}

    added = []
    for gap in GAPS:
        number = gap["number"]
        manual = table.get(number)
        if manual != gap["expected"]:
            raise SystemExit("№{0}: эталон «{1}» не совпал с ожидаемым «{2}»".format(
                number, manual, gap["expected"]))
        if number in have:
            continue
        questions.append({"number": number, "text": gap["text"],
                          "options": list(gap["options"]), "answer": manual})
        added.append("№{0}: {1}".format(number, gap["text"]))
    questions.sort(key=lambda q: q.get("number", 0))

    groups = [b.get("questions") or [] for b in doc.get("banks") or []]
    for lesson in doc.get("lessons") or []:
        for test in lesson.get("tests") or []:
            groups.append(test.get("questions") or [])
    stats = doc.setdefault("stats", {})
    stats["questions"] = sum(len(group) for group in groups)
    stats["answered"] = sum(1 for group in groups for q in group
                            if q.get("answer") or q.get("match"))

    if added:
        save(path, doc)
    report = "ДОБАВЛЕНО ЗАДАНИЙ: {0}\n{1}\n".format(len(added), "\n".join(added))
    io.open(OUTDIR / "krov-gap-import.txt", "w", encoding="utf-8", newline="\n").write(report)
    print("ok: добавлено {0}, вопросов в банке {1}, stats {2}/{3}".format(
        len(added), len(questions), stats["questions"], stats["answered"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
