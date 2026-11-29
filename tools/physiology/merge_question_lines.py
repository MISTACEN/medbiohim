# -*- coding: utf-8 -*-
"""Склейка контрольных вопросов, разорванных при переносе из методичек.

В части банков длинный вопрос методички попал в JSON построчно: «Понятие поля
и остроты зрения. Методы их определения. Факторы,» и отдельным пунктом
«влияющие на остроту зрения, размеры полей зрения.». Скрипт склеивает пункт,
начинающийся со строчной буквы, с предыдущим.

Заодно снимается протёкшая нумерация списка: в одном и том же списке часть
пунктов пришла как «3. Центры регуляции…», часть — без номера. Номер снимается
у всех пунктов, чтобы список выглядел единообразно.

Проверка: склеенный текст ищется в нормализованном тексте методички. Если его
там нет, пункт всё равно склеивается, но попадает в список «проверить глазами».

Скрипт идемпотентен. Журнал: data/physiology/manuals-2026-11-28/lesson-line-fixes.txt.
"""
import io
import json
import os
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
SITE = REPO / "public" / "content" / "physiology"
JOURNAL = REPO / "data" / "physiology" / "manuals-2026-11-28" / "lesson-line-fixes.txt"

MANUALS = {
    "cns.json": ["pdf-цнс.txt"],
    "krov-endokrin.json": ["src_Физ.крови-эндМБХ_22.txt"],
    "serdce-sosudistaya.json": ["src_Физиол._с.-с._с._для_МБХ_22.txt"],
    "vozbudimye-sistemy.json": [
        "src_Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.txt"],
    "pishchevarenie-obmen.json": ["src_Пищ.обмен_toМБХ22.txt"],
    "sensornye-vnd.json": ["pdf-сенсорные.txt"],
    "dyhanie-vydelenie.json": ["pdf-дыхание.txt"],
}

HOMOGLYPHS = str.maketrans("aceopxykmthb", "асеорхукмтнв")
CONTINUATION = re.compile(r"^[а-яa-z]")
NUMBERING = re.compile(r"^\d{1,2}\.\s+")


def norm(text):
    text = (text or "").lower().replace("ё", "е").translate(HOMOGLYPHS)
    return re.sub(r"[^а-яa-z0-9]+", "", text)


def save(path, doc):
    raw = path.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    text = json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    io.open(path, "w", encoding="utf-8", newline="").write(text)


def main():
    log, warnings = [], []
    for name, files in MANUALS.items():
        path = SITE / name
        manual = "\n".join(
            norm(io.open(os.path.join(TXT, f), encoding="utf-8-sig", errors="replace").read())
            for f in files)
        doc = json.loads(io.open(path, encoding="utf-8").read())
        changed = False
        for lesson in doc.get("lessons") or []:
            questions = lesson.get("questions") or []
            merged = []
            for question in questions:
                text = (question or "").strip()
                if merged and CONTINUATION.match(text):
                    merged[-1] = (merged[-1].rstrip() + " " + text).strip()
                    log.append("з.{0}: склеено «{1}»".format(lesson.get("number"), text[:60]))
                    changed = True
                else:
                    merged.append(text)
            cleaned = []
            for text in merged:
                bare = NUMBERING.sub("", text)
                if bare != text:
                    log.append("з.{0}: снята нумерация «{1}…»".format(
                        lesson.get("number"), text[:60]))
                    changed = True
                cleaned.append(bare)
            lesson["questions"] = cleaned
            for text in cleaned:
                key = norm(text)[:40]
                if len(key) >= 18 and key not in manual:
                    warnings.append("{0} з.{1}: нет в методичке — {2}".format(
                        name, lesson.get("number"), text[:80]))
        if changed:
            save(path, doc)

    if log:
        JOURNAL.parent.mkdir(parents=True, exist_ok=True)
        with io.open(JOURNAL, "a", encoding="utf-8", newline="\n") as handle:
            for line in log:
                handle.write(line + "\n")
    print("правок: {0}".format(len(log)))
    for line in log:
        print("  ", line)
    for warning in warnings:
        print("  !", warning)


if __name__ == "__main__":
    main()
