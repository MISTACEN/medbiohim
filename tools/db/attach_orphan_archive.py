"""Собирает вопросы-сироты в банк «архив» по предмету.

У части вопросов есть эталон, но они не входят ни в один тест — студент их не
видит, потому что банк строится из `test_questions`. У гистологии, биологии и
физиологии тема почти нигде не зашита в `source_key`, раскладывать по темам
нельзя, поэтому такие вопросы собираются в отдельный банк предмета с честным
названием «архив вопросов»: он не выдаёт себя за тематический.

Дубли отсекаются по тексту: если такой вопрос уже стоит в любом банке предмета,
он пропускается.

Запуск: python3.13 tools/db/attach_orphan_archive.py [--apply]
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]

TITLES = {
    "histology": "Гистология — архив вопросов",
    "biology": "Биология — архив вопросов",
    "physiology": "Физиология — архив вопросов",
    "chemistry_organic_physical": "Оргхимия — архив вопросов",
    "anatomy": "Анатомия — архив вопросов",
}


def norm(text: str) -> str:
    return re.sub(r"[^а-яa-z0-9]+", "", (text or "").lower())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    report: list[tuple[str, int, int]] = []
    with psycopg.connect(env["DB_URL"], options="-c statement_timeout=900000") as connection:
        with connection.cursor() as cursor:
            for slug, title in TITLES.items():
                cursor.execute("select id from public.subjects where slug=%s", (slug,))
                row = cursor.fetchone()
                if not row:
                    continue
                subject_id = row[0]

                cursor.execute(
                    """select q.id, q.text
                       from public.questions q
                       where q.subject_id=%s and q.answer_status='known'
                         and jsonb_array_length(coalesce(q.options,'[]'::jsonb)) >= 2
                         and not exists (select 1 from public.test_questions tq where tq.question_id=q.id)""",
                    (subject_id,),
                )
                orphans = cursor.fetchall()
                if not orphans:
                    continue

                cursor.execute(
                    """select q.text from public.test_questions tq
                       join public.questions q on q.id=tq.question_id
                       join public.tests t on t.id=tq.test_id
                       where t.subject_id=%s""",
                    (subject_id,),
                )
                seen = {norm(r[0]) for r in cursor.fetchall()}

                picked = [(qid, text) for qid, text in orphans if norm(text) not in seen]
                for _, text in picked:
                    seen.add(norm(text))
                report.append((slug, len(orphans), len(picked)))
                print(f"{slug:26} сирот {len(orphans):>4} → в архив {len(picked):>4}")
                if not args.apply or not picked:
                    continue

                cursor.execute(
                    "select id from public.tests where subject_id=%s and title=%s",
                    (subject_id, title),
                )
                existing = cursor.fetchone()
                if existing:
                    bank_id = existing[0]
                else:
                    cursor.execute(
                        """insert into public.tests (subject_id, title, is_published, source_key, teacher_visible)
                           values (%s, %s, true, %s, false) returning id""",
                        (subject_id, title, f"orphans:{slug}"),
                    )
                    bank_id = cursor.fetchone()[0]

                cursor.execute(
                    "select coalesce(max(order_index), 0) from public.test_questions where test_id=%s",
                    (bank_id,),
                )
                start = cursor.fetchone()[0]
                for offset, (question_id, _) in enumerate(picked, start=1):
                    cursor.execute(
                        """insert into public.test_questions (test_id, question_id, order_index)
                           values (%s, %s, %s) on conflict do nothing""",
                        (bank_id, question_id, start + offset),
                    )
                cursor.execute(
                    "update public.questions set is_published=true where id = any(%s)",
                    ([qid for qid, _ in picked],),
                )
                # коммит после каждого предмета: соединение с Supabase рвётся на
                # длинных выборках, и весь прогон теряется
                if args.apply:
                    connection.commit()
    if not args.apply:
        print("сухой прогон")
    else:
        print("готово:", report)


if __name__ == "__main__":
    main()
