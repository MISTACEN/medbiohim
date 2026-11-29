# -*- coding: utf-8 -*-
"""Догрузка хвоста банка «сердце и сосуды» (вопросы 252–314 и пропуски 199, 211).

Источник: public/library/physiology/serdce-sosudistaya.doc (текст в %TEMP%/phys/txt).
На сайте банк обрывается на 251, хотя в методичке 314 заданий с эталонами.
Скрипт добавляет только отсутствующие номера, остальные не трогает.
Run: python tools/physiology/import_sss_tail.py
"""
from __future__ import annotations

import io
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "content" / "physiology" / "serdce-sosudistaya.json"
SRC = Path(os.environ.get("TEMP", "/tmp")) / "phys" / "txt" / "src_Физиол._с.-с._с._для_МБХ_22.txt"
REPORT = ROOT / "data" / "physiology" / "manuals-2026-11-28" / "sss-tail-import.txt"

QUESTION = re.compile(r"^(\d{1,3})\.\s*(.*)$")
OPTION = re.compile(r"^(\d)\)\s*(.*)$")

# Номера, которые переносить нельзя, и причина.
SKIP = {
    199: "в методичке потерян вариант 2 (в тексте только 1, 3, 4) — нужен бумажный оригинал",
    311: "дословный дубль вопроса №60 того же банка",
}


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("\xad", "")).strip()


def norm_number(value: str) -> str:
    parts = [p for p in re.split(r"[,\s]+", value.strip().rstrip(".")) if p]
    if not parts or any(not p.isdigit() for p in parts):
        return ""
    seen: list[str] = []
    for part in parts:
        if str(int(part)) not in seen:
            seen.append(str(int(part)))
    return ",".join(seen)


def parse_questions(lines: list[str], start: int, end: int) -> list[dict]:
    questions: list[dict] = []
    current: dict | None = None
    for raw in lines[start:end]:
        line = raw.replace("\t", " ").rstrip()
        stripped = line.strip()
        if not stripped:
            continue
        num = QUESTION.match(stripped)
        if num:
            value = int(num.group(1))
            # Опечатка вёрстки: «352» вместо «252» (сотня лишняя).
            if current is not None and value - 100 == current["number"] + 1:
                value -= 100
            follows = current is None or value in (current["number"] + 1, current["number"] + 2)
            if follows:
                current = {"number": value, "text": clean(num.group(2)), "options": []}
                questions.append(current)
                continue
        if current is None:
            continue
        opt = OPTION.match(stripped)
        if opt and int(opt.group(1)) == len(current["options"]) + 1:
            for chunk in re.split(r"\s+(?=\d\)\s)", stripped):
                piece = OPTION.match(chunk)
                if piece and int(piece.group(1)) == len(current["options"]) + 1:
                    current["options"].append(clean(piece.group(2)))
                elif current["options"]:
                    current["options"][-1] = clean(current["options"][-1] + " " + chunk)
            continue
        if current["options"]:
            current["options"][-1] = clean(current["options"][-1] + " " + stripped)
        else:
            current["text"] = clean(current["text"] + " " + stripped)
    return questions


def parse_answers(lines: list[str], start: int) -> dict[int, str]:
    answers: dict[int, str] = {}
    for raw in lines[start:]:
        for num, value in re.findall(r"(\d{1,3})\s*\t\s*([0-9][0-9,\. ]*)", raw):
            key = int(num)
            value = norm_number(value)
            if value and key not in answers:
                answers[key] = value
    return answers


def main() -> int:
    lines = io.open(SRC, encoding="utf-8-sig", errors="replace").read().replace("\r\n", "\n").split("\n")
    start = next(i for i, line in enumerate(lines)
                 if re.match(r"^\s*1\.\s+", line) and i + 1 < len(lines) and re.match(r"^\s*1\)", lines[i + 1]))
    end = next(i for i, line in enumerate(lines)
               if i > start and line.strip().startswith("Эталоны ответов на тестовые задания"))
    questions = parse_questions(lines, start, end)
    answers = parse_answers(lines, end)

    raw = OUT.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    data = json.loads(raw.decode("utf-8"))
    group = next(test for lesson in data["lessons"] for test in lesson.get("tests", [])
                 if test.get("questions"))
    have = {question["number"] for question in group["questions"]}
    texts = {re.sub(r"[^а-яa-z0-9]+", "", q["text"].lower()) for q in group["questions"]}

    added: list[dict] = []
    problems: list[str] = []
    skipped: list[str] = []
    for question in questions:
        if question["number"] in have:
            continue
        if question["number"] in SKIP:
            skipped.append(f"№{question['number']}: {SKIP[question['number']]}")
            continue
        answer = answers.get(question["number"], "")
        if not answer:
            problems.append(f"№{question['number']}: нет эталона")
            continue
        if len(question["options"]) < 2:
            problems.append(f"№{question['number']}: вариантов {len(question['options'])}")
            continue
        if any(int(part) > len(question["options"]) for part in answer.split(",")):
            problems.append(f"№{question['number']}: ответ {answer} вне {len(question['options'])} вариантов")
            continue
        key = re.sub(r"[^а-яa-z0-9]+", "", question["text"].lower())
        if key in texts or not question["text"]:
            problems.append(f"№{question['number']}: дубль или пустой текст")
            continue
        added.append({"number": question["number"], "text": question["text"],
                      "options": question["options"], "answer": answer})

    report = [
        f"вопросов в методичке: {len(questions)} ({questions[0]['number']}–{questions[-1]['number']})",
        f"эталонов прочитано: {len(answers)}",
        f"было на сайте: {len(group['questions'])}",
        f"добавлено: {len(added)}",
        f"пропуски в методичке: "
        f"{[n for n in range(1, questions[-1]['number'] + 1) if n not in {q['number'] for q in questions}]}",
        "",
        "Пропущено осознанно:" if skipped else "Пропущено осознанно: нет",
    ] + skipped + (["", "ПРОБЛЕМЫ:"] + problems if problems else ["", "ПРОБЛЕМЫ: нет"])
    REPORT.write_text("\n".join(report) + "\n", encoding="utf-8", newline="\n")
    if problems:
        print("ok с проблемами:", len(problems), "->", REPORT)
        return 1

    group["questions"] = sorted(group["questions"] + added, key=lambda item: item["number"])
    all_questions = [q for bank in data["banks"] for q in bank["questions"]] + \
                    [q for lesson in data["lessons"] for test in lesson.get("tests", []) for q in test["questions"]]
    data["stats"] = {
        "lessons": len(data["lessons"]),
        "groups": len(data["banks"]) + sum(len(lesson.get("tests", [])) for lesson in data["lessons"]),
        "questions": len(all_questions),
        "answered": sum(1 for q in all_questions if q.get("answer")),
    }
    io.open(OUT, "w", encoding="utf-8", newline="").write(
        json.dumps(data, ensure_ascii=False, indent=1).replace("\n", eol) + eol)
    print("ok: добавлено", len(added), "->", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
