#!/usr/bin/env python3
"""Заполнение ответов из ключей, прочитанных зрением со страниц целиком.

Источник — `data/chemistry/book/answers/answers-vision-pages.json`. Правила:
- цифровой ключ (1–5) ставится, если в банке не меньше вариантов; порядок вариантов
  в банке и в книге совпадает (проверено на 14 вопросах и на сверке 61 пары);
- словесный ключ ставится только при точном совпадении с текстом одного варианта;
- буквенный ключ (А–Д) не ставится: он относится к заданию «на соответствие»,
  где варианты — пары, а не список из пяти.

    python3 tools/chem/fill_from_vision_keys.py --apply
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    value = value.replace("\\sigma", "σ").replace("$", "")
    return re.sub(r"[^a-zа-я0-9σ]+", " ", value).strip()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--keys", default="data/chemistry/book/answers/answers-vision-pages.json")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    data = json.load(open(args.keys, encoding="utf-8"))
    keys: dict[tuple[str, int], str] = {}
    for page in data["pages"]:
        theme = str(page["theme"]).strip()
        for number, answer in page["pairs"]:
            keys.setdefault((theme, int(number)), str(answer).strip())
    print("ключей из таблиц:", len(keys))

    banks = sorted(glob.glob("public/content/portals/mc-organic-part1-*.json") +
                   glob.glob("public/content/portals/mc-chem-book-3-*.json"))
    total = 0
    for path in banks:
        bank = json.load(open(path, encoding="utf-8"))
        match = re.search(r"(\d+\.\d+)", str(bank.get("topic") or ""))
        if not match:
            continue
        theme = match.group(1)
        changed = []
        for question in bank.get("questions") or []:
            if str(question.get("answer") or "").strip():
                continue
            parts = re.findall(r"\d+", str(question.get("id") or ""))
            if not parts:
                continue
            number = int(parts[-1])
            key = keys.get((theme, number))
            if key is None:
                continue
            options = [str(option) for option in question.get("options") or []]
            if re.fullmatch(r"[1-5]", key):
                index = int(key) - 1
                if 0 <= index < len(options):
                    question["answer"] = options[index]
                    question["answer_source"] = "book2-vision-page"
                    question["selfCheck"] = False   # эталон и самопроверка — взаимоисключающие
                    question["correct"] = index      # схема портала требует индекс, а не текст
                    changed.append((number, key, question["answer"], "по номеру"))
            else:
                wanted = norm(key)
                exact = [option for option in options if norm(option) == wanted]
                if len(exact) == 1:
                    question["answer"] = exact[0]
                    question["answer_source"] = "book2-vision-page"
                    question["selfCheck"] = False
                    changed.append((number, key, exact[0], "по слову"))
        if changed:
            total += len(changed)
            if args.apply:
                json.dump(bank, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        if changed:
            print(f"{os.path.basename(path)[:50]:50} +{len(changed):3}  примеры: {changed[:3]}")
    print(f"\nвсего заполнено: {total}{'' if args.apply else '  (отчёт: ничего не записано)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
