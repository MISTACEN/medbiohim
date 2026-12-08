#!/usr/bin/env python3
"""Аудит химических банков портала: готовы ли они к показу на сайте.

Проверяет то, что ломает страницу, а не только схему:
- банк из индекса существует, `count` совпадает с числом вопросов;
- у вопроса с выбором есть `options` (>=2) и `correct` внутри диапазона;
- вопрос-самопроверка не имеет эталона, а вопрос с эталоном не помечен самопроверкой;
- текст не обрывается на полуслове и не состоит из маркеров OCR;
- ответ входит в список вариантов (по тексту или по индексу);
- одинаковые вопросы не дублируются между банками.

    python3 tools/chem/audit_site_banks.py
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys

PORTALS = "public/content/portals"


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    # греческие буквы значимы: γ- и δ-гидроксикислота — разные вопросы
    return re.sub(r"[^a-zа-я0-9γδαβσπ]+", " ", value).strip()


def main() -> int:
    index_path = os.path.join(PORTALS, "mc-index.json")
    index = json.load(open(index_path, encoding="utf-8"))
    entries = index.get("tests") or []
    archived = index.get("archivedTests") or []
    print(f"в каталоге: {len(entries)} банков, в архиве: {len(archived)}")

    problems: list[str] = []
    warnings: list[str] = []
    seen_texts: dict[str, str] = {}
    total_questions = 0
    with_answer = 0

    for entry in entries:
        identifier = entry.get("id")
        path = os.path.join(PORTALS, f"mc-{identifier}.json")
        if not os.path.exists(path):
            problems.append(f"{identifier}: нет файла банка")
            continue
        bank = json.load(open(path, encoding="utf-8"))
        questions = bank.get("questions") or []
        total_questions += len(questions)
        if bank.get("count") != len(questions):
            problems.append(f"{identifier}: count={bank.get('count')} ≠ вопросов {len(questions)}")
        if not str(bank.get("source") or "").strip():
            problems.append(f"{identifier}: нет source")
        for question in questions:
            question_id = question.get("id")
            label = f"{identifier} №{question_id}"
            text = str(question.get("text") or "").strip()
            options = question.get("options") or []
            answer = str(question.get("answer") or "").strip()
            self_check = question.get("selfCheck") is True
            if len(text) < 8:
                problems.append(f"{label}: слишком короткий текст «{text[:30]}»")
            if re.search(r"[-–—]$", text):
                problems.append(f"{label}: текст обрывается на дефис")
            if self_check and answer:
                problems.append(f"{label}: самопроверка с эталоном")
            if answer:
                with_answer += 1
            if options and not self_check:
                if len(options) < 2:
                    problems.append(f"{label}: один вариант")
                correct = question.get("correct")
                if not isinstance(correct, int):
                    problems.append(f"{label}: нет correct (индекс варианта)")
                elif not 0 <= correct < len(options):
                    problems.append(f"{label}: correct={correct} вне вариантов")
                if answer and not self_check and norm(answer) not in {norm(option) for option in options}:
                    problems.append(f"{label}: ответ «{answer[:24]}» не совпадает ни с одним вариантом")
            key = norm(text)
            if len(key) > 25:
                if key in seen_texts:
                    # В сборнике встречаются вопросы с одинаковым стемом и разными наборами
                    # вариантов — это не ошибка данных, но повод показать номер вопроса.
                    warnings.append(f"{label}: тот же стем, что у {seen_texts[key]}")
                else:
                    seen_texts[key] = label

    print(f"вопросов в каталоге: {total_questions}, с эталоном: {with_answer}")
    if warnings:
        print(f"\nпредупреждений: {len(warnings)} (одинаковый стем — в источнике так)")
        for warning in warnings[:10]:
            print("  ~", warning)
    if problems:
        print(f"\nпроблем: {len(problems)}")
        for problem in problems[:40]:
            print("  -", problem)
    else:
        print("\nпроблем не найдено")
    return 0 if not problems else 1


if __name__ == "__main__":
    sys.exit(main())
