#!/usr/bin/env python3.13
"""Разбор оцифрованной методички по органической химии: задания + официальные ответы.

Источник истины — `docs/methodichki/metodichka-1-zadaniya/`:
* `tema-*.md` — задания по темам (нумерация `**1.**`, `**3-4.**` для соответствий);
* `otvety.md` — ответы кафедры, таблицы «№ п/п | ответы», по три пары в строке.

Результат: `data/chemistry/methodichka-2026-12-11.json` — по каждой теме список
заданий с разобранным ответом там, где он однозначен:

* номер варианта (1..5) → текст варианта;
* буква (А..Д) → значение из таблицы соответствия (по порядку строк);
* текст (название соединения) → остаётся как есть, это открытый ответ.

Скрипт ничего не выдумывает: если ответ не сходится с заданием (номер вне
диапазона вариантов, буквы нет в таблице), задание попадает в `unresolved`
с причиной, а не получает придуманный ответ.

    python3.13 tools/chem/parse_methodichka.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "methodichki" / "metodichka-1-zadaniya"
OUT = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"

THEME_RE = re.compile(r"^###\s+Тема\s+([0-9]+\.[0-9]+)\.\s*(.+)$")
TASK_RE = re.compile(r"^\*\*([0-9]+)(?:-([0-9]+))?\.\*\*\s*(.*)$")
OPTION_RE = re.compile(r"^\s*([0-9])\)\s*(.+)$")
LETTERS = "АБВГД"


def norm(text: str) -> str:
    s = (text or "").lower().replace("ё", "е")
    return re.sub(r"[^\wа-я]+", "", s)


def parse_answers() -> dict[str, dict[int, str]]:
    """{тема: {номер: ответ}} из otvety.md."""
    answers: dict[str, dict[int, str]] = {}
    theme = None
    for line in (SRC / "otvety.md").read_text(encoding="utf-8").splitlines():
        m = THEME_RE.match(line.strip())
        if m:
            theme = m.group(1)
            answers.setdefault(theme, {})
            continue
        if theme is None or not line.strip().startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        # Таблицы бывают и на 6 колонок (3 пары), и на 4 (2 пары).
        if len(cells) < 4 or cells[0] in ("№ п/п", "---") or set(cells[0]) <= {"-", " "}:
            continue
        for i in range(0, len(cells) - 1, 2):
            num, ans = cells[i], cells[i + 1]
            if not num.isdigit() or not ans:
                continue
            answers[theme].setdefault(int(num), ans)
    return answers


def parse_task_file(path: Path) -> tuple[str, list[dict]]:
    """(тема, задания) из tema-*.md."""
    text = path.read_text(encoding="utf-8")
    theme_match = (re.match(r"#\s*Тема\s+([0-9]+\.[0-9]+)\.", text)
                   or re.search(r"^##\s*Тема\s+([0-9]+\.[0-9]+)\.", text, re.M))
    theme = theme_match.group(1) if theme_match else path.stem
    if not re.fullmatch(r"[0-9]+\.[0-9]+", theme):
        # Имя файла — надёжный источник: tema-3-1.md → 3.1
        fm = re.match(r"tema-([0-9]+)-([0-9]+)$", path.stem)
        if fm:
            theme = f"{fm.group(1)}.{fm.group(2)}"
        elif path.stem.startswith("razdel-2"):
            theme = "2.1"
    lines = text.splitlines()
    tasks: list[dict] = []
    current: dict | None = None
    i = 0
    while i < len(lines):
        line = lines[i]
        tm = TASK_RE.match(line.strip())
        if tm:
            if current:
                tasks.append(current)
            first, second, rest = tm.group(1), tm.group(2), tm.group(3).strip()
            current = {
                "num": int(first),
                "num_to": int(second) if second else None,
                "text": rest,
                "options": [],
                "pairs": [],
                "kind": "mcq",
            }
            i += 1
            continue
        if current:
            om = OPTION_RE.match(line)
            if om:
                current["options"].append({"index": int(om.group(1)), "label": om.group(2).strip()})
                i += 1
                continue
            if line.strip().startswith("|"):
                # строки таблицы соответствия: «| 1. ... | А. ... |»
                cells = [c.strip() for c in line.strip().strip("|").split("|")]
                if cells and not cells[0].startswith("---") and "Оксо" not in cells[0]:
                    left = re.sub(r"^[0-9]+\.\s*", "", cells[0])
                    right = re.sub(r"^[А-Д]\.\s*", "", cells[1]) if len(cells) > 1 else ""
                    if left or right:
                        current["pairs"].append({"left": left, "right": right})
                    current["kind"] = "match"
        i += 1
    if current:
        tasks.append(current)
    return theme, tasks


def resolve(task: dict, answer: str) -> tuple[str | None, str]:
    """Возвращает (ответ в терминах задания | None, вид разбора)."""
    ans = (answer or "").strip()
    if not ans:
        return None, "нет ответа"
    if task["kind"] == "match":
        # «312» — соответствие по номерам строк: 1-й левый → 3-я строка и т.д.
        if re.fullmatch(r"[1-9]{2,}", ans):
            rows = [p["right"] for p in task["pairs"] if p["right"]]
            picked = []
            for digit in ans:
                idx = int(digit) - 1
                if idx >= len(rows):
                    return None, f"последовательность {ans} вне таблицы ({len(rows)} строк)"
                picked.append(rows[idx])
            if picked:
                return " | ".join(picked), "последовательность → значения"
        # Один номер при соответствии — это номер строки таблицы (1-based).
        if re.fullmatch(r"[1-9]", ans):
            rows = [p["right"] for p in task["pairs"] if p["right"]]
            idx = int(ans) - 1
            if idx < len(rows):
                return rows[idx], "номер строки → значение"
            return None, f"номер строки {ans} вне таблицы ({len(rows)})"
        if ans in LETTERS:
            idx = LETTERS.index(ans)
            rows = [p["right"] for p in task["pairs"] if p["right"]]
            if idx < len(rows):
                return rows[idx], "буква → значение"
            return None, f"буква {ans} вне таблицы ({len(rows)} строк)"
        return ans, "текст как есть"
    if ans in LETTERS:
        # Буква при НУМЕРОВАННЫХ вариантах: в книге ответы печатают как А–Д, но
        # варианты в заданиях пронумерованы 1–5. Считать «Б = 2-й вариант» —
        # догадка, а не факт, поэтому такой ответ не разворачиваем.
        return None, f"буква {ans} при нумерованных вариантах"
    if ans.isdigit():
        num = int(ans)
        by_index = {o["index"]: o["label"] for o in task["options"]}
        if num in by_index:
            return by_index[num], "номер → вариант"
        if 1 <= num <= len(task["options"]):
            return task["options"][num - 1]["label"], "номер по порядку → вариант"
        return None, f"номер {num} вне вариантов ({len(task['options'])})"
    return ans, "текст как есть"


def main() -> int:
    answers = parse_answers()
    result: dict[str, dict] = {}
    unresolved: list[dict] = []
    resolved = raw_count = 0

    # Тема 2.1 живёт не в tema-*.md, а в отдельном файле раздела — ответы к ней
    # в otvety.md есть, значит задания тоже нужно разобрать.
    files = sorted(SRC.glob("tema-*.md")) + [SRC / "razdel-2-metody-analiza.md"]
    for path in [f for f in files if f.exists()]:
        theme, tasks = parse_task_file(path)
        theme_answers = answers.get(theme, {})
        items = []
        for task in tasks:
            entry = {
                "num": task["num"],
                "num_to": task["num_to"],
                "kind": task["kind"],
                "text": task["text"],
                "options": task["options"],
                "pairs": task["pairs"],
            }
            answer_raw = theme_answers.get(task["num"])
            if answer_raw is None:
                items.append(entry)
                continue
            raw_count += 1
            entry["answer_raw"] = answer_raw
            value, how = resolve(task, answer_raw)
            if value is None:
                entry["unresolved"] = how
                unresolved.append({"theme": theme, "num": task["num"], "answer": answer_raw, "why": how})
            else:
                entry["answer"] = value
                entry["answer_how"] = how
                resolved += 1
            items.append(entry)
        result[theme] = {
            "file": path.name,
            "tasks": len(items),
            "with_answer": sum(1 for i in items if i.get("answer")),
            "items": items,
        }

    summary = {
        "themes": len(result),
        "tasks": sum(v["tasks"] for v in result.values()),
        "answers_in_file": raw_count,
        "resolved": resolved,
        "unresolved": len(unresolved),
        "per_theme": {k: {"tasks": v["tasks"], "with_answer": v["with_answer"]} for k, v in result.items()},
        "unresolved_samples": unresolved[:40],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"summary": summary, "themes": result}, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"тем: {summary['themes']} | заданий: {summary['tasks']} | ответов в файле: {summary['answers_in_file']}")
    print(f"разобрано: {resolved} | не разобрано: {len(unresolved)}")
    for theme, info in summary["per_theme"].items():
        print(f"  тема {theme:5s} заданий {info['tasks']:3d} | с ответом {info['with_answer']:3d}")
    for u in unresolved[:8]:
        print(f"  ! тема {u['theme']} №{u['num']}: «{u['answer']}» — {u['why']}")
    print(f"файл: {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
