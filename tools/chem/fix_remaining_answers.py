"""Достраивает эталоны там, где ответ записан текстом, но не сматчился с вариантами.

Два класса, которые движок не берёт сам:

* **Порядок** — ответ вида «дифениламин → анилин → диметиламин»: для вопроса с
  тремя вариантами это перестановка «231». Движок ждёт именно цифры.
* **Перечень** — ответ вида «реакции S_E … | взаимодействует с HJ …»: верные
  варианты помечаются `correct: true`, как у обычного множественного выбора.

Запуск: python3.13 tools/chem/fix_remaining_answers.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]


def norm(value: str) -> str:
    text = unicodedata.normalize("NFKC", str(value or ""))
    text = text.replace("ё", "е").replace("Ё", "Е")
    text = re.sub(r"[\s\u00a0]+", " ", text)
    return text.strip(" .;,«»\"'()").lower()


def option_labels(options: list) -> list[str]:
    labels: list[str] = []
    for option in options or []:
        if isinstance(option, dict):
            labels.append(str(option.get("label") or option.get("text") or option.get("value") or ""))
        else:
            labels.append(str(option))
    return labels


def sequence_answer(answer: str, labels: list[str]) -> str | None:
    parts = [part for part in re.split(r"\s*(?:→|->|—>|⇒)\s*", answer) if part.strip()]
    if len(parts) < 2 or len(parts) != len(labels):
        return None
    normalised = [norm(label) for label in labels]
    order: list[int] = []
    for part in parts:
        target = norm(part)
        match = next((i for i, label in enumerate(normalised) if label == target), None)
        if match is None:
            match = next((i for i, label in enumerate(normalised) if label.startswith(target) or target.startswith(label)), None)
        if match is None or match in order:
            return None
        order.append(match)
    if sorted(order) != list(range(len(labels))):
        return None
    return "".join(str(index + 1) for index in order)


def multi_answer(answer: str, labels: list[str]) -> list[int] | None:
    parts = [part for part in re.split(r"\s*\|\s*", answer) if part.strip()]
    if len(parts) < 2:
        return None
    normalised = [norm(label) for label in labels]
    picked: list[int] = []
    for part in parts:
        target = norm(part)
        match = next((i for i, label in enumerate(normalised) if label == target), None)
        if match is None:
            match = next((i for i, label in enumerate(normalised) if target and (target in label or label in target)), None)
        if match is None or match in picked:
            return None
        picked.append(match)
    return picked


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    changelog: list[dict] = []
    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(
            """select q.id, q.text, q.answer, q.options
               from public.questions q join public.subjects s on s.id=q.subject_id
               where q.type='mcq' and q.answer_status<>'known' and q.answer is not null
                 and q.answer<>''"""
        )
        for question_id, text, answer, options in cursor.fetchall():
            labels = option_labels(options if isinstance(options, list) else [])
            if len(labels) < 2:
                continue
            sequence = sequence_answer(answer, labels)
            if sequence:
                changelog.append({"kind": "sequence", "text": text[:80], "was": answer, "now": sequence})
                if args.apply:
                    cursor.execute(
                        "update public.questions set answer=%s, answer_status='known' where id=%s",
                        (sequence, question_id),
                    )
                continue
            picked = multi_answer(answer, labels)
            if picked:
                patched = []
                for index, option in enumerate(options):
                    item = dict(option) if isinstance(option, dict) else {"label": option}
                    if index in picked:
                        item["correct"] = True
                    else:
                        item.pop("correct", None)
                    patched.append(item)
                changelog.append({"kind": "multi", "text": text[:80], "now": [labels[i] for i in picked]})
                if args.apply:
                    cursor.execute(
                        "update public.questions set options=%s::jsonb, answer_status='known' where id=%s",
                        (json.dumps(patched, ensure_ascii=False), question_id),
                    )
        if args.apply:
            connection.commit()

    print(f"разобрано: {len(changelog)}")
    for entry in changelog:
        if entry["kind"] == "sequence":
            print(f"  порядок : {entry['was'][:56]!r} → {entry['now']}")
        else:
            print(f"  перечень: {entry['text'][:58]!r} → {len(entry['now'])} вариантов")
    if not args.apply:
        print("сухой прогон: запустите с --apply")


if __name__ == "__main__":
    main()
