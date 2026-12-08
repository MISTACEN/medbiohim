"""Заполнение ответов в банках 1.x по набранным страницам книги 2.

Ключ берём только там, где он совпал и по тексту вопроса, и по вариантам:
- числовой ключ (1–5) должен указывать на вариант, чей текст совпадает с книжным;
- словесный ключ («протонов», «оксониевые») должен быть одним из вариантов банка.
Иначе ответ не пишем — пусть остаётся пустым, чем неверным.
"""
from __future__ import annotations

import argparse
import json
import re


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    return re.sub(r"[^a-zа-я0-9]+", " ", value).strip()


def tokens(text: str) -> set[str]:
    return {word for word in norm(text).split() if len(word) >= 5}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--typed", required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--threshold", type=float, default=0.7)
    args = parser.parse_args()

    book = json.load(open(args.typed, encoding="utf-8"))
    parsed = [q for theme in book["themes"] for q in theme["questions"] if "см. таблицу" not in q["answer"]]

    import glob
    banks = sorted(glob.glob("public/content/portals/mc-organic-part1-*.json"))
    total_filled = 0
    for path in banks:
        data = json.load(open(path, encoding="utf-8"))
        filled = []
        for question in data.get("questions") or []:
            if str(question.get("answer") or "").strip():
                continue
            qt = tokens(question.get("text", ""))
            if not qt:
                continue
            best, best_score = None, 0.0
            for candidate in parsed:
                bt = tokens(candidate["text"])
                if not bt:
                    continue
                score = len(qt & bt) / len(qt)
                if score > best_score:
                    best, best_score = candidate, score
            if not best or best_score < args.threshold:
                continue
            key = str(best["answer"]).strip()
            options = [str(item) for item in question.get("options") or []]
            resolved = None
            if re.fullmatch(r"[1-5]", key):
                index = int(key) - 1
                if 0 <= index < len(options):
                    book_option = best["options"][index] if index < len(best["options"]) else ""
                    if options[index] and norm(options[index]) == norm(book_option):
                        resolved = options[index]
            else:
                key_norm = norm(key)
                for option in options:
                    if option and (norm(option) == key_norm or key_norm in norm(option)):
                        resolved = option
                        break
            if resolved:
                question["answer"] = resolved
                question["answer_source"] = "book2-typed"
                filled.append((question.get("id"), round(best_score, 2)))
        if filled:
            total_filled += len(filled)
            data["count"] = len(data.get("questions") or [])
            if args.apply:
                json.dump(data, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"{path.split('/')[-1][:52]:52} заполнено {len(filled):3}  примеры: {filled[:3]}")
    print(f"\nвсего заполнено: {total_filled}{'' if args.apply else '  (отчёт: ничего не записано)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
