# -*- coding: utf-8 -*-
"""Импорт заданий «Установите соответствие» из эндокринного блока методички.

Источник: public/library/physiology/krov-endokrin.doc, текст уже извлечён в
%TEMP%/phys/txt. В конце эндокринного банка напечатаны 10 заданий с левым
столбцом «А/Б» и общими вариантами 1–5, а эталоны к ним записаны буквами
(«А-1, Б-4»). В методичке последнее задание пронумеровано «134» вместо «131» —
нумеруем по эталонам, чтобы номер и ключ совпадали.

Скрипт идемпотентен: ранее импортированные match-задания заменяются.
Run: python tools/physiology/import_match.py
"""
from __future__ import annotations

import io
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "content" / "physiology" / "krov-endokrin.json"
SRC = Path(os.environ.get("TEMP", "/tmp")) / "phys" / "txt" / "src_Физ.крови-эндМБХ_22.txt"
BANK_TITLE = "Итоговый тест по физиологии желез внутренней секреции"
REPORT = ROOT / "data" / "physiology" / "manuals-2026-11-28" / "match-import.txt"


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_blocks(lines: list[str]) -> list[dict]:
    start = next(i for i, line in enumerate(lines) if line.strip().startswith("Установите соответствие"))
    end = next(i for i, line in enumerate(lines) if i > start and line.strip().startswith("Эталоны ответов"))
    blocks: list[dict] = []
    current: dict | None = None
    for raw in lines[start + 1:end]:
        line = raw.rstrip()
        stripped = line.strip()
        if not stripped:
            continue
        number = re.fullmatch(r"(\d{1,3})\.", stripped)
        if number:
            current = {"number": int(number.group(1)), "headers": None, "left": [], "right": []}
            blocks.append(current)
            continue
        if current is None:
            continue
        left = re.match(r"^([А-Я])\.\s*(.*)$", stripped)
        if left:
            body = left.group(2)
            tail = ""
            if "\t" in body:
                body, _, tail = body.partition("\t")
            current["left"].append(clean(body))
            first_option = re.match(r"^1\)\s*(.*)$", clean(tail))
            if first_option:
                current["right"].append(clean(first_option.group(1)))
            continue
        if current["headers"] is None and "\t" in line:
            parts = [clean(part).strip(":").strip() for part in line.split("\t") if part.strip()]
            if len(parts) >= 2:
                current["headers"] = [parts[0], parts[1]]
                continue
        option = re.match(r"^(\d)\)\s*(.*)$", stripped)
        if option:
            value = clean(option.group(2))
            if int(option.group(1)) == len(current["right"]) + 1:
                current["right"].append(value)
            elif current["right"]:
                current["right"][-1] = clean(current["right"][-1] + " " + stripped)
            continue
        if current["right"]:
            current["right"][-1] = clean(current["right"][-1] + " " + stripped)
        elif current["left"]:
            current["left"][-1] = clean(current["left"][-1] + " " + stripped)
    return blocks


def parse_answers(lines: list[str]) -> dict[int, str]:
    """Буквенные ключи соответствий из таблицы эталонов эндокринного блока."""
    begin = [i for i, line in enumerate(lines) if line.strip().startswith("по физиологии эндокринной системы")]
    if not begin:
        return {}
    end = next(i for i, line in enumerate(lines) if i > begin[-1] and line.strip().startswith("Содержание"))
    answers: dict[int, str] = {}
    for raw in lines[begin[-1]:end]:
        for number, value in re.findall(r"(\d{1,3})\.\s*\t\s*([^\t]+)", raw):
            if re.search(r"[А-Я]", value) and int(number) not in answers:
                answers[int(number)] = value.strip()
    return answers


def normalise_match(value: str) -> str:
    """«А-34,Б-5» → «А-3,4; Б-5»: цифры в ключе читаются по одной."""
    pairs = re.findall(r"([А-Я])\s*[-–—:]?\s*([0-9][0-9,\s]*)", value)
    parts = []
    for letter, digits in pairs:
        numbers = sorted({int(digit) for digit in digits if digit.isdigit()})
        if numbers:
            parts.append(f"{letter}-{','.join(str(number) for number in numbers)}")
    return "; ".join(parts)


def main() -> int:
    lines = io.open(SRC, encoding="utf-8-sig", errors="replace").read().replace("\r\n", "\n").split("\n")
    blocks = parse_blocks(lines)
    answers = {number: normalise_match(value) for number, value in parse_answers(lines).items()}
    key_numbers = sorted(number for number, value in answers.items() if value)

    problems: list[str] = []
    if len(blocks) != len(key_numbers):
        problems.append(f"заданий {len(blocks)}, ключей {len(key_numbers)}")
    if len(blocks) != len(key_numbers):
        print("ok с проблемами:", problems[0], "->", REPORT)
        REPORT.write_text("\n".join(problems) + "\n", encoding="utf-8", newline="\n")
        return 1

    imported: list[dict] = []
    renumbered: list[str] = []
    for block, number in zip(blocks, key_numbers):
        answer = answers[number]
        letters = re.findall(r"([А-Я])-([\d,]+)", answer)
        if len(letters) != len(block["left"]):
            problems.append(f"№{number}: букв в ключе {len(letters)}, слева {len(block['left'])}")
        if block["headers"] is None:
            problems.append(f"№{number}: нет заголовков столбцов")
            block["headers"] = ["Пункт", "Вариант"]
        if len(block["right"]) < 2:
            problems.append(f"№{number}: вариантов справа {len(block['right'])}")
        for letter, digits in letters:
            for digit in digits.split(","):
                if not 1 <= int(digit) <= len(block["right"]):
                    problems.append(f"№{number}: {letter}-{digit} вне диапазона вариантов")
        if block["number"] != number:
            renumbered.append(f"в методичке №{block['number']} → эталон №{number}")
        heading = f"{block['headers'][0].lower()} — {block['headers'][1].lower()}"
        imported.append(
            {
                "number": number,
                "text": f"Установите соответствие: {heading}",
                "options": [],
                "answer": answer,
                "match": {
                    "headers": block["headers"],
                    "left": block["left"],
                    "right": block["right"],
                },
            }
        )

    raw = OUT.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    data = json.loads(raw.decode("utf-8"))
    bank = next(bank for bank in data["banks"] if bank.get("title") == BANK_TITLE)
    kept = [question for question in bank["questions"] if not question.get("match")]
    bank["questions"] = sorted(kept + imported, key=lambda question: question["number"])
    if bank.get("subsections"):
        last = bank["subsections"][-1]
        last["to"] = max(last["to"], bank["questions"][-1]["number"])

    all_questions = [q for b in data["banks"] for q in b["questions"]] + [
        q for lesson in data["lessons"] for test in lesson.get("tests", []) for q in test["questions"]
    ]
    data["stats"] = {
        "lessons": len(data["lessons"]),
        "groups": len(data["banks"]) + sum(len(lesson.get("tests", [])) for lesson in data["lessons"]),
        "questions": len(all_questions),
        "answered": sum(1 for q in all_questions if q.get("answer")),
    }

    report = [
        f"заданий найдено: {len(blocks)}",
        f"ключей в эталонах: {len(key_numbers)} ({key_numbers[0]}–{key_numbers[-1]})",
        f"импортировано: {len(imported)}",
        "перенумеровано: " + ("; ".join(renumbered) if renumbered else "нет"),
        "",
        "ПРОБЛЕМЫ:" if problems else "ПРОБЛЕМЫ: нет",
    ] + problems + ["", "Примеры:"] + [
        "№{number}: {text} | слева: {left} | справа: {right} | → {answer}".format(
            number=question["number"],
            text=question["text"],
            left=" / ".join(item[:32] for item in question["match"]["left"]),
            right=" / ".join(item[:28] for item in question["match"]["right"]),
            answer=question["answer"],
        )
        for question in imported[:2] + imported[-2:]
    ]
    REPORT.write_text("\n".join(report) + "\n", encoding="utf-8", newline="\n")
    if problems:
        print("ok с проблемами:", len(problems), "->", REPORT)
        return 1

    io.open(OUT, "w", encoding="utf-8", newline="").write(
        json.dumps(data, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    )
    print("ok: импортировано", len(imported), "->", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
