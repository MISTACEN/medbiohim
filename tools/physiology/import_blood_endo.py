"""Импорт банка «Физ.крови-эндМБХ 22.doc» в базу: 42 задания, которых нет.

Источник — методичка ДВГМУ по физиологии крови и эндокринной системы: 263 задания
по крови и 120 по эндокринной системе, с эталонами в таблицах. Проверено на
сверке с базой (252 из 261 по крови, 73 из 80 по эндокринной): ответы читаются
**по столбцам** таблицы, а сами таблицы идут подряд.

Импортируются только задания, которых в базе нет; существующие не трогаем
(их эталоны уже выверены другими проходами). Множественный эталон («1,2,3,4»)
ставится флагами `correct: true` у соответствующих вариантов — движок сам
включает `allow_multiple`.

Запуск: python3.13 tools/physiology/import_blood_endo.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import psycopg

SOURCE = Path("data/physiology/blood-endo-2026-12-11.json")
REPORT = Path(".tmp/phys-blood-endo-import.json")
BLOOD_TEST = "Тестовые задания по физиологии крови"
ENDO_TEST = "ГУМОРАЛЬНАЯ РЕГУЛЯЦИЯ"


def core(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", value)


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def parse_indexes(answer: str) -> list[int]:
    parts = [part.strip() for part in re.split(r"[,;]", answer) if part.strip()]
    out: list[int] = []
    for part in parts:
        if not part.isdigit():
            return []
        out.append(int(part))
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    blood_answers = data["tables"]["column"][0] + data["tables"]["column"][1]
    endo_answers = data["tables"]["column"][2]

    blocks = [
        ("blood", data["blood"], blood_answers, BLOOD_TEST),
        ("endocrine", data["endocrine"], endo_answers, ENDO_TEST),
    ]

    db = env()
    created: list[dict] = []
    skipped = {"уже в базе": 0, "нет ответа": 0, "ответ вне вариантов": 0, "меньше двух вариантов": 0}
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute("""select s.id from public.subjects s where s.slug='physiology'
                           order by (select count(*) from public.questions q where q.subject_id=s.id) desc limit 1""")
            subject_id = cur.fetchone()[0]
            cur.execute("""select t.id, t.title from public.tests t join public.subjects s on s.id=t.subject_id
                           where s.slug='physiology'""")
            tests = {title: tid for tid, title in cur.fetchall()}
            cur.execute("""select q.text from public.questions q join public.subjects s on s.id=q.subject_id
                           where s.slug='physiology'""")
            known = {core(text) for (text,) in cur.fetchall()}

        for block, tasks, answers, test_prefix in blocks:
            test_id = next((tid for title, tid in tests.items() if title.startswith(test_prefix)), None)
            for position, task in enumerate(tasks):
                text = task["text"].strip()
                options = [option.strip() for option in task["options"] if option.strip()]
                if core(text) in known:
                    skipped["уже в базе"] += 1
                    continue
                if len(options) < 2:
                    skipped["меньше двух вариантов"] += 1
                    continue
                if position >= len(answers):
                    skipped["нет ответа"] += 1
                    continue
                indexes = parse_indexes(answers[position])
                if not indexes or any(index < 1 or index > len(options) for index in indexes):
                    skipped["ответ вне вариантов"] += 1
                    continue
                if test_id is None:
                    skipped["нет теста"] = skipped.get("нет теста", 0) + 1
                    continue
                correct = {index - 1 for index in indexes}
                label_list = [
                    {"id": chr(97 + i), "label": option, **({"correct": True} if i in correct else {})}
                    for i, option in enumerate(options)
                ]
                answer_text = options[indexes[0] - 1] if len(indexes) == 1 else " | ".join(options[i - 1] for i in indexes)
                created.append(
                    {
                        "block": block,
                        "num": task["num"],
                        "text": text,
                        "preview": text[:90],
                        "options": label_list,
                        "answer": answer_text,
                        "test_id": test_id,
                        "multi": len(indexes) > 1,
                    }
                )

        if args.apply and created:
            with conn.cursor() as cur:
                for item in created:
                    cur.execute(
                        """insert into public.questions
                             (subject_id, type, text, options, answer, answer_status, source, source_key, is_published)
                           values (%s,'mcq',%s,%s::jsonb,%s,'known','import',%s,true)
                           returning id""",
                        (
                            subject_id,
                            item["text"],
                            json.dumps(item["options"], ensure_ascii=False),
                            item["answer"],
                            f"blood-endo-2022:{item['block']}-{item['num']}",
                        ),
                    )
                    question_id = cur.fetchone()[0]
                    cur.execute(
                        "insert into public.test_questions (test_id, question_id) values (%s,%s)",
                        (item["test_id"], question_id),
                    )
            conn.commit()

        with conn.cursor() as cur:
            cur.execute("""select coalesce(s.slug,'∅'), count(*) filter (where q.answer_status<>'known')
                           from public.questions q left join public.subjects s on s.id=q.subject_id
                           where q.type='mcq' group by 1
                           having count(*) filter (where q.answer_status<>'known')>0 order by 2 desc""")
            left = cur.fetchall()

    REPORT.write_text(json.dumps(created, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print(f"к импорту: {len(created)} (кровь {sum(1 for i in created if i['block']=='blood')}, "
          f"эндокринная {sum(1 for i in created if i['block']=='endocrine')})")
    for reason, count in skipped.items():
        print(f"   {count:4d}  {reason}")
    print(f"{'записано' if args.apply else 'в плане'}: {len(created) if args.apply else 0}")
    print(f"без эталона сейчас: {left}")


if __name__ == "__main__":
    main()
