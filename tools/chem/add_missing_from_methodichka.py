#!/usr/bin/env python3.13
"""Добавить в базу задания методички, которых в ней не было.

После выравнивания (`align_chem_to_methodichka.py`) в базе не хватало 90
заданий: старый импорт их пропустил. Здесь они создаются из разбора
`data/chemistry/methodichka-2026-12-11.json` и привязываются к тесту своей темы
(`tests.source_key = local:t-orgchem-<тема>`).

Правила, чтобы не выдумать вопрос:
* 2+ варианта и годный ответ → `mcq`;
* нет вариантов, но есть ответ («Обозначение типа сопряжения …» = «π,π») →
  `open`: это задание с письменным ответом, вариантов в книге нет;
* ответа нет или он с опечаткой OCR → строка создаётся, но
  `answer_status='missing'` — в контроль/экзамен не попадает.

Идемпотентно по `source_key = methodichka:<тема>:<номер>`.

    python3.13 tools/chem/add_missing_from_methodichka.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"
PLAN = ROOT / ".tmp" / "chem-align-plan.json"
SUBJECT_SLUG = "chemistry_organic_physical"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def trusted(answer: str) -> bool:
    a = (answer or "").strip()
    return bool(a) and "?" not in a and not re.search(r"(^|[^A-Za-z])J([^A-Za-z]|$)", a)


def main() -> int:
    ap = argparse.ArgumentParser(description="Добавить пропущенные задания методички")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    src = json.loads(SRC.read_text(encoding="utf-8"))["themes"]
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    env = load_env()

    todo = []
    for theme, entries in plan.items():
        index = {item["num"]: item for item in src[theme]["items"]}
        for entry in entries:
            if entry["kind"] != "нет строки в БД":
                continue
            item = index[entry["num"]]
            opts = [o["label"] for o in item["options"]]
            answer = (item.get("answer") or "").strip()
            if len(opts) >= 2:
                kind = "mcq"
            else:
                kind = "open"
            todo.append({
                "theme": theme, "num": item["num"], "type": kind,
                "text": item["text"], "options": opts if kind == "mcq" else [],
                "answer": answer or None,
                "status": "known" if (trusted(answer) and kind == "mcq") or
                          (trusted(answer) and kind == "open") else "missing",
                "key": f"methodichka:{theme}:{item['num']}",
            })

    print(f"к добавлению: {len(todo)} "
          f"(mcq {sum(1 for t in todo if t['type'] == 'mcq')}, "
          f"open {sum(1 for t in todo if t['type'] == 'open')}, "
          f"без эталона {sum(1 for t in todo if t['status'] == 'missing')})")
    if not args.apply:
        for t in todo[:6]:
            print(f"  {t['theme']} №{t['num']} [{t['type']}/{t['status']}] {t['text'][:60]}")
        return 0

    added = linked = 0
    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("select id from public.subjects where slug = %s limit 1", (SUBJECT_SLUG,))
        subject_id = cur.fetchone()[0]
        cur.execute("select id, coalesce(source_key,'') from public.tests where source_key like 'local:t-orgchem-%'")
        tests = {k.replace("local:t-orgchem-", ""): str(i) for i, k in cur.fetchall()}

        for t in todo:
            cur.execute("select id from public.questions where source_key = %s and subject_id = %s",
                        (t["key"], subject_id))
            exists = cur.fetchone()
            if exists:
                qid = str(exists[0])
            else:
                options = [{"key": str(i + 1), "label": o} for i, o in enumerate(t["options"])]
                cur.execute("""
                    insert into public.questions
                      (subject_id, type, text, answer, options, is_published, source_key, source, answer_status)
                    values (%s, %s::question_type, %s, %s, %s::jsonb, true, %s, 'import', %s)
                    returning id
                """, (subject_id, t["type"], t["text"], t["answer"],
                      json.dumps(options, ensure_ascii=False), t["key"], t["status"]))
                qid = str(cur.fetchone()[0])
                added += 1
            test_id = tests.get(t["theme"])
            if test_id:
                cur.execute("""insert into public.test_questions (test_id, question_id)
                               values (%s, %s) on conflict do nothing""", (test_id, qid))
                linked += 1
        conn.commit()

    print(f"добавлено вопросов: {added}, привязано к тестам: {linked}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
