"""Чинит химию по методичке из docx: только те строки, у которых эталона нет.

Правило, проверенное на живых данных: сопоставление по одному тексту опасно —
в методичке десятки заданий с одинаковым началом («Название родоначальной
структуры в соединении…») и разными формулами на картинке. Поэтому требуем
совпадения текста ≥ 0.95 **и** перекрытия вариантов ≥ 60 %; и даже тогда правим
только «сломанный» ответ (пусто, голый номер, текст вне вариантов). Текстовые
расхождения с ключом идут в отчёт: в ключе есть опечатки (задание 3.10 №44 про
магнийорганические соединения, «Вагнер» вместо Гриньяра).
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
REPORT = Path(".tmp/chem-docx-fixes.json")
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
            if "рисунк" in item["text"].lower():
                continue
            tasks.append({"theme": theme, "num": num, **item, "key": core(item["text"])})
    return tasks


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    tasks = load_tasks()
    keys = [task["key"] for task in tasks]
    stats: collections.Counter[str] = collections.Counter()
    fixes: list[dict] = []
    conflicts: list[dict] = []

    db = env()
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select q.id, q.source_key, q.text, q.options, btrim(coalesce(q.answer,'')), q.answer_status
                   from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.type='mcq'""",
            )
            rows = cur.fetchall()

        for qid, source_key, text, options, answer, status in rows:
            current = labels(options)
            best = difflib.get_close_matches(core(text), keys, n=1, cutoff=TEXT_CUTOFF)
            if not best:
                stats["текст не совпал"] += 1
                continue
            task = tasks[keys.index(best[0])]
            union = {core(v) for v in current} | {core(v) for v in task["options"]}
            overlap = len({core(v) for v in current} & {core(v) for v in task["options"]}) / max(1, len(union))
            if overlap < OPTION_OVERLAP:
                stats["варианты разошлись"] += 1
                continue
            broken = not answer.strip() or answer.strip().isdigit() or not any(core(v) == core(answer) for v in current)
            if not broken:
                if core(answer) != core(task["answer"]):
                    stats["текстовый конфликт (в отчёт)"] += 1
                    conflicts.append(
                        {
                            "qid": str(qid),
                            "source_key": source_key,
                            "text": (text or "")[:90],
                            "db": answer[:60],
                            "key": task["answer"][:60],
                        }
                    )
                else:
                    stats["уже верно"] += 1
                continue
            stats["исправить"] += 1
            fixes.append(
                {
                    "qid": str(qid),
                    "source_key": source_key,
                    "text": (text or "")[:90],
                    "theme": task["theme"],
                    "num": task["num"],
                    "was_answer": answer[:60],
                    "new_answer": task["answer"][:80],
                    "options": task["options"],
                }
            )

        if args.apply and fixes:
            with conn.cursor() as cur:
                for fix in fixes:
                    cur.execute(
                        "update public.questions set answer=%s, answer_status='known' where id=%s",
                        (fix["new_answer"], fix["qid"]),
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

    REPORT.write_text(json.dumps({"fixes": fixes, "conflicts": conflicts}, ensure_ascii=False, indent=1), encoding="utf-8")
    for key, count in sorted(stats.items(), key=lambda x: -x[1]):
        print(f"   {count:5d}  {key}")
    print(f"правок {'записано' if args.apply else 'в плане'}: {len(fixes)}")
    print(f"без эталона сейчас: {left}")


if __name__ == "__main__":
    main()
