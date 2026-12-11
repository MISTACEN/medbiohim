"""Возвращает химии эталон из методички docx: два правила сопоставления.

1. **Префикс.** В базе текст задания часто обрезан («Механизм реакции
   азосочетания»), а в методичке он продолжается («…: 1) SE 2) SN…»). Ищем
   задание, текст которого начинается с текста из базы; префикс должен быть
   уникальным и не короче 12 знаков.
2. **Нечёткое совпадение.** Текст совпал на ≥ 0.95 и наборы вариантов
   пересекаются на ≥ 60 %.

В обоих случаях записываем ответ, только если он есть среди вариантов вопроса
(дословно). Иначе — в отчёт: значит сопоставление попало на похожее задание с
другой формулировкой, и подставлять его ответ нельзя.
"""

from __future__ import annotations

import argparse
import collections
import difflib
import json
import re
import unicodedata
from pathlib import Path

import psycopg

SOURCE = Path("data/chemistry/orgchem-docx-2026-12-11.json")
REPORT = Path(".tmp/chem-docx-prefix.json")
MIN_PREFIX = 12
TEXT_CUTOFF = 0.95
OPTION_OVERLAP = 0.60


def core(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", value)


def labels(options) -> list[str]:
    out: list[str] = []
    for option in options or []:
        label = option.get("label") if isinstance(option, dict) else option
        out.append((label or "").strip())
    return out


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def load_tasks() -> list[dict]:
    raw = json.loads(SOURCE.read_text(encoding="utf-8"))
    tasks: list[dict] = []
    for theme, items in raw.items():
        for num, item in items.items():
            if not item["options"] or not item["answer"]:
                continue
            tasks.append({"theme": theme, "num": num, **item, "key": core(item["text"])})
    return tasks


def answer_in_options(answer: str, options: list[str]) -> str | None:
    target = core(answer)
    if not target:
        return None
    for option in options:
        if core(option) == target:
            return option
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    tasks = load_tasks()
    keys = [task["key"] for task in tasks]
    stats: collections.Counter[str] = collections.Counter()
    fixes: list[dict] = []
    misses: list[dict] = []

    db = env()
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select q.id, q.source_key, q.text, q.options, btrim(coalesce(q.answer,'')),
                          q.answer_status, coalesce(s.slug,'∅')
                   from public.questions q left join public.subjects s on s.id=q.subject_id
                   where q.type='mcq' and coalesce(s.slug,'')='chemistry_organic_physical'
                     and q.answer_status<>'known'""",
            )
            rows = cur.fetchall()

        for qid, source_key, text, options, answer, status, _slug in rows:
            current = labels(options)
            base = core(text)
            task = None
            how = None
            if len(base) >= MIN_PREFIX:
                candidates = [t for t in tasks if t["key"].startswith(base)]
                if len(candidates) == 1:
                    task, how = candidates[0], "префикс"
                elif len(candidates) > 1:
                    stats["префикс неоднозначен"] += 1
                    continue
            if task is None:
                best = difflib.get_close_matches(base, keys, n=1, cutoff=TEXT_CUTOFF)
                if not best:
                    stats["сопоставления нет"] += 1
                    continue
                candidate = tasks[keys.index(best[0])]
                union = {core(v) for v in current} | {core(v) for v in candidate["options"]}
                overlap = len({core(v) for v in current} & {core(v) for v in candidate["options"]}) / max(1, len(union))
                if overlap < OPTION_OVERLAP:
                    stats["текст похож, варианты нет"] += 1
                    continue
                task, how = candidate, "нечёткое"

            resolved = answer_in_options(task["answer"], current)
            if not resolved:
                stats["ответ не среди вариантов"] += 1
                misses.append(
                    {
                        "qid": str(qid),
                        "source_key": source_key,
                        "text": (text or "")[:80],
                        "how": how,
                        "theme": task["theme"],
                        "num": task["num"],
                        "answer": task["answer"][:60],
                    }
                )
                continue
            stats[f"исправить ({how})"] += 1
            fixes.append(
                {
                    "qid": str(qid),
                    "source_key": source_key,
                    "text": (text or "")[:80],
                    "how": how,
                    "theme": task["theme"],
                    "num": task["num"],
                    "was": answer[:50],
                    "new": resolved[:80],
                }
            )

        if args.apply and fixes:
            with conn.cursor() as cur:
                for fix in fixes:
                    cur.execute(
                        "update public.questions set answer=%s, answer_status='known' where id=%s",
                        (fix["new"], fix["qid"]),
                    )
            conn.commit()

        with conn.cursor() as cur:
            cur.execute(
                """select coalesce(s.slug,'∅'), count(*) filter (where q.answer_status<>'known')
                   from public.questions q left join public.subjects s on s.id=q.subject_id
                   where q.type='mcq' group by 1
                   having count(*) filter (where q.answer_status<>'known')>0 order by 2 desc""",
            )
            left = cur.fetchall()

    REPORT.write_text(json.dumps({"fixes": fixes, "misses": misses}, ensure_ascii=False, indent=1), encoding="utf-8")
    for key, count in sorted(stats.items(), key=lambda x: -x[1]):
        print(f"   {count:5d}  {key}")
    print(f"правок {'записано' if args.apply else 'в плане'}: {len(fixes)}")
    print(f"без эталона сейчас: {left}")


if __name__ == "__main__":
    main()
