"""Эталон химии: номер или буква ответа → текст варианта, и чистка «1) » в вариантах.

Почему так: у части строк химии в `options` вписаны подписи прямо из методички —
«1) -Br», «2) -OH»…, а `answer` хранит номер варианта («4»), а не текст. Из-за
этого ответ не находится среди вариантов, вопрос попадает в «без эталона», а на
сайте рядом с вариантом висит лишняя нумерация поверх той, что рисует интерфейс.

Два прохода:
1. ответ-номер (1-based) или ответ-буква (А, Б, В…) → дословный текст варианта;
2. снятие префикса «N) » с подписей вариантов.

Номер без варианта (ответ «4», а подписей меньше четырёх) не трогаем: это
признак другого набора вариантов, а не нашей опечатки.
"""

from __future__ import annotations

import argparse
import collections
import json
import re
import unicodedata
from pathlib import Path

import psycopg

REPORT = Path(".tmp/chem-number-to-label.json")
LETTERS = "АБВГДЕ"
PREFIX = re.compile(r"^\s*\d{1,2}\s*[).]\s*")

# Семьи источников нумеруют варианты по-разному, и это проверено на живых данных:
# `local:*` — 0-based (ответ «3» у норадреналина = фенольный гидроксил, четвёртый
# по счёту; 1-based дал бы метиленовую группу, что химически неверно),
# `dvgmu-orgchem-2016` и `dvgmu-2016-p1` — 1-based (ответ «4» = «-CH₃» в списке
# «-Br, -OH, -NH₂, -CH₃, -CHO»). Для незнакомых семей номер не разворачиваем.
ZERO_BASED = ("local:",)


def core(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", value)


def wording(label: str) -> str:
    return PREFIX.sub("", label or "").strip()


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    stats: collections.Counter[str] = collections.Counter()
    fixes: list[dict] = []
    clean: list[dict] = []

    db = env()
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select q.id, q.source_key, q.options, btrim(coalesce(q.answer,'')), q.answer_status
                   from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.type='mcq'""",
            )
            rows = cur.fetchall()

        for qid, source_key, options, answer, status in rows:
            if not options:
                continue
            raw = [(o.get("label") if isinstance(o, dict) else o) or "" for o in options]
            clean_labels = [wording(label) for label in raw]
            if any(PREFIX.match(label) for label in raw):
                stats["подписи с «N) »"] += 1
                clean.append({"qid": str(qid), "source_key": source_key, "labels": clean_labels})

            if status == "known":
                continue
            text = answer.strip()
            if not text:
                stats["ответа нет"] += 1
                continue
            resolved = None
            if text.isdigit():
                index = int(text)
                if (source_key or "").startswith(ZERO_BASED):
                    stats["номер 0-based → вариант" if 0 <= index < len(clean_labels) and clean_labels[index] else "номер вне вариантов"] += 1
                    if 0 <= index < len(clean_labels) and clean_labels[index]:
                        resolved = clean_labels[index]
                else:
                    if 1 <= index <= len(clean_labels) and clean_labels[index - 1]:
                        resolved = clean_labels[index - 1]
                        stats["номер 1-based → вариант"] += 1
                    else:
                        stats["номер вне вариантов"] += 1
            elif len(text) == 1 and text in LETTERS:
                index = LETTERS.index(text)
                if index < len(clean_labels) and clean_labels[index]:
                    resolved = clean_labels[index]
                    stats["буква → вариант"] += 1
            else:
                hits = [label for label in clean_labels if label and core(label) == core(text)]
                if len(hits) == 1:
                    resolved = hits[0]
                    stats["текст → вариант"] += 1
            if resolved:
                fixes.append({"qid": str(qid), "source_key": source_key, "was": text[:40], "new": resolved[:80]})
            else:
                stats["номер вне вариантов"] += 1

        if args.apply:
            with conn.cursor() as cur:
                for fix in fixes:
                    cur.execute(
                        "update public.questions set answer=%s, answer_status='known' where id=%s",
                        (fix["new"], fix["qid"]),
                    )
                for item in clean:
                    cur.execute(
                        "update public.questions set options=%s::jsonb where id=%s",
                        (
                            json.dumps(
                                [{"id": chr(97 + i), "label": label} for i, label in enumerate(item["labels"])],
                                ensure_ascii=False,
                            ),
                            item["qid"],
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
            cur.execute(
                """select count(*) from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.type='mcq'
                     and q.options::text ~ '"label": "[0-9]{1,2}[).]'""",
            )
            still_prefixed = cur.fetchone()[0]

    REPORT.write_text(json.dumps({"fixes": fixes, "clean": len(clean)}, ensure_ascii=False, indent=1), encoding="utf-8")
    for key, count in sorted(stats.items(), key=lambda x: -x[1]):
        print(f"   {count:5d}  {key}")
    print(f"ответов {'записано' if args.apply else 'в плане'}: {len(fixes)}; подписей к чистке: {len(clean)}")
    print(f"осталось с префиксом «N) »: {still_prefixed}")
    print(f"без эталона сейчас: {left}")


if __name__ == "__main__":
    main()
