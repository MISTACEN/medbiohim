#!/usr/bin/env python3.13
"""Дочистка ответов физиологии и гистологии: только проверяемые замены.

Три прохода, каждый с собственным доказательством:

A. **Префикс/подстрока.** Ответ «0,2 С0» при варианте «0,2 С0 (норма)» —
   совпадает ровно один вариант, значит ответ восстанавливается без догадок.
B. **Перекрёстная сверка с банками.** У гистологии в базе остались голые
   номера («3»). Но те же вопросы уже импортированы из сборников с готовым
   эталоном (`data/anatomy/histology-*.json`, семейство `histology:*:known`).
   Если у вопроса-двойника есть эталон и он есть среди вариантов — берём его.
C. **Множественный ответ.** В физиологии 46 строк вида «Верный ответ: 1345)» —
   это вопросы с НЕСКОЛЬКИМИ верными вариантами, а в базе тип `mcq` и одно поле
   `answer`. Представить набор нечем, поэтому такие помечаются
   `answer_status='missing'`: в контроле и экзамене они не выдаются (B-109), и
   студент не получает ложное «неверно».

    python3.13 tools/db/fix_answers_nearmatch.py           # сухой прогон
    python3.13 tools/db/fix_answers_nearmatch.py --apply
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SUBJECTS = ("physiology", "histology")


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def nk(value: str) -> str:
    return re.sub(r"[^\wа-я]+", "", (value or "").lower().replace("ё", "е"))


def labels(options) -> list[str]:
    return [(o.get("label", "") if isinstance(o, dict) else str(o)) for o in options or []]


def strip_prefix(answer: str) -> str:
    rest = re.sub(r"^верный\s+ответ\s*:?\s*", "", answer, flags=re.I).strip()
    return re.sub(r"^\d{1,2}\s*[\).]\s*", "", rest).strip()


def multi_answer(answer: str) -> bool:
    """«Верный ответ: 1) a; 3) b; 5) c» — несколько верных вариантов.

    Признак: два и более «N)» в строке. Такие строки НЕЛЬЗЯ разворачивать в один
    вариант: первая же правка по префиксу взяла бы ответ «Х» из списка верных,
    и вопрос с несколькими правильными стал бы одновариантным с одним из них.
    """
    rest = re.sub(r"^верный\s+ответ\s*:?\s*", "", (answer or ""), flags=re.I)
    return len(re.findall(r"\d{1,2}\s*\)", rest)) >= 2


def digits_in(answer: str, limit: int) -> list[int] | None:
    """«Верный ответ: 1345)» → [1,3,4,5], если все номера в границах."""
    m = re.search(r"(\d[\d\s,]*)\s*\)?\s*$", answer)
    if not m:
        return None
    nums = [int(d) for d in re.findall(r"\d", m.group(1))]
    if len(nums) < 2 or any(n < 1 or n > limit for n in nums):
        return None
    return sorted(set(nums))


def main() -> int:
    ap = argparse.ArgumentParser(description="Дочистка ответов физиологии и гистологии")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--subjects", default=",".join(SUBJECTS),
                    help="слаги через запятую (по умолчанию физиология и гистология)")
    ap.add_argument("--report", default=".tmp/fix-nearmatch-2026-12-11.json")
    args = ap.parse_args()

    env = load_env()
    subjects = [s.strip() for s in args.subjects.split(",") if s.strip()]
    stats: Counter[str] = Counter()
    fixes: list[dict] = []
    missing: list[str] = []
    samples: dict[str, list[dict]] = defaultdict(list)

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, s.slug, q.text, btrim(q.answer), q.options, coalesce(q.source_key, '')
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = any(%s) and q.type = 'mcq'
              and q.answer_status = 'known'   -- уже исключённые не трогаем: прогон идемпотентен
              and q.answer is not null and btrim(q.answer) <> ''
              and not exists (select 1 from jsonb_array_elements(q.options) o
                              where btrim(coalesce(o->>'label', o#>>'{}')) = btrim(q.answer))
        """, (subjects,))
        rows = cur.fetchall()

        # Эталоны из импортированных банков: вопрос → ответ (семейство ...:known)
        cur.execute("""
            select q.text, btrim(q.answer) from public.questions q
            join public.subjects s on s.id = q.subject_id
            where s.slug = 'histology' and q.source_key like '%:known%'
              and q.answer is not null and btrim(q.answer) <> ''
        """)
        # Текстовые ответы по тексту вопроса (любое семейство) — для прохода D.
        cur.execute("""
            select q.text, btrim(q.answer), q.options from public.questions q
            join public.subjects s on s.id = q.subject_id
            where s.slug = any(%s) and q.answer_status = 'known'
              and q.answer is not null and btrim(q.answer) <> ''
        """, (subjects,))
        text_answers: dict[str, list[str]] = defaultdict(list)
        for text, answer, options in cur.fetchall():
            if re.fullmatch(r"\d{1,2}", answer.strip()):
                continue
            text_answers[nk(text)].append(answer.strip())

        bank_answers: dict[str, str] = {}
        for text, answer in cur.fetchall():
            bank_answers.setdefault(nk(text), answer)

        for qid, slug, text, answer, options, source_key in rows:
            opts = labels(options)
            if len(opts) < 2:
                stats[f"{slug}: меньше двух вариантов"] += 1
                continue
            key = nk(text)

            # C. множественный ответ — представить нечем (проверяется ДО префиксов)
            if multi_answer(answer) or (digits_in(answer, len(opts)) and len(digits_in(answer, len(opts)) or []) > 1):
                stats[f"{slug}: несколько верных → missing"] += 1
                missing.append(str(qid))
                continue

            # E. legacy_ticks: номер — это ИНДЕКС варианта по построению.
            # Импортёр `import_ticks_to_supabase.mjs` кладёт в answer число из
            # карты LETTERS = {А:0, Б:1, В:2, Г:3, Д:4, Е:5}, то есть 0-based.
            # Значит `options[int]` — не догадка, а исходное значение.
            if source_key.startswith("legacy_ticks:") and re.fullmatch(r"\d{1,2}", answer.strip()):
                idx = int(answer.strip())
                if 0 <= idx < len(opts):
                    stats[f"{slug}: E legacy_ticks 0-based"] += 1
                    fixes.append({"qid": str(qid), "slug": slug, "how": "E", "was": answer[:60], "now": opts[idx][:60]})
                else:
                    stats[f"{slug}: E номер вне диапазона"] += 1
                continue

            # Голый номер — только проход D (гистология) или «не разобрано».
            # Текстовые проходы для него бессмысленны: «1» находится подстрокой
            # в «5-10 %» и даёт ложную правку (поймано на выборке 11.12).
            if re.fullmatch(r"\d{1,2}", answer.strip()):
                if slug in {"histology", "biology"}:
                    for sib in text_answers.get(key, []):
                        hit = [o for o in opts if nk(o) == nk(sib)]
                        if len(hit) == 1:
                            stats["histology: D дубль с текстовым ответом"] += 1
                            fixes.append({"qid": str(qid), "slug": slug, "how": "D", "was": answer[:60], "now": hit[0][:60]})
                            break
                    else:
                        stats["histology: D дубля нет"] += 1
                else:
                    stats[f"{slug}: голый номер без источника"] += 1
                continue

            # A. точное совпадение после снятия префикса и номера
            rest = strip_prefix(answer)
            exact = [o for o in opts if nk(o) == nk(rest)]
            if len(exact) == 1:
                stats[f"{slug}: A точное после нормализации"] += 1
                fixes.append({"qid": str(qid), "slug": slug, "how": "A", "was": answer[:60], "now": exact[0][:60]})
                continue

            # A2. ровно один вариант по ПРЕФИКСУ — и только если ответ не список.
            # Проверка 11.12: «полное, равномерное, синхронное» → «полное»,
            # «хорда, нервная трубка» → «хорда» — это перечни, а префикс резал
            # их до первого элемента. Запятая, точка с запятой и « и » —
            # признак перечня, такие строки не трогаем.
            is_list = bool(re.search(r"[,;]|\sи\s", rest))
            pref = [o for o in opts if nk(rest) and nk(o).startswith(nk(rest))]
            pick = pref[0] if (len(pref) == 1 and not is_list and len(nk(rest)) >= 4) else None
            if pick:
                stats[f"{slug}: A2 префикс/подстрока"] += 1
                fixes.append({"qid": str(qid), "slug": slug, "how": "A2", "was": answer[:60], "now": pick[:60]})
                continue

            # F. обрезка в разных местах. Ответ и вариант — одна и та же
            # строка, обрезанная по-разному («…и предотвращение гнездова» против
            # «…и предотвращение гнездования»). Признак: длинный общий префикс,
            # и он ровно один. Порог 20 знаков отсекает случайные совпадения
            # («полное» против «полное, равномерное, синхронное» — общий кусок
            # 6 знаков, а перечень резать нельзя).
            nr_all = nk(rest)
            def lcp(a: str, b: str) -> int:
                n = 0
                for i in range(min(len(a), len(b))):
                    if a[i] != b[i]:
                        break
                    n += 1
                return n
            scored = sorted(((lcp(nr_all, nk(o)), o) for o in opts), key=lambda x: -x[0])
            if scored and scored[0][0] >= 20 and (len(scored) == 1 or scored[1][0] < 20):
                stats[f"{slug}: F обрезка в разных местах"] += 1
                fixes.append({"qid": str(qid), "slug": slug, "how": "F", "was": answer[:60], "now": scored[0][1][:60]})
                continue

            # B. перекрёстная сверка с банком (только гистология)
            bank = bank_answers.get(key)
            if bank:
                hit = [o for o in opts if nk(o) == nk(bank)]
                if len(hit) == 1:
                    stats[f"{slug}: B банк"] += 1
                    fixes.append({"qid": str(qid), "slug": slug, "how": "B", "was": answer[:60], "now": hit[0][:60]})
                    continue

            stats[f"{slug}: не разобрано"] += 1
            if len(samples[f"{slug}: не разобрано"]) < 10:
                samples[f"{slug}: не разобрано"].append(
                    {"text": (text or "")[:70], "answer": answer[:50], "options": [o[:34] for o in opts[:5]]})

        if args.apply:
            for item in fixes:
                cur.execute("update public.questions set answer = %s where id = %s", (item["now"], item["qid"]))
            for qid in missing:
                cur.execute("update public.questions set answer_status = 'missing' where id = %s", (qid,))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: правок {len(fixes)}, помечено missing {len(missing)}")
    for kind, n in stats.most_common():
        print(f"  {n:4d}  {kind}")
    for kind, lst in samples.items():
        print(f"\n{kind}:")
        for s in lst:
            print(f"  «{s['text']}» | ответ «{s['answer']}» | варианты {s['options']}")

    report = {"applied": args.apply, "fixes": len(fixes), "missing": len(missing),
              "stats": dict(stats), "fixed": fixes[:400], "unresolved_samples": samples}
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)
    Path(args.report).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nотчёт: {args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
