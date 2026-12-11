#!/usr/bin/env python3.13
"""Вопросы с несколькими верными вариантами: превратить перечень номеров в выбор.

Ситуация: в базе ответ записан строкой «Верный ответ: 1345)» — это номера
верных вариантов, но движок таких строк не понимает и вопрос исключён из зачёта.

Движок умеет множественный выбор сам: если в `options` у нескольких вариантов
стоит `correct: true`, `normalizeQuestion` выставляет `allow_multiple` и
грейдер сравнивает наборы. Значит перечень номеров можно развернуть без новой
схемы — только в JSON вариантов.

    python3.13 tools/physiology/fix_multi_answer.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SUBJECTS = ("physiology", "chemistry_organic_physical", "histology", "biology")
PATTERN = re.compile(r"(?:верный|правильный)\s*ответ\s*:?\s*([\d\s,;]+)\)?", re.I)
DIGITS = re.compile(r"\d")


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


def main() -> int:
    ap = argparse.ArgumentParser(description="Несколько верных вариантов: номера → флаги correct")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    env = load_env()
    stats: Counter[str] = Counter()
    plan: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select s.slug, q.id, q.text, q.options, btrim(coalesce(q.answer, ''))
            from public.questions q join public.subjects s on s.id = q.subject_id
            where q.type = 'mcq' and q.answer_status <> 'known' and s.slug = any(%s)
        """, (list(SUBJECTS),))
        for slug, qid, text, options, answer in cur.fetchall():
            m = PATTERN.search(answer)
            if not m:
                # Второй класс: ответ — перечень значений, и все они есть среди
                # вариантов (гистология: «полное, равномерное, синхронное»).
                labels = [(o.get("label", "") if isinstance(o, dict) else str(o)) or "" for o in options or []]
                parts = [part.strip() for part in re.split(r"[,;]", answer) if part.strip()]
                found = []
                for part in parts:
                    hit = [index for index, label in enumerate(labels, start=1) if core(label) == core(part)]
                    if len(hit) != 1:
                        found = []
                        break
                    found.append(hit[0])
                if len(found) >= 2:
                    indices = sorted(set(found))
                else:
                    stats[f"{slug}: не похоже на перечень"] += 1
                    continue
            else:
                indices = sorted({int(d) for d in DIGITS.findall(m.group(1))})
            labels = [(o.get("label", "") if isinstance(o, dict) else str(o)) or "" for o in options or []]
            if len(indices) < 2:
                stats[f"{slug}: один номер — не этот проход"] += 1
                continue
            if any(index < 1 or index > len(labels) for index in indices):
                stats[f"{slug}: номер вне вариантов"] += 1
                continue
            new_options = []
            for position, label in enumerate(labels, start=1):
                item = options[position - 1] if isinstance(options[position - 1], dict) else {}
                new_options.append({
                    "key": item.get("key") or item.get("id") or str(position),
                    "label": label,
                    "correct": position in indices,
                })
            chosen = [labels[index - 1] for index in indices]
            plan.append({"id": str(qid), "slug": slug, "text": (text or "")[:70],
                         "options": new_options, "answer": ", ".join(chosen)})
            stats[f"{slug}: развернуть в множественный выбор"] += 1

        if args.apply:
            for entry in plan:
                cur.execute("""update public.questions set options = %s::jsonb, answer = %s,
                               answer_status = 'known' where id = %s""",
                            (json.dumps(entry["options"], ensure_ascii=False), entry["answer"], entry["id"]))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: {len(plan)}")
    for k, v in stats.most_common():
        print(f"  {v:4d}  {k}")
    for entry in plan[:3]:
        print(f"  {entry['slug']} «{entry['text'][:44]}» → {entry['answer'][:60]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
