# -*- coding: utf-8 -*-
"""Возврат в банк пищеварения заданий, потерянных при переносе из методички.

Методичка (`Пищ.обмен toМБХ22.pdf`) — эталон для банка
`public/content/physiology/pishchevarenie-obmen.json`. Ключей-таблиц там нет:
верный вариант помечен звёздочкой в тексте, поэтому задания берутся только те,
у которых звёздочка в текстовом слое PDF читается.

Задания вставляются на своё место в порядке методички (перед заданием-якорем,
которое идёт следующим в PDF), после чего нумерация банка пересчитывается —
она сквозная 1..N, как и раньше.

Пять заданий методички остались без ключа: звёздочки в PDF нет вообще
(«Чувство изжоги…», «Латентный период 1 фазы…», «В регуляции поджелудочной
секреции выделяют…», «Под влиянием соматотропного гормона мобилизация жира…»,
«Процессы образования тепла…»). Они не добавляются: ключ можно взять только
из бумажного оригинала.

Скрипт идемпотентен: повторный запуск ничего не меняет и не дублирует задания.
Журнал: data/physiology/manuals-2026-11-28/pish-gap-import.txt.
"""
import io
import json
import os
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SITE = REPO / "public" / "content" / "physiology" / "pishchevarenie-obmen.json"
JOURNAL = REPO / "data" / "physiology" / "manuals-2026-11-28" / "pish-gap-import.txt"

# Каждое задание: (№ задания-якоря на сайте, за которым оно стояло в PDF,
#                  текст, варианты, ответ по звёздочке).
ADD = [
    (5,
     "Основой секрета, выделяемого пищеварительными железами, является . . . . . , "
     "которая поступает в секреторные клетки из . . . . . по градиенту осмотического давления:",
     ["вода, лимфатических сосудов;",
      "Электролиты, кровеносных капилляров;",
      "ферменты . . . . . . лимфатических сосудов;",
      "вода, кровеносных капилляров."],
     "4"),
    (16,
     "рН слюны:",
     ["0,8-1,5;",
      "5,8 -8,0;",
      "2,0-5,5;",
      "7,8 -8,5."],
     "2"),
    (44,
     "Центр акта жевания расположен в",
     ["среднем мозге;",
      "продолговатом мозге;",
      "промежуточном мозге;",
      "коре больших полушарий."],
     "2"),
    (48,
     "Обильная секреция слюны наблюдается при введении в кровь",
     ["М-холиноблокатора атропина;",
      "М-холиномиметика пилокарпина;",
      "адреналина;",
      "ганглиоблокаторов."],
     "2"),
    (53,
     "При попадении песка в ротовую полость собаки:",
     ["слюноотделение не изменится;",
      "будет отделяться большое количество бедной ферментами слюны;",
      "будет отделяться небольшое количество вязкой слюны;",
      "слюноотделение прекратится."],
     "2"),
    (81,
     "Импульсы возникают в узле автоматии желудка, который находится в:",
     ["теле;",
      "кардиальной части;",
      "пилорической части;",
      "антральной части."],
     "2"),
    (93,
     "Пищевая рецептивная релаксация мышц желудка – это:",
     ["сокращение мышц фундального отдела;",
      "расслабление мышц пилорического отдела;",
      "расслабление мышц тела желудка;",
      "сокращение кардиального сфинктера"],
     "3"),
    (112,
     "Открытию пилорического сфинктера в желудке способствуют:",
     ["щелочная среда в пилорусе желудка и кислая в 12-перстной кишке;",
      "кислая среда в пилорусе желудка и щелочная в 12-перстной кишке;",
      "щелочная среда в пилорусе желудка и 12-перстной кишке;",
      "кислая среда как в пилорусе желудка, так и в 12-перстной кишке"],
     "2"),
    (154,
     "Активация химотрипсиногена происходит под влиянием:",
     ["соляной кислоты;",
      "бикарбонатов;",
      "амилазы;",
      "желчи;",
      "липазы;",
      "энтерокиназы;",
      "трипсина."],
     "7"),
]


def norm(text: str) -> str:
    text = text.lower().replace("ё", "е")
    return re.sub(r"[^а-яa-z0-9]+", "", text)


def save(path: Path, doc: dict) -> None:
    raw = path.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    text = json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    io.open(path, "w", encoding="utf-8", newline="").write(text)


def main() -> int:
    doc = json.loads(io.open(SITE, encoding="utf-8").read())
    questions = doc["banks"][0]["questions"]
    log, problems = [], []

    for anchor, text, options, answer in ADD:
        if any(norm(q["text"]) == norm(text) for q in questions):
            continue
        index = next((i for i, q in enumerate(questions) if q.get("number") == anchor), None)
        if index is None:
            problems.append("нет задания-якоря №{0} для «{1}»".format(anchor, text[:40]))
            continue
        questions.insert(index, {"number": 0, "text": text,
                                 "options": list(options), "answer": answer})
        log.append("добавлено задание перед №{0}: «{1}» (ответ {2})".format(
            anchor, text[:56], answer))

    for index, question in enumerate(questions, 1):
        question["number"] = index

    stats = doc.setdefault("stats", {})
    if stats.get("questions") != len(questions):
        log.append("stats.questions: {0} → {1}".format(stats.get("questions"), len(questions)))
        stats["questions"] = len(questions)
        stats["answered"] = sum(1 for q in questions
                                if str(q.get("answer", "")).strip())

    if log:
        save(SITE, doc)
        JOURNAL.parent.mkdir(parents=True, exist_ok=True)
        with io.open(JOURNAL, "a", encoding="utf-8", newline="\n") as handle:
            for line in log:
                handle.write(line + "\n")
    print("правок: {0}, заданий в банке: {1}".format(len(log), len(questions)))
    for line in log:
        print("  ", line)
    for problem in problems:
        print("  !", problem)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
