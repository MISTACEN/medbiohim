"""Привязывает вопросы химии, которые остались вне банков.

У 1 050 вопросов есть эталон, но они не входят ни в один тест — значит, студент
их не видит: банк собирает вопросы через `test_questions`. Вопросы пришли из
разных источников (методичка, сборник ДВГМУ, архив), но у каждого в `source_key`
зашита тема, а банки названы «Оргхимия: X.Y».

Скрипт раскладывает по банкам всё, у чего тема определяется однозначно, и
публикует вопрос. Нераспознанные остаются в отчёте — угадывать банк нельзя.

Запуск: python3.13 tools/chem/attach_orphans.py [--apply]
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]

# source_key → тема (X.Y) либо прямой банк по названию
MANUAL_BANKS = {
    "manual:chemistry-alcohols-phenols-ethers": "Спирты. Фенолы. Простые эфиры — полный тест",
}


def theme_from_key(source_key: str) -> str | None:
    key = source_key or ""
    for pattern in (
        r"chem-part1-t(\d+)_(\d+)-q\d+",
        r"dvgmu-2016-p1-(\d+)\.(\d+):\d+",
        r"dvgmu-orgchem-\d+:(\d+)\.(\d+)-\d+",
        r"local:t-orgchem-(\d+)\.(\d+)-q\d+",
        r"local:(\d+)\.(\d+)-\d+",
    ):
        match = re.search(pattern, key)
        if match:
            return f"{match.group(1)}.{match.group(2)}"
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    with psycopg.connect(env["DB_URL"], options="-c statement_timeout=600000") as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """select t.id, t.title from public.tests t join public.subjects s on s.id=t.subject_id
                   where s.slug='chemistry_organic_physical' and t.is_published"""
            )
            banks: list[tuple[str, str]] = cursor.fetchall()

            by_theme: dict[str, str] = {}
            for bank_id, title in banks:
                match = re.search(r"Оргхимия:\s*(\d+\.\d+)", title)
                if match:
                    by_theme.setdefault(match.group(1), bank_id)
            by_title = {title: bank_id for bank_id, title in banks}

            cursor.execute(
                """select q.id, q.source_key, q.type, q.text
                   from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.answer_status='known'
                     and not exists (select 1 from public.test_questions tq where tq.question_id=q.id)"""
            )
            orphans = cursor.fetchall()

        # В банке уже могут стоять те же задания из другого источника — дубли
        # не добавляем, иначе «3.4» распухнет вдвое одинаковыми вопросами.
        def norm(text: str) -> str:
            return re.sub(r"[^а-яa-z0-9]+", "", (text or "").lower())

        existing: dict[str, set[str]] = {}
        with connection.cursor() as texts_cursor:
            for bank_id, _title in banks:
                texts_cursor.execute(
                    """select q.text from public.test_questions tq
                       join public.questions q on q.id=tq.question_id where tq.test_id=%s""",
                    (bank_id,),
                )
                existing[bank_id] = {norm(row[0]) for row in texts_cursor.fetchall()}

        plan: dict[str, list[str]] = {}
        unmatched: list[str] = []
        for question_id, source_key, _type, question_text in orphans:
            bank_id = None
            for prefix, title in MANUAL_BANKS.items():
                if (source_key or "").startswith(prefix):
                    bank_id = by_title.get(title)
                    break
            if not bank_id:
                theme = theme_from_key(source_key or "")
                if theme:
                    bank_id = by_theme.get(theme)
            if not bank_id:
                unmatched.append(source_key or "—")
                continue
            fingerprint = norm(question_text)
            if fingerprint in existing.get(bank_id, set()):
                continue
            existing.setdefault(bank_id, set()).add(fingerprint)
            plan.setdefault(bank_id, []).append(question_id)

        total = sum(len(ids) for ids in plan.values())
        print(f"сирот: {len(orphans)}; разложено по банкам: {total}; без темы: {len(unmatched)}")
        for bank_id, ids in sorted(plan.items(), key=lambda item: -len(item[1])):
            title = next(title for bid, title in banks if bid == bank_id)
            print(f"  {len(ids):>4}  {title[:52]}")
        if unmatched:
            print("  примеры нераспознанных:", unmatched[:6])

        if not args.apply:
            print("сухой прогон")
            return

        with connection.cursor() as cursor:
            for bank_id, ids in plan.items():
                cursor.execute(
                    "select coalesce(max(order_index), 0) from public.test_questions where test_id=%s",
                    (bank_id,),
                )
                start = cursor.fetchone()[0]
                for offset, question_id in enumerate(ids, start=1):
                    cursor.execute(
                        """insert into public.test_questions (test_id, question_id, order_index)
                           values (%s, %s, %s) on conflict do nothing""",
                        (bank_id, question_id, start + offset),
                    )
                cursor.execute(
                    "update public.questions set is_published=true where id = any(%s)",
                    (ids,),
                )
        connection.commit()
    print(f"привязано: {total}")


if __name__ == "__main__":
    main()
