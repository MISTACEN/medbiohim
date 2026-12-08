#!/usr/bin/env python3
"""Заполнение ответов из таблиц ключей книги 2 (страницы 160–170).

Ключи в таблицах записаны по-разному: словом («Протонов», «оксим»), буквой (А–Д) или
цифрой 1–5. Здесь заполняются только те случаи, где ответ можно ПРОВЕРИТЬ:
- слово должно совпасть с текстом одного из вариантов банка;
- буква заполняется, только если в вариантах есть ровно одно совпадение.
Цифровые ключи пропускаются: они требуют уверенности в порядке вариантов, а её нет.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    return re.sub(r"[^a-zа-я0-9]+", " ", value).strip()


def key_index(answer_files: list[str]) -> dict[tuple[str, int], str]:
    keys: dict[tuple[str, int], str] = {}
    for path in answer_files:
        data = json.load(open(path, encoding="utf-8"))
        for page in data.get("pages") or []:
            theme = str(page.get("theme") or "").strip()
            for pair in page.get("pairs") or []:
                if not isinstance(pair, list) or len(pair) != 2:
                    continue
                number, answer = pair
                try:
                    number = int(number)
                except (TypeError, ValueError):
                    continue
                if theme and (theme, number) not in keys:
                    keys[(theme, number)] = str(answer).strip()
    return keys


def theme_of(bank: dict) -> str:
    match = re.search(r"(\d+\.\d+)", str(bank.get("topic") or ""))
    return match.group(1) if match else ""


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--answers", nargs="+", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    keys = dict(key_index(args.answers))
    print("ключей в таблицах:", len(keys))

    banks = sorted(glob.glob("public/content/portals/mc-organic-part1-*.json") +
                   glob.glob("public/content/portals/mc-chem-book-3-*.json"))
    filled = skipped_digit = skipped_no_option = same = 0
    for path in banks:
        bank = json.load(open(path, encoding="utf-8"))
        theme = theme_of(bank)
        if not theme:
            continue
        changed = False
        for question in bank.get("questions") or []:
            if str(question.get("answer") or "").strip():
                continue
            identifier = str(question.get("id") or "")
            number = None
            # id вида «B311-9» — номер задания стоит последним
            parts = re.findall(r"\d+", identifier)
            if parts:
                number = int(parts[-1])
            if number is None:
                continue
            key = keys.get((theme, number))
            if key is None:
                continue
            if re.fullmatch(r"[1-5]", key):
                skipped_digit += 1
                continue
            options = [str(option) for option in question.get("options") or []]
            wanted = norm(key)
            matches = [option for option in options if norm(option) == wanted]
            if not matches:
                matches = [option for option in options if wanted and wanted in norm(option)]
            if len(matches) == 1:
                question["answer"] = matches[0]
                question["answer_source"] = "book2-keytable"
                filled += 1
                changed = True
            else:
                skipped_no_option += 1
        if changed and args.apply:
            json.dump(bank, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    print(f"заполнено проверяемыми ключами: {filled}")
    print(f"пропущено цифровых ключей (нужна проверка порядка вариантов): {skipped_digit}")
    print(f"пропущено без однозначного варианта: {skipped_no_option}")
    if not args.apply:
        print("(режим отчёта: ничего не записано, добавьте --apply)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
