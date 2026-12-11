#!/usr/bin/env python3.13
"""Физиология: ответ записан номером варианта — развернуть в текст.

Старый импорт сохранял ответ как «Верный ответ: 4) только (»: номер есть, текст
обрезан. Номер здесь — позиция варианта (1-based), проверено на группах крови:
«I группа, ответ 2» → «αβ», «II, ответ 4» → «только β», «III, ответ 3» →
«только α».

Скрипт трогает только строки ровно с одним номером в диапазоне вариантов.
Перечни («Верный ответ: 13)») не разворачиваются: в схеме одно поле `answer`,
набор из двух и более верных не представить.

    python3.13 tools/physiology/fix_answer_number.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
PATTERN = re.compile(r"Верный ответ:\s*(\d+)\)?.*", re.I)


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def main() -> int:
    ap = argparse.ArgumentParser(description="Физиология: номер ответа → текст варианта")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    env = load_env()
    stats: Counter[str] = Counter()
    fixes: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, q.text, btrim(coalesce(q.answer, '')), q.options
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'physiology' and q.type = 'mcq' and q.answer_status <> 'known'
        """)
        for qid, text, answer, options in cur.fetchall():
            m = PATTERN.fullmatch(answer)
            if not m:
                stats["ответ не по номеру"] += 1
                continue
            digits = m.group(1)
            labels = [((o.get("label", "") if isinstance(o, dict) else str(o)) or "") for o in options or []]
            if len(digits) > 1:
                stats["несколько верных — не представить"] += 1
                continue
            idx = int(digits)
            if idx < 1 or idx > len(labels):
                stats["номер вне вариантов"] += 1
                continue
            stats["развернуть в текст"] += 1
            fixes.append({"id": str(qid), "text": (text or "")[:70], "was": answer[:40], "now": labels[idx - 1][:60]})

        if args.apply:
            for f in fixes:
                cur.execute("update public.questions set answer = %s, answer_status = 'known' where id = %s",
                            (f["now"], f["id"]))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: правок {len(fixes)}")
    for k, v in stats.most_common():
        print(f"  {v:4d}  {k}")
    out = ROOT / ".tmp" / "phys-answer-number.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fixes, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"отчёт: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
