# -*- coding: utf-8 -*-
"""Импорт «Итогового теста по физиологии желез внутренней секреции» в банк крови.

Источник: public/library/physiology/krov-endokrin.doc (текст уже извлечён в
%TEMP%/phys/txt). Вопросы 1–121 — одиночный/множественный выбор, 122–131 —
задания на соответствие (А/Б); их импортирует отдельный tools/physiology/import_match.py.

Скрипт идемпотентен: банк с тем же названием пересобирается из выбора, а уже
импортированные задания на соответствие сохраняются.
Run: python tools/physiology/import_endokrin.py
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
REPORT = ROOT / "data" / "physiology" / "manuals-2026-11-28" / "endokrin-import.txt"

HEAD_NOISE = re.compile(r"^(\d{1,3}|Физиология.*|Тестовые задания.*|Итоговый тест.*)$")


def clean(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text


def parse_questions(lines: list[str]) -> tuple[list[dict], list[tuple[str, int]]]:
    """Возвращает вопросы и границы подразделов (title, номер первого вопроса)."""
    start = next(i for i, line in enumerate(lines)
                 if line.strip().startswith("Итоговый тест по физиологии желез"))
    end = next(i for i, line in enumerate(lines)
               if line.strip().startswith("Эталоны ответов к тестовым заданиям"))
    questions: list[dict] = []
    headings: list[tuple[str, int]] = []
    current: dict | None = None
    for raw in lines[start + 1:end]:
        line = raw.replace("\t", " ").rstrip()
        if not line.strip():
            continue
        stripped = line.strip()
        if stripped.startswith("Установите соответствие"):
            break  # дальше 122–134 — задания на соответствие (А/Б)
        if HEAD_NOISE.match(stripped) and not line.startswith(" "):
            continue
        num = re.match(r"^(\d{1,3})\.\s*(.*)$", stripped)
        if num and (current is None or int(num.group(1)) == current["number"] + 1):
            current = {"number": int(num.group(1)), "text": clean(num.group(2)), "options": []}
            questions.append(current)
            continue
        opt = re.match(r"^(\d)\)\s*(.*)$", stripped)
        if opt and current is not None and int(opt.group(1)) == len(current["options"]) + 1:
            # в строке бывает два варианта сразу: «5) …     6) …»
            for chunk in re.split(r"\s+(?=\d\)\s)", stripped):
                piece = re.match(r"^(\d)\)\s*(.*)$", chunk)
                if piece and int(piece.group(1)) == len(current["options"]) + 1:
                    current["options"].append(clean(piece.group(2)))
                elif current["options"]:
                    current["options"][-1] = clean(current["options"][-1] + " " + chunk)
            continue
        if current is None:
            if stripped and not stripped.endswith(":") and len(stripped) < 90:
                headings.append((clean(stripped), (questions[-1]["number"] + 1) if questions else 1))
            continue
        target = "options" if current["options"] else "text"
        if target == "options":
            current["options"][-1] = clean(current["options"][-1] + " " + stripped)
        else:
            current["text"] = clean(current["text"] + " " + stripped)
    return questions, headings


def parse_answers(lines: list[str]) -> dict[int, str]:
    answers: dict[int, str] = {}
    begin = [i for i, line in enumerate(lines)
             if line.strip().startswith("по физиологии эндокринной системы")]
    if not begin:
        return answers
    for raw in lines[begin[-1]:]:
        if raw.strip().startswith("Тестовые задания по физико-химическим"):
            break
        for num, value in re.findall(r"(\d{1,3})\.\s*\t?\s*([0-9А-Яа-я,\-\.]+)", raw):
            key = int(num)
            if key in answers:
                continue
            value = value.replace(".", ",").replace(" ", "")
            answers[key] = value
    return answers


def normalise(answer: str) -> str:
    """Порядок номеров сохраняется: в заданиях на последовательность он и есть ответ."""
    parts = [p for p in re.split(r"[,\s]+", answer) if p]
    if any(not p.isdigit() for p in parts):
        return ""  # соответствие А/Б — не поддерживается
    seen: list[str] = []
    for part in parts:
        if str(int(part)) not in seen:
            seen.append(str(int(part)))
    return ",".join(seen)


def main() -> int:
    lines = io.open(SRC, encoding="utf-8-sig", errors="replace").read().replace("\r\n", "\n").split("\n")
    questions, headings = parse_questions(lines)
    answers = parse_answers(lines)
    problems: list[str] = []
    numbers = [q["number"] for q in questions]
    if numbers != list(range(1, max(numbers) + 1)):
        missing = sorted(set(range(1, max(numbers) + 1)) - set(numbers))
        problems.append(f"нумерация не сплошная, пропущены: {missing[:20]}")

    imported: list[dict] = []
    skipped_match: list[int] = []
    for q in questions:
        answer = answers.get(q["number"], "")
        if not answer:
            problems.append(f"№{q['number']}: нет ответа в эталонах")
            continue
        if not normalise(answer):
            skipped_match.append(q["number"])
            continue
        value = normalise(answer)
        if len(q["options"]) < 2:
            problems.append(f"№{q['number']}: вариантов {len(q['options'])}")
            continue
        bad = [p for p in value.split(",") if int(p) > len(q["options"])]
        if bad:
            problems.append(f"№{q['number']}: ответ {value} вне диапазона вариантов ({len(q['options'])})")
            continue
        if not q["text"]:
            problems.append(f"№{q['number']}: пустой текст")
            continue
        imported.append({"number": q["number"], "text": q["text"],
                         "options": q["options"], "answer": value})

    # Подразделы: заголовок + границы по номерам вопросов.
    subsections = []
    for index, (title, first) in enumerate(headings):
        last = (headings[index + 1][1] - 1) if index + 1 < len(headings) else imported[-1]["number"]
        if last >= first and title:
            subsections.append({"title": title, "from": first, "to": last})

    report = [
        f"вопросов найдено: {len(questions)}",
        f"ответов в эталонах: {len(answers)}",
        f"импортировано: {len(imported)}",
        f"пропущено (соответствие А/Б): {skipped_match}",
        f"подразделов: {len(subsections)}",
        "",
        "ПРОБЛЕМЫ:" if problems else "ПРОБЛЕМЫ: нет",
    ] + problems + [
        "",
        "Примеры:",
    ] + [
        "№{number}: {text} | {options} | → {answer}".format(
            number=q["number"], text=q["text"][:90],
            options=" / ".join(o[:28] for o in q["options"]), answer=q["answer"])
        for q in imported[:3] + imported[60:62] + imported[-2:]
    ]
    REPORT.write_text("\n".join(report) + "\n", encoding="utf-8", newline="\n")
    if problems:
        print("ok с проблемами:", len(problems), "->", REPORT)
        return 1

    raw = OUT.read_bytes()
    eol = "\r\n" if b"\r\n" in raw else "\n"
    data = json.loads(raw.decode("utf-8"))
    previous = next((b for b in data.get("banks", []) if b.get("title") == BANK_TITLE), {})
    preserved = [q for q in previous.get("questions", []) if q.get("match")]
    bank = {"title": BANK_TITLE, "subsections": subsections,
            "questions": sorted(imported + preserved, key=lambda q: q["number"])}
    # Соответствия идут после последнего подраздела — расширяем его границу.
    if bank["subsections"] and bank["questions"]:
        bank["subsections"][-1]["to"] = max(bank["subsections"][-1]["to"], bank["questions"][-1]["number"])
    data["banks"] = [b for b in data.get("banks", []) if b.get("title") != BANK_TITLE] + [bank]
    all_questions = [q for b in data["banks"] for q in b["questions"]] + \
                    [q for lesson in data["lessons"] for test in lesson.get("tests", []) for q in test["questions"]]
    data["stats"] = {
        "lessons": len(data["lessons"]),
        "groups": len(data["banks"]) + sum(len(lesson.get("tests", [])) for lesson in data["lessons"]),
        "questions": len(all_questions),
        "answered": sum(1 for q in all_questions if q.get("answer")),
    }
    text = json.dumps(data, ensure_ascii=False, indent=1).replace("\n", eol) + eol
    io.open(OUT, "w", encoding="utf-8", newline="").write(text)
    print("ok: импортировано", len(imported), "->", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
