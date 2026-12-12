"""Достраивает вопросы химии по ключам из самой методички.

У девяти вопросов эталон пришёл из текста задания, а варианты — от соседнего
вопроса: при импорте строки съехали. При этом в методичке есть и текст задания,
и варианты, и таблица «ОТВЕТЫ» с номером и верным ответом («21 → 123»).

Скрипт собирает из `.tmp/orgchem-blocks.json` три вещи — текст задания, его
варианты и ответ из ключа — и записывает их в вопрос, помечая эталон известным.
Текст тоже берётся из источника: в базе он иногда от другой темы.

Запуск: python3.13 tools/chem/fix_by_key_tables.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
BLOCKS = ROOT / ".tmp/orgchem-blocks.json"

THEMES = {"1.4", "3.3", "3.6", "3.8", "3.9"}


def load_blocks() -> list[dict]:
    return json.loads(BLOCKS.read_text(encoding="utf-8"))


def build_keys(blocks: list[dict]) -> dict[str, dict[int, str]]:
    """Таблицы «ОТВЕТЫ»: тема → {номер задания: ответ}."""
    keys: dict[str, dict[int, str]] = {}
    theme: str | None = None
    for block in blocks:
        if block.get("k") == "p":
            match = re.match(r"Тема\s+([\d.]+)", block.get("t", ""))
            if match:
                theme = match.group(1).rstrip(".")
        elif block.get("k") == "tbl" and theme:
            table: dict[int, str] = {}
            for row in block.get("rows", []):
                for index in range(0, len(row) - 1, 2):
                    number = row[index].strip()
                    if number.isdigit():
                        table[int(number)] = row[index + 1].strip()
            if len(table) > 3:
                keys.setdefault(theme, {}).update(table)
            # тему НЕ сбрасываем: таблица ключей может продолжаться на следующей
            # странице отдельной таблицей, иначе хвост (№65+) теряется
    return keys


def build_tasks(blocks: list[dict]) -> dict[str, dict[int, dict]]:
    """Задания: тема → {номер: {"text": ..., "options": [...]}}."""
    tasks: dict[str, dict[int, dict]] = {}
    theme: str | None = None
    number: int | None = None
    question_text = ""
    options: list[str] = []

    def flush() -> None:
        if theme and number is not None and len(options) >= 2:
            tasks.setdefault(theme, {})[number] = {"text": question_text, "options": list(options)}

    for block in blocks:
        if block.get("k") != "p":
            continue
        text = block.get("t", "").strip()
        header = re.match(r"Тема\s+([\d.]+)", text)
        if header:
            flush()
            theme = header.group(1).rstrip(".")
            number, options, question_text = None, [], ""
            continue
        if not theme or theme not in THEMES:
            continue
        task = re.match(r"^(\d{1,3})\.\s+(\S.*)$", text)
        if task:
            flush()
            number = int(task.group(1))
            question_text = task.group(2).strip()
            options = []
            continue
        option = re.match(r"^\d\)\s*(.+)$", text)
        if option and number is not None:
            options.append(option.group(1).strip())
    flush()
    return tasks


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    blocks = load_blocks()
    keys = build_keys(blocks)
    tasks = build_tasks(blocks)

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    plan: list[dict] = []
    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(
            """select q.id, q.text, q.source_key
               from public.questions q join public.subjects s on s.id=q.subject_id
               where s.slug='chemistry_organic_physical' and q.answer_status<>'known'
                 and q.type='mcq'"""
        )
        rows = cursor.fetchall()

    for question_id, text, source_key in rows:
        match = re.search(r"t(\d+)_(\d+)-q(\d+)$", source_key or "")
        if match:
            theme, number = f"{match.group(1)}.{match.group(2)}", int(match.group(3))
        else:
            alt = re.match(r"^methodichka:([\d.]+):(\d+)$", source_key or "")
            if not alt:
                continue
            theme, number = alt.group(1).rstrip("."), int(alt.group(2))
        answer = keys.get(theme, {}).get(number)
        task = tasks.get(theme, {}).get(number)
        # Берём только ответы-порядки: длина ключа совпадает с числом вариантов,
        # и все цифры укладываются в диапазон. Ключи вида «345» — множественный
        # выбор, для него вариантов в блоке не хватает (страницы рвутся).
        if not answer or not task:
            continue
        if not answer.isdigit() or len(answer) != len(task["options"]):
            continue
        if any(int(digit) < 1 or int(digit) > len(task["options"]) for digit in answer):
            continue
        if len(set(answer)) != len(answer):
            continue
        plan.append(
            {
                "id": question_id,
                "was": text[:56],
                "theme": theme,
                "number": number,
                "text": task["text"],
                "options": task["options"],
                "answer": answer,
            }
        )

    print(f"готово к записи: {len(plan)}")
    for entry in plan:
        print(f"  [{entry['theme']}] №{entry['number']} {entry['text'][:56]}")
        print(f"      варианты: {entry['options']}")
        print(f"      ключ: {entry['answer']}")

    if not args.apply:
        print("сухой прогон")
        return
    if not plan:
        print("нечего писать")
        return

    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        for entry in plan:
            payload = [{"key": str(index + 1), "label": label} for index, label in enumerate(entry["options"])]
            cursor.execute(
                """update public.questions set text=%s, options=%s::jsonb, answer=%s,
                     answer_status='known' where id=%s""",
                (entry["text"], json.dumps(payload, ensure_ascii=False), entry["answer"], entry["id"]),
            )
        connection.commit()
    print(f"записано: {len(plan)}")


if __name__ == "__main__":
    main()
