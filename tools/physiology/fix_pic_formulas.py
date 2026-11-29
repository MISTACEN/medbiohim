# -*- coding: utf-8 -*-
"""Восстановление формул, потерянных при конвертации методички в картинки.

В задачах крови методичка набирала степени десятки и знаки умножения
объектами Word, поэтому в JSON они попали как «[pic]»: «6[pic]1012» — это
6·10¹², «10(109 /л» — 10·10⁹/л, «1/20[pic]1/20» — 1/20 × 1/20.

Одинокие «[pic]» в практикумах — отдельные картинки-схемы, их текст не
восстановить: такие строки скрипт не трогает, а перечисляет в отчёте.

Скрипт идемпотентен. Журнал: data/physiology/manuals-2026-11-28/pic-formulas.txt.
"""
import io
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SITE = REPO / "public" / "content" / "physiology" / "krov-endokrin.json"
JOURNAL = REPO / "data" / "physiology" / "manuals-2026-11-28" / "pic-formulas.txt"

SUP = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")

# «6[pic]1012» → «6·10¹²»; «7[pic] 1012» → «7·10¹²»
POWER = re.compile(r"(\d(?:,\d+)?)\[pic\]\s*10(\d{2})")
# «10[pic]109 /л», «10(109 /л», «10 × 109 /л» → «10·10⁹ /л»
CELLS = re.compile(r"(?<![\d,])(\d+(?:,\d+)?)(?:\[pic\]|\(|\s*×\s*)109(\s*/л)")
# «[pic]» между числами и дробями — знак умножения
PRODUCT = re.compile(r"(?<=[\d/])\[pic\](?=[\d/])")
# картинка-формула после «по формуле:» — это не умножение: возвращаем маркер
FORMULA_IMAGE = re.compile(r"(формул\w*:?)\s*(?:×|\[pic\])\s*(?=где|Цветной|Пример|$)")


def superscript(digits):
    return digits.translate(SUP)


def fix(text):
    if "[pic]" not in text and not CELLS.search(text) and not FORMULA_IMAGE.search(text):
        return text
    text = CELLS.sub(lambda m: "{0}·10⁹{1}".format(m.group(1), m.group(2)), text)
    text = POWER.sub(lambda m: "{0}·10{1}".format(m.group(1), superscript(m.group(2))), text)
    text = FORMULA_IMAGE.sub(lambda m: m.group(1) + " [pic] ", text)
    if "[pic]" in text:
        text = PRODUCT.sub(" × ", text)
    return text.strip()


def walk(node, log):
    if isinstance(node, dict):
        for key, value in node.items():
            node[key] = walk(value, log) if isinstance(value, (dict, list)) else (
                fix(value) if isinstance(value, str) else value)
        return node
    if isinstance(node, list):
        return [walk(item, log) if isinstance(item, (dict, list)) else (
            fix(item) if isinstance(item, str) else item) for item in node]
    return node


def save(path, doc):
    raw = path.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    text = json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    io.open(path, "w", encoding="utf-8", newline="").write(text)


def main():
    doc = json.loads(io.open(SITE, encoding="utf-8").read())
    before = json.dumps(doc, ensure_ascii=False)
    log, left = [], []
    walk(doc, log)

    for lesson in doc.get("lessons") or []:
        for block in lesson.get("practical") or []:
            for line in block.get("body") or []:
                if isinstance(line, str) and "[pic]" in line:
                    left.append("з.{0}: {1}".format(lesson.get("number"), line[:60]))
    for lesson in doc.get("lessons") or []:
        for item in lesson.get("situational") or []:
            if isinstance(item, str) and "[pic]" in item:
                left.append("з.{0} задача: {1}".format(lesson.get("number"), item[:60]))

    if json.dumps(doc, ensure_ascii=False) != before:
        save(SITE, doc)
        print("файл обновлён")
        JOURNAL.parent.mkdir(parents=True, exist_ok=True)
        with io.open(JOURNAL, "a", encoding="utf-8", newline="\n") as handle:
            for line in left:
                handle.write("осталось без текста: " + line + "\n")
    print("строк без изменений: одиночных картинок [pic] осталось:", len(left))
    for line in left:
        print("  !", line)


if __name__ == "__main__":
    main()
