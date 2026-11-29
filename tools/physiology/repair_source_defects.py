"""Точечный ремонт разборов, где документ-источник сам сшит неверно.

Импорт 2026-11-29 переносил разборы «как в документе», а в восстановленных
методичках есть места, где ответ относится к другому вопросу. Скрипт:

  * снимает разбор с позиций, где он заведомо про другое (список NC);
  * переносит разбор задач урока 1 возбудимых систем с контрольных вопросов
    той же темы, где ответ верный (список MOVE);
  * ничего не выдумывает: либо берёт ответ из того же документа, либо оставляет
    вопрос без разбора.

Запуск: python tools/physiology/repair_source_defects.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
CONTENT = ROOT / "public" / "content" / "physiology"

LATIN = str.maketrans("aecopxykmtHBKOPCTAMXE", "аесорхукмтНВКОРСТАМХЕ")


def canon(value: str) -> str:
    text = (value or "").lower().replace("ё", "е").translate(LATIN)
    text = re.sub(r"[^0-9а-яa-z]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


# Разбор относится к другому вопросу: в документе он стоит не на своём месте,
# верного текста для этой позиции в источнике нет — оставляем только ключ.
NC = [
    "Парабиотическое торможение электрофизиологически характеризуется ______.",
    "При химическом раздражении зрительных бугров среднего мозга время спинальных рефлексов ______.",
    "При действии чрезмерно сильного раздражителя время защитного сгибательного рефлекса у лягушки ______.",
    "Подавление биологически малозначимых сигналов происходит при помощи такого вида торможения, как ______.",
    "Основной медиатор пресинаптического торможения в ЦНС _______.",
    "Пресинаптическое торможение _______.",
    "Возбудимость клеток КБП под влиянием РФ ствола мозга _____.",
    "Вторичные ответы вызванных потенциалов в КБП обусловлены влиянием на кору такой структуры, как _____.",
]

# Задачи урока 1 («возбудимые системы») получили ответы урока 2.
# Правильные ответы есть в разделе «Контрольные вопросы» того же занятия.
MOVE = [
    ("vozbudimye-sistemy", "vozbudimye-sistemy-1-1", "tasks", 0, "questions", 0),
    ("vozbudimye-sistemy", "vozbudimye-sistemy-1-1", "tasks", 1, "questions", 5),
    ("vozbudimye-sistemy", "vozbudimye-sistemy-1-1", "tasks", 2, "questions", 2),
    ("vozbudimye-sistemy", "vozbudimye-sistemy-1-1", "tasks", 3, "questions", 6),
]


def lesson(manual: dict, lesson_id: str) -> dict:
    for item in manual["lessons"]:
        if item["id"] == lesson_id:
            return item
    raise SystemExit(f"занятие не найдено: {lesson_id}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    changed = 0
    for topic in {row[0] for row in MOVE} | {"cns"}:
        path = CONTENT / f"{topic}.json"
        manual = json.loads(path.read_text(encoding="utf-8"))

        for prefix in NC if topic == "cns" else []:
            for group in [g for lesson in manual["lessons"] for g in lesson["tests"]] + manual["banks"]:
                for question in group["questions"]:
                    if canon(question.get("text", "")) == canon(prefix):
                        for key in ("explanation", "short"):
                            if question.pop(key, None) is not None:
                                changed += 1
                                print(f"снят {key}: «{question['text'][:60]}»")

        for mv_topic, lesson_id, field, index, src_field, src_index in MOVE:
            if mv_topic != topic:
                continue
            target_lesson = lesson(manual, lesson_id)
            target = target_lesson[field][index]
            source = target_lesson[src_field][src_index]
            if not isinstance(target, dict) or not isinstance(source, dict):
                print(f"пропуск {lesson_id}/{field}#{index}: позиция не объект")
                continue
            before = target.get("answer", "")
            target["answer"] = source.get("answer", "")
            if source.get("short"):
                target["short"] = source["short"]
            target["restored"] = True
            changed += 1
            print(
                f"перенесён разбор: {lesson_id}/{field}#{index} «{target['text'][:45]}»\n"
                f"    было:  {before[:60]}\n    стало: {target['answer'][:60]}"
            )

        if args.apply:
            path.write_text(json.dumps(manual, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    print(f"\nизменений: {changed}" + ("" if args.apply else " (сухой прогон, добавьте --apply)"))


if __name__ == "__main__":
    main()
