#!/usr/bin/env python3.13
"""Соответствия второй методички: левая и правая колонки как в книге.

Формат файла `docs/methodichki/metodichka-2-uprazhneniya/testovye-zadaniya.md`
отличается от первой части: не markdown-таблица, а два списка под заголовками:

    **1-2. Установите соответствие.**

    Вещества:
    1. CH₃COCH₃
    2. CH₃COOCH₃

    Класс органических соединений:
    А) сложный эфир
    Б) простой эфир
    В) ...

Ключа ответов в файле нет — правильные значения уже лежат в базе, их не трогаем.
Скрипт добавляет к вопросу **полную правую колонку**, чтобы у студента был выбор
из всех пунктов книги, а не только из верных.

    python3.13 tools/chem/parse_match_part2.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "methodichki" / "metodichka-2-uprazhneniya" / "testovye-zadaniya.md"
OUT = ROOT / "data" / "chemistry" / "matching-part2-2026-12-11.json"

TASK_RE = re.compile(r"^\*\*(\d+)(?:-(\d+))?\.\s*Установите соответствие\.?\*\*", re.I)
LEFT_RE = re.compile(r"^(\d+)\.\s*(.+)$")
RIGHT_RE = re.compile(r"^([А-Я])\s*[).]\s*(.+)$")


def core(value: str) -> str:
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", v)


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def parse() -> list[dict]:
    lines = SRC.read_text(encoding="utf-8").splitlines()
    tasks: list[dict] = []
    index = 0
    while index < len(lines):
        m = TASK_RE.match(lines[index].strip())
        if not m:
            index += 1
            continue
        num = int(m.group(1))
        index += 1
        left: list[str] = []
        right: list[str] = []
        headers: list[str] = []
        current = None  # "left" | "right"
        while index < len(lines):
            line = lines[index].strip()
            index += 1
            if not line:
                continue
            if TASK_RE.match(line) or line.startswith("## "):
                # Строка уже прочитана: отступаем, иначе следующий заголовок
                # «съедался» и разбиралось только каждое второе задание.
                index -= 1
                break
            lm = LEFT_RE.match(line)
            rm = RIGHT_RE.match(line)
            if lm and not rm:
                current = "left"
                left.append(lm.group(2).strip())
                continue
            if rm:
                current = "right"
                right.append(f"{rm.group(1)}) {rm.group(2).strip()}")
                continue
            if line.endswith(":") and current is None:
                headers.append(line[:-1].strip())
            elif line.endswith(":") and current == "left" and not right:
                headers.append(line[:-1].strip())
        if len(left) >= 1 and len(right) >= 2:
            tasks.append({"num": num, "left": left, "right": right, "headers": headers})
    return tasks


def main() -> int:
    ap = argparse.ArgumentParser(description="Соответствия второй методички")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    tasks = parse()
    print(f"заданий-соответствий во второй методичке: {len(tasks)}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tasks, ensure_ascii=False, indent=1), encoding="utf-8")

    env = load_env()
    stats: Counter[str] = Counter()
    plan: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, q.text, q.options, q.answer
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'chemistry_organic_physical' and q.type = 'matching'
        """)
        rows = cur.fetchall()

        by_left: dict[tuple, list] = defaultdict(list)
        for qid, text, options, answer in rows:
            labels = tuple(core((o.get("label") if isinstance(o, dict) else o) or "") for o in options or [])
            if labels:
                by_left[labels].append((str(qid), text, options, answer))

        for task in tasks:
            key = tuple(core(l) for l in task["left"])
            hits = by_left.get(key, [])
            if not hits:
                stats["нет строки с такими левыми вариантами"] += 1
                continue
            if len(hits) > 1:
                stats["несколько строк — пропущено"] += 1
                continue
            qid, text, options, answer = hits[0]
            answer_parts = [part.strip() for part in str(answer or "").split("|") if part.strip()]
            right_labels = [re.sub(r"^[А-Я]\s*[).]\s*", "", r).strip() for r in task["right"]]
            missing = [part for part in answer_parts if core(part) not in {core(r) for r in right_labels}]
            if missing:
                stats["эталон не входит в правую колонку"] += 1
                continue
            new_options = ([{"key": str(i + 1), "label": label, "side": "left"} for i, label in enumerate(task["left"])]
                           + [{"key": chr(0x410 + i), "label": label, "side": "right"} for i, label in enumerate(right_labels)])
            header = " → ".join(task["headers"][:2]) if len(task["headers"]) >= 2 else ""
            new_text = "Установите соответствие" + (f": {header}" if header else ".")
            plan.append({"id": qid, "num": task["num"], "text": new_text, "options": new_options})
            stats["добавить правую колонку"] += 1

        if args.apply:
            for entry in plan:
                cur.execute("update public.questions set text = %s, options = %s::jsonb where id = %s",
                            (entry["text"], json.dumps(entry["options"], ensure_ascii=False), entry["id"]))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: {len(plan)}")
    for k, v in stats.most_common():
        print(f"  {v:4d}  {k}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
