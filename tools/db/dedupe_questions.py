#!/usr/bin/env python3.13
"""Слияние настоящих дублей вопросов (одна и та же формулировка + те же варианты).

Зачем: при переносах одна и та же задача попадала в базу несколько раз (у химии
есть вопросы, лежащие по 12 копий). Студент видит их в разных тестах, статистика
размазывается, а правка ответа превращается в лотерею — починил одну копию,
остальные остались сломанными.

Ключ дубля: нормализованный текст вопроса + отсортированный набор нормализованных
вариантов. Только текст — мало: у гистологии «Какой препарат изображён на
фотографии?» повторяется 178 раз с РАЗНЫМИ картинками, это не дубли, поэтому
опции (и тем самым различие) входят в ключ.

Хранитель группы выбирается так: сначала тот, у кого `answer` буквально совпадает
с одним из вариантов (то есть ответ точно рабочий), затем более ранний. Связи
всех остальных копий переезжают на хранителя, лишние строки удаляются.

    python3.13 tools/db/dedupe_questions.py --subject=chemistry_organic_physical
    python3.13 tools/db/dedupe_questions.py --subject=chemistry_organic_physical --apply
"""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def nk(value: str) -> str:
    return re.sub(r"[^\wа-яё]+", "", (value or "").lower().replace("ё", "е"))


def labels(options) -> list[str]:
    return [(o.get("label", "") if isinstance(o, dict) else str(o)) for o in options or []]


def group_key(text: str, options) -> str:
    opts = sorted(nk(o) for o in labels(options) if nk(o))
    return nk(text)[:140] + "||" + "|".join(opts)


def answer_ok(answer: str | None, options) -> bool:
    if not answer:
        return False
    return any(l.strip() == answer.strip() for l in labels(options))


def main() -> int:
    ap = argparse.ArgumentParser(description="Слить дубли вопросов")
    ap.add_argument("--subject", required=True, help="slug предмета")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--report", default="")
    args = ap.parse_args()
    env = load_env()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S")
    report_path = Path(args.report or f".tmp/dedupe-{args.subject}-{stamp}.json")

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        # У предмета может быть несколько строк на один slug (по семестрам), и
        # неактивная строка часто пустая — берём ту, где реально есть вопросы.
        cur.execute("""
            select s.id, s.is_active, count(q.id) n
            from public.subjects s left join public.questions q on q.subject_id = s.id
            where s.slug = %s group by 1,2 order by n desc limit 1
        """, (args.subject,))
        row = cur.fetchone()
        if not row:
            raise SystemExit(f"нет предмета {args.subject}")
        subject_id, active, qn = row
        print(f"предмет {args.subject}: строка {subject_id} (активна={active}, вопросов={qn})")

        cur.execute("""
            select q.id, q.text, q.answer, q.options, q.type, q.created_at
            from public.questions q where q.subject_id = %s
        """, (subject_id,))
        questions = {str(r[0]): r for r in cur.fetchall()}

        cur.execute("""
            select tq.question_id, tq.test_id, tq.order_index
            from public.test_questions tq
            join public.questions q on q.id = tq.question_id
            where q.subject_id = %s
        """, (subject_id,))
        links: dict[str, list[tuple[str, int | None]]] = defaultdict(list)
        for qid, tid, order in cur.fetchall():
            links[str(qid)].append((str(tid), order))

        groups: dict[str, list[str]] = defaultdict(list)
        for qid, (_, text, _, options, _, _) in questions.items():
            groups[group_key(text, options)].append(qid)

        dup_groups = {k: v for k, v in groups.items() if len(v) > 1}
        plan: list[dict] = []
        skipped_vote: list[dict] = []
        for key, ids in dup_groups.items():
            # Копии одной задачи бывают с РАЗНЫМИ ответами (перенос путал варианты):
            # у «Вещество с наибольшей электронной плотностью…» пять копий говорили
            # CH₂=CH–OCH₃, остальные — другое. Правило: если ≥3 копий и у одного
            # ответа явное большинство — он и верный, иначе группу не трогаем
            # (нужен источник, а не голосование).
            votes: dict[str, list[str]] = defaultdict(list)
            for qid in ids:
                ans = (questions[qid][2] or "").strip()
                votes[nk(ans)].append(qid)
            top_key, top_ids = max(votes.items(), key=lambda kv: len(kv[1]))
            total = len(ids)
            if key and len(top_ids) >= 3 and len(top_ids) * 2 > total:
                keep = sorted(top_ids, key=lambda q: (0 if answer_ok(questions[q][2], questions[q][3]) else 1,
                                                      questions[q][5], q))[0]
                victims = [qid for qid in ids if qid != keep]
                plan.append({"keep": keep, "drop": victims,
                             "text": (questions[keep][1] or "")[:90],
                             "vote": f"{len(top_ids)}/{total}"})
            else:
                skipped_vote.append({"text": (questions[ids[0]][1] or "")[:90],
                                     "sizes": {k: len(v) for k, v in votes.items()}, "total": total})

        removed = sum(len(p["drop"]) for p in plan)
        print(f"{args.subject}: вопросов {len(questions)} | групп с дублями {len(plan)} | к удалению {removed}")

        if args.apply and report_path:
            report_path.parent.mkdir(parents=True, exist_ok=True)
            backup = {
                "subject": args.subject,
                "created": stamp,
                "questions": {qid: {
                    "text": q[1], "answer": q[2], "options": q[3], "type": q[4],
                    "created_at": str(q[5]), "links": links.get(qid, []),
                } for qid, q in questions.items() if qid in {i for p in plan for i in p["drop"]}},
            }
            (report_path.parent / f"backup-questions-{args.subject}-{stamp}.json").write_text(
                json.dumps(backup, ensure_ascii=False, indent=1), encoding="utf-8")

        if args.apply:
            for p in plan:
                keep, drops = p["keep"], p["drop"]
                for qid in drops:
                    for test_id, order in links.get(qid, []):
                        cur.execute("""
                            insert into public.test_questions (test_id, question_id, order_index)
                            values (%s, %s, %s)
                            on conflict do nothing
                        """, (test_id, keep, order))
                    cur.execute("delete from public.test_questions where question_id = %s", (qid,))
                    cur.execute("delete from public.questions where id = %s", (qid,))
            conn.commit()

        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps({"applied": args.apply, "subject": args.subject,
                                           "groups": len(plan), "removed": removed,
                                           "skipped_no_majority": len(skipped_vote),
                                           "skipped_samples": skipped_vote[:50],
                                           "plan": plan[:500]}, ensure_ascii=False, indent=1),
                               encoding="utf-8")
        print(f"без явного большинства (не трогаем): {len(skipped_vote)} групп")
        print(f"отчёт: {report_path}")
        if args.apply:
            cur.execute("select count(*) from public.questions where subject_id = %s", (subject_id,))
            print("вопросов после:", cur.fetchone()[0])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
