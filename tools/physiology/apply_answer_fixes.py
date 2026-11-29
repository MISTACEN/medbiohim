# -*- coding: utf-8 -*-
"""Правки ответов по методичкам (сверка 2026-11-28).

Каждая запись: файл, начало текста вопроса, ожидаемый текущий ответ, новый ответ,
обоснование. Вопрос ищется по тексту (номера в банках не совпадают с печатными),
правка применяется только если текущий ответ совпал с ожидаемым — так скрипт
идемпотентен и не затирает чужие изменения.

Правки по смыслу, а не по таблице эталонов. После появления
apply_manual_keys.py эталон методички главнее: если ответ разошёлся с ключом,
его перезапишет apply_manual_keys.py (журнал — manual-key-fixes.txt).

Run: python tools/physiology/apply_answer_fixes.py
"""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "content" / "physiology"

FIXES = [
    # (файл, начало вопроса, было, стало, обоснование)
    ("cns.json", "Эффект тормозного синапса, расположенного вблизи", "2", "1",
     "тормозный синапс на аксонном холмике эффективнее остальных"),
    ("cns.json", "Клетка Реншоу синтезирует медиатор", "2", "4",
     "клетки Реншоу выделяют глицин"),
    ("cns.json", "Поздно-тонические рефлексы замыкаются", "2", "5",
     "позно-тонические рефлексы — уровень продолговатого мозга"),
    ("cns.json", "Влияние красного ядра на ядро Дейтерса", "2", "3",
     "красное ядро тормозит ядро Дейтерса"),
    ("cns.json", "Активация парасимпатической нервной системы вызывает", "4", "3",
     "парасимпатика суживает зрачок (сфинктер)"),
    ("krov-endokrin.json", "Процентное содержание эозинофилов в крови здорового человека", "1", "2",
     "эозинофилы 0,5–5 %"),
    ("krov-endokrin.json", "Резус", "2", "4",
     "Rh-антиген — на эритроцитах"),
    ("serdce-sosudistaya.json", "Благодаря длительной рефракторной фазе миокарда", "1", "1,2",
     "рефрактерность исключает и тетанию, и рециркуляцию"),
    ("serdce-sosudistaya.json", "Кардиомиоцигы проводящей системы обладают", "1,2,4", "1,2,3,4",
     "в методичке отмечены все четыре свойства"),
    ("serdce-sosudistaya.json", "Абсолютная рефрактерность сердечной мышцы связана", "1", "1,2",
     "инактивация Na-каналов + недостаточная реполяризация"),
    ("serdce-sosudistaya.json", "Кальциевые каналы кардиомиоцитов", "3", "1,3",
     "каналы есть и в СПР, и в поверхностной мембране"),
    ("serdce-sosudistaya.json", "В фазу асинхронного сокращения кровь", "3", "5",
     "кровь медленно поступает из предсердия в желудочек"),
    ("serdce-sosudistaya.json", "В состав конечнодиастолического объёма крови входят", "3", "1,3",
     "КДО = КСО + систолический объём"),
]

# Слишком короткий/неоднозначный префикс — уточняем полным текстом.
GUARD = {
    "Резус": "Резус–антиген входит в состав",
}


def norm(value: str) -> str:
    return " ".join((value or "").split()).lower()


def questions(data: dict):
    for bank in data.get("banks") or []:
        for question in bank.get("questions") or []:
            yield question
    for lesson in data.get("lessons") or []:
        for test in lesson.get("tests") or []:
            for question in test.get("questions") or []:
                yield question


def main() -> int:
    cache: dict[str, dict] = {}
    changed: list[str] = []
    problems: list[str] = []
    for name, prefix, old, new, why in FIXES:
        prefix = GUARD.get(prefix, prefix)
        path = OUT / name
        if name not in cache:
            cache[name] = json.loads(io.open(path, encoding="utf-8").read())
        data = cache[name]
        hits = [q for q in questions(data) if norm(q.get("text", "")).startswith(norm(prefix))]
        if len(hits) != 1:
            problems.append(f"{name}: «{prefix}» — найдено {len(hits)} совпадений")
            continue
        question = hits[0]
        if norm(question.get("answer", "")).replace(" ", "") == norm(old).replace(" ", ""):
            question["answer"] = new
            changed.append(f"{name}: «{prefix[:45]}…» {old} → {new} ({why})")
        elif norm(question.get("answer", "")).replace(" ", "") == norm(new).replace(" ", ""):
            changed.append(f"{name}: «{prefix[:45]}…» уже {new}")
        else:
            problems.append(
                f"{name}: «{prefix[:45]}…» ожидался ответ {old}, на сайте {question.get('answer')}")

    for name, data in cache.items():
        raw = (OUT / name).read_bytes()
        eol = "\r\n" if b"\r\n" in raw else "\n"
        text = json.dumps(data, ensure_ascii=False, indent=1).replace("\n", eol) + eol
        io.open(OUT / name, "w", encoding="utf-8", newline="").write(text)

    report = "\n".join(changed + ["", "ПРОБЛЕМЫ:"] + problems) + "\n"
    (ROOT / "data" / "physiology" / "manuals-2026-11-28" / "answer-fixes.txt").write_text(
        report, encoding="utf-8", newline="\n")
    print("ok: правок {0}, проблем {1}".format(len(changed), len(problems)))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
