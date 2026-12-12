"""Достраивает вопросы химии с ответом-набором цифр («235», «2»).

Для трёх вопросов ключ методички — набор верных вариантов, а не порядок. Варианты
в базе пришли обрезанными или без флагов, поэтому движок их не принимал.

Скрипт берёт варианты из текста темы и ставит `correct: true` тем, чьи номера
перечислены в ключе. Если вариантов в блоке меньше, чем требует ключ (страница
рвётся), вопрос пропускается — угадывать нельзя.

Запуск: python3.13 tools/chem/fix_multiselect_by_keys.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
BLOCKS = ROOT / ".tmp/orgchem-blocks.json"
THEMES = {"3.8", "3.9"}


def load_blocks() -> list[dict]:
    return json.loads(BLOCKS.read_text(encoding="utf-8"))


def keys_by_theme(blocks: list[dict]) -> dict[str, dict[int, str]]:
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


def options_by_theme(blocks: list[dict]) -> dict[str, dict[int, list[str]]]:
    options: dict[str, dict[int, list[str]]] = {}
    theme: str | None = None
    number: int | None = None
    collected: list[str] = []

    def flush() -> None:
        if theme and number is not None and len(collected) >= 2:
            options.setdefault(theme, {})[number] = list(collected)

    for block in blocks:
        if block.get("k") != "p":
            continue
        text = block.get("t", "").strip()
        header = re.match(r"Тема\s+([\d.]+)", text)
        if header:
            flush()
            theme = header.group(1).rstrip(".")
            number, collected = None, []
            continue
        if not theme or theme not in THEMES:
            continue
        if text.startswith("Варианты к заданию"):
            continue
        task = re.match(r"^(\d{1,3})\.\s", text)
        if task:
            flush()
            number = int(task.group(1))
            collected = []
            continue
        option = re.match(r"^\d\)\s*(.+)$", text)
        if option and number is not None:
            collected.append(option.group(1).strip())
    flush()
    return options


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    blocks = load_blocks()
    keys = keys_by_theme(blocks)
    options = options_by_theme(blocks)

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
                 and q.type='mcq' and q.source_key like 'methodichka:%'"""
        )
        rows = cursor.fetchall()

    for question_id, text, source_key in rows:
        match = re.match(r"^methodichka:([\d.]+):(\d+)$", source_key or "")
        if not match:
            continue
        theme, number = match.group(1).rstrip("."), int(match.group(2))
        answer = keys.get(theme, {}).get(number)
        variants = options.get(theme, {}).get(number)
        if not answer or not variants or not answer.isdigit():
            continue
        picked = [int(digit) for digit in answer]
        if max(picked) > len(variants):
            print(f"  пропуск [{theme}:{number}] ключ {answer}, вариантов в блоке {len(variants)}")
            continue
        plan.append(
            {
                "id": question_id,
                "theme": theme,
                "number": number,
                "text": text[:56],
                "options": variants,
                "picked": picked,
                "answer": answer,
            }
        )

    print(f"готово к записи: {len(plan)}")
    for entry in plan:
        labels = [entry["options"][index - 1] for index in entry["picked"]]
        print(f"  [{entry['theme']}:{entry['number']}] {entry['text']}")
        print(f"      верные: {labels}")

    if not args.apply:
        print("сухой прогон")
        return

    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        for entry in plan:
            payload = []
            for index, label in enumerate(entry["options"], start=1):
                item = {"key": str(index), "label": label}
                if index in entry["picked"]:
                    item["correct"] = True
                payload.append(item)
            text_answer = " | ".join(entry["options"][index - 1] for index in entry["picked"])
            cursor.execute(
                """update public.questions set options=%s::jsonb, answer=%s, answer_status='known'
                   where id=%s""",
                (json.dumps(payload, ensure_ascii=False), text_answer, entry["id"]),
            )
        connection.commit()
    print(f"записано: {len(plan)}")


if __name__ == "__main__":
    main()
