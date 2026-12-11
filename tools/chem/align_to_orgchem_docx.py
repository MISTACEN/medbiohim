"""Сверка базы химии с методичкой из docx: вопрос, варианты и ответ один в один.

Числа в ключе методички нумеруют варианты внутри задания, но номера заданий
повторяются (в теме несколько подразделов, нумерация начинается заново), поэтому
сопоставлять по «тема + номер» нельзя — так и получались 82 «номер вне вариантов».
Надёжный якорь — текст задания: находим ближайшее по нормализованному тексту
задание методички и берём оттуда варианты и ответ.

Правила:
- совпадение текста ≥ 0.90 и ответ в ключе развёрнут → переписываем варианты и
  ответ (это и есть «один в один»);
- у задания методички варианты-рисунки («Варианты 1–5 — рисунки») не трогаем:
  сверить варианты нечем;
- если текст в базе длиннее/короче — всё равно сверяем, но требуем, чтобы число
  вариантов совпало.

Запуск: --apply для записи, без флага — сухой прогон.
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
REPORT = Path(".tmp/chem-docx-align.json")
CUTOFF = 0.90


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
            if not item.get("options") or not item.get("answer"):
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
    print(f"заданий методички с вариантами и ответом: {len(tasks)}")

    db = env()
    stats: dict[str, int] = collections.Counter()
    fixes: list[dict] = []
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
            match = difflib.get_close_matches(core(text), keys, n=1, cutoff=CUTOFF)
            if not match:
                stats["нет похожего задания"] += 1
                continue
            task = tasks[keys.index(match[0])]
            if len(task["options"]) != len(current):
                stats["число вариантов расходится"] += 1
                continue
            same_options = [core(a) for a in task["options"]] == [core(a) for a in current]
            same_answer = core(answer) == core(task["answer"])
            if same_options and same_answer:
                stats["уже один в один"] += 1
                continue
            stats["переписать"] += 1
            fixes.append(
                {
                    "qid": str(qid),
                    "source_key": source_key,
                    "text": (text or "")[:90],
                    "theme": task["theme"],
                    "num": task["num"],
                    "was_options": current,
                    "new_options": task["options"],
                    "was_answer": answer[:60],
                    "new_answer": task["answer"][:60],
                    "was_status": status,
                }
            )

        if args.apply and fixes:
            with conn.cursor() as cur:
                for fix in fixes:
                    cur.execute(
                        """update public.questions
                           set options = %s::jsonb, answer = %s, answer_status = 'known'
                           where id = %s""",
                        (
                            json.dumps(
                                [{"id": chr(97 + i), "label": label} for i, label in enumerate(fix["new_options"])],
                                ensure_ascii=False,
                            ),
                            fix["new_answer"],
                            fix["qid"],
                        ),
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

    REPORT.write_text(json.dumps(fixes, ensure_ascii=False, indent=1), encoding="utf-8")
    for key, count in sorted(stats.items(), key=lambda x: -x[1]):
        print(f"   {count:5d}  {key}")
    print(f"записано: {len(fixes) if args.apply else 0}" if args.apply else f"правок в плане: {len(fixes)}")
    print(f"без эталона сейчас: {left}")


if __name__ == "__main__":
    main()
