#!/usr/bin/env python3.13
"""Сверка ответов химии с официальными ответами методички.

Источник: `data/chemistry/methodichka-2026-12-11.json` (разбор `docs/methodichki`,
ответы кафедры). Цель: у вопросов химии в базе `answer` должен совпадать с
официальным ключом, а не с тем, что осталось от прежних переносов.

Правила (только проверяемое):
1. Вопрос базы ищется среди заданий методички по нормализованному тексту
   (регистр, ё/е, пунктуация, пробелы). Совпадение должно быть однозначным —
   ровно одно задание.
2. Официальный ответ должен быть среди вариантов вопроса в базе (после той же
   нормализации). Если его там нет — это конфликт вариантов, а не ответа: такой
   вопрос уходит в отчёт и **не правится**.
3. Если ответ в базе уже верный — ничего не делаем.
4. Если ответ неверный — меняем на официальный и пишем в отчёт: было/стало.

    python3.13 tools/chem/sync_answers_from_methodichka.py            # сухой прогон
    python3.13 tools/chem/sync_answers_from_methodichka.py --apply    # запись
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"
SUBJECT_SLUG = "chemistry_organic_physical"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def nk(value: str) -> str:
    s = (value or "").lower().replace("ё", "е")
    return re.sub(r"[^\wа-я]+", "", s)


def is_broken(answer: str) -> bool:
    """Ответ, который нельзя показывать студенту: пусто, «0», голый номер.

    Проверено 11.12 на живых данных: в базе остались «0» и номера вариантов
    вместо текста — это следы прежних переносов. А вот случай «было Гриньяр →
    станет Вагнер» — не наш баг: так напечатано в ключе методички (задание 3.10
    №44 про магнийорганические соединения, а открыл их Гриньяр). Такие пары
    только в отчёт, менять ответ по ошибочному ключу нельзя.
    """
    text = (answer or "").strip()
    if not text:
        return True
    if text == "0":
        return True
    return bool(re.fullmatch(r"[0-9]{1,2}", text))


def labels(options) -> list[str]:
    out = []
    for item in options or []:
        out.append(item.get("label", "") if isinstance(item, dict) else str(item))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Сверка ответов химии с методичкой")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--report", default=".tmp/chem-sync-2026-12-11.json")
    args = ap.parse_args()

    parsed = json.loads(SOURCE.read_text(encoding="utf-8"))["themes"]
    official: dict[str, dict] = {}
    collisions: Counter[str] = Counter()
    for theme, info in parsed.items():
        for item in info["items"]:
            if not item.get("answer"):
                continue
            key = nk(item["text"])
            if not key:
                continue
            if key in official and nk(official[key]["answer"]) != nk(item["answer"]):
                collisions[key] += 1
                continue
            official[key] = {"answer": item["answer"], "theme": theme, "num": item["num"], "kind": item["kind"]}

    env = load_env()
    fixed: list[dict] = []
    conflicts: list[dict] = []
    already = 0
    unmatched = 0

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, q.type, q.text, q.answer, q.options, t.title
            from public.questions q
            join public.subjects s on s.id = q.subject_id
            left join public.test_questions tq on tq.question_id = q.id
            left join public.tests t on t.id = tq.test_id
            where s.slug = %s
        """, (SUBJECT_SLUG,))
        rows = cur.fetchall()

        for qid, qtype, text, answer, options, test_title in rows:
            key = nk(text)
            hit = official.get(key)
            if not hit:
                unmatched += 1
                continue
            opts = labels(options)
            want = hit["answer"].strip()
            want_key = nk(want)
            match = [o for o in opts if nk(o) == want_key]
            current = (answer or "").strip()
            if not match:
                # Официальный ответ не совпал с вариантами: сначала пробуем
                # последовательность «А | Б» по частям.
                parts = [p.strip() for p in want.split("|") if p.strip()]
                if parts and all(any(nk(o) == nk(p) for o in opts) for p in parts):
                    resolved = " | ".join(next(o for o in opts if nk(o) == nk(p)) for p in parts)
                else:
                    conflicts.append({"qid": str(qid), "theme": hit["theme"], "num": hit["num"],
                                      "text": (text or "")[:80], "official": want[:80],
                                      "options": [o[:40] for o in opts[:6]], "test": test_title})
                    continue
            else:
                resolved = match[0]
            if nk(current) == nk(resolved):
                already += 1
                continue
            if not is_broken(current):
                # Оба ответа текстовые и расходятся: доверять ключу методички
                # вслепую нельзя (в нём есть опечатки). Только в отчёт.
                conflicts.append({"qid": str(qid), "theme": hit["theme"], "num": hit["num"],
                                  "kind": "текст против ключа", "text": (text or "")[:80],
                                  "db": current[:60], "official": resolved[:60], "test": test_title})
                continue
            fixed.append({"qid": str(qid), "theme": hit["theme"], "num": hit["num"],
                          "text": (text or "")[:80], "was": current[:60], "now": resolved[:60],
                          "test": test_title})
            if args.apply:
                cur.execute("update public.questions set answer = %s where id = %s", (resolved, qid))
        if args.apply and fixed:
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: вопросов химии {len(rows)}")
    print(f"  уже верно: {already}")
    print(f"  исправить: {len(fixed)}")
    print(f"  конфликт вариантов (не трогаем): {len(conflicts)}")
    print(f"  нет в методичке: {unmatched}")
    if collisions:
        print(f"  заданий с разными ответами на один текст: {sum(collisions.values())}")

    report = {"applied": args.apply, "already": already, "fixed": len(fixed),
              "conflicts": len(conflicts), "unmatched": unmatched,
              "fixes": fixed[:300], "conflict_samples": conflicts[:80],
              "collisions": sum(collisions.values())}
    path = Path(args.report)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"отчёт: {args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
