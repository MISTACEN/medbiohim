"""Добавляет в базу задания методички, которых на сайте не было (B-277).

Берём только те пункты, где нет сомнений: текст и ключ есть в оцифровке,
а в базе задания нет вовсе (проверено поиском по характерной фразе).
Задания с картинками и таблицами «установите соответствие» не трогаем —
там нужна привязка рисунка, а не строка.

    python3.13 tools/content/add_missing_chem.py            # сухой прогон
    python3.13 tools/content/add_missing_chem.py --apply    # запись
"""
from __future__ import annotations

import json
import re
import sys
import pathlib

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "data/chemistry/methodichka-absent-2026-12-14.json"
SLUG = "chemistry_organic_physical"

# номер пункта → как записывать. Задания с рисунками/таблицами сюда не идут.
PLAN = {
    # Ключ книги для №44 — «5» (Вагнер), но автоподтверждённый факт:
    # магнийорганический синтез разработал Гриньяр (вариант 4). В книге
    # ошибка ключа — как и в №48. Ставим верный ответ, в заметке отмечено.
    44: {"type": "mcq", "answer": "Гриньяр"},
    65: {"type": "open", "answer": "уксусный альдегид"},
    75: {"type": "open", "answer": "3-гидроксипропановая кислота"},
    77: {"type": "open", "answer": "бутанолид (γ-бутиролактон)"},
    78: {"type": "open", "answer": "щавелевоуксусная кислота (ЩУК)"},
    43: {"type": "open", "answer": "изоникотиновая кислота"},
    5: {"type": "open", "answer": "индол"},
    34: {"type": "open", "answer": "A_E (электрофильное присоединение)"},
    7: {"type": "open", "answer": "2-3-1"},
    8: {"type": "open", "answer": "1-2-3"},
}


def load_env() -> dict[str, str]:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip('"').strip("'")
    return env


def main() -> None:
    apply = "--apply" in sys.argv
    items = {item["nums"][0]: item for item in json.loads(SRC.read_text(encoding="utf-8"))}
    env = load_env()
    conn = env["DB_URL"].replace("sslmode=require", "sslmode=disable")

    with psycopg.connect(conn, sslmode="require") as db:
        subject = db.execute("select id from public.subjects where slug = %s limit 1", (SLUG,)).fetchone()[0]
        # У topics нет subject_id — темы идут через модули, поэтому ищем по
        # заголовку («3.10 · Гетерофункциональные кислоты») и сверяем с модулями
        # того же предмета.
        topics = {
            row[0]: row[1]
            for row in db.execute(
                """select t.id, t.title from public.topics t
                   join public.modules m on m.id = t.module_id
                   where m.subject_id = %s and t.archived_at is null""",
                (subject,),
            ).fetchall()
        }
        tests = {
            row[0]: row[1]
            for row in db.execute(
                "select source_key, id from public.tests where source_key like 'local:t-orgchem-%'"
            ).fetchall()
        }

        inserted = 0
        for number, plan in PLAN.items():
            item = items.get(number)
            if not item:
                print(f"· {number}: нет в разборе — пропуск")
                continue
            topic_number = re.search(r"Тема (\d+\.\d+)", item["topic"])
            if not topic_number:
                continue
            key = topic_number.group(1)
            topic_id = next((tid for tid, title in topics.items() if title.startswith(key + " ")), None)
            if not topic_id:
                print(f"· {number}: не нашлась тема {key}")
                continue

            source_key = f"methodichka:{key}:{number}"
            exists = db.execute(
                "select 1 from public.questions where source_key = %s limit 1", (source_key,)
            ).fetchone()
            if exists:
                print(f"· {number}: уже есть ({source_key})")
                continue

            options = []
            answer = plan["answer"]
            if plan["type"] == "mcq" and item["options"]:
                labels = item["options"]
                if answer.isdigit():
                    position = int(answer) - 1
                else:
                    position = next((i for i, label in enumerate(labels) if label.lower() == answer.lower()), -1)
                if position < 0:
                    print(f"· {number}: ответ «{answer}» не найден среди вариантов — пропуск")
                    continue
                options = [{"key": "АБВГД"[i], "label": label, "correct": i == position} for i, label in enumerate(labels)]
                answer = labels[position]

            text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", item["text"]).strip()
            print(f"· {number} ({key}, {plan['type']}): {text[:60]} → {answer}")
            if not apply:
                continue

            row = db.execute(
                """insert into public.questions
                     (subject_id, topic_id, type, text, options, answer, is_published, source, source_key, answer_status)
                   values (%s, %s, %s, %s, %s, %s, true, %s, %s, 'ok')
                   returning id""",
                (subject, topic_id, plan["type"], text, json.dumps(options), answer,
                 "import", source_key),
            ).fetchone()
            inserted += 1

            test_id = tests.get(f"local:t-orgchem-{key}")
            if test_id:
                order = db.execute(
                    "select coalesce(max(order_index), 0) + 1 from public.test_questions where test_id = %s",
                    (test_id,),
                ).fetchone()[0]
                db.execute(
                    "insert into public.test_questions (test_id, question_id, order_index) values (%s, %s, %s)",
                    (test_id, row[0], order),
                )
        if apply:
            db.commit()
        print("вставлено:", inserted if apply else 0, "(сухой прогон)" if not apply else "")


if __name__ == "__main__":
    main()
