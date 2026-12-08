#!/usr/bin/env python3
"""Проставляет в банки ответы, прочитанные глазами с картинок книги 2.

Вход — `data/chemistry/book/book2-vision-answers.json`: список записей вида
`{"theme": "1.1", "number": 4, "key": "3", "options": ["бензол", ...]}`.
Ключ ставится только если прочитанные варианты книги совпадают с вариантами банка
по порядку и по тексту: тогда номер ключа однозначно указывает на вариант банка.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    return re.sub(r"[^a-zа-я0-9]+", "", value)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--answers", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    entries = json.load(open(args.answers, encoding="utf-8"))
    banks = {}
    for path in glob.glob("public/content/portals/mc-organic-part1-*.json"):
        data = json.load(open(path, encoding="utf-8"))
        match = re.search(r"(\d+\.\d+)", str(data.get("topic") or ""))
        if match:
            banks[match.group(1)] = (path, data)

    filled, skipped = [], []
    for entry in entries:
        theme = entry.get("theme")
        if theme not in banks:
            skipped.append((entry, "нет банка темы"))
            continue
        path, data = banks[theme]
        target = None
        for question in data.get("questions") or []:
            if str(question.get("id")) == str(entry["number"]):
                target = question
                break
        if target is None:
            skipped.append((entry, "нет вопроса с таким номером"))
            continue
        if str(target.get("answer") or "").strip():
            skipped.append((entry, "ответ уже стоит"))
            continue
        key = str(entry.get("key", "")).strip()
        book_options = [norm(item) for item in entry.get("options") or []]
        bank_options = [norm(item) for item in target.get("options") or []]
        if not key.isdigit() or not book_options or book_options != bank_options:
            skipped.append((entry, "варианты книги и банка не совпали"))
            continue
        index = int(key) - 1
        if not 0 <= index < len(bank_options):
            skipped.append((entry, "ключ вне диапазона"))
            continue
        target["answer"] = target["options"][index]
        target["answer_source"] = "book2-vision"
        filled.append((theme, entry["number"], target["answer"]))

    if args.apply and filled:
        for theme in {theme for theme, _, _ in filled}:
            path, data = banks[theme]
            json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    print(f"проставлено: {len(filled)} | пропущено: {len(skipped)}")
    for item in filled:
        print(f"  + {item[0]} №{item[1]} → {item[2]}")
    for entry, reason in skipped[:10]:
        print(f"  - {entry.get('theme')} №{entry.get('number')}: {reason}")
    if not args.apply:
        print("(режим отчёта: ничего не записано, добавьте --apply)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
