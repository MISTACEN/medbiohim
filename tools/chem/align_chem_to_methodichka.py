#!/usr/bin/env python3.13
"""Выравнивание химии по методичке: 606 заданий вместо 1022 строк.

Что не так сейчас: тесты химии собраны из старого импорта
(`dvgmu-2016-p1-*`, 1 022 строки), а заданий в методичке 606. Старый импорт
размножил задания (одно задание — 2–3 строки: как mcq и как «соответствие»),
поэтому в тестах есть и дубли, и синтетические соответствия с ответом-парой.

Что делает скрипт:

1. Берёт источник `data/chemistry/methodichka-2026-12-11.json` (разбор
   `docs/methodichki/metodichka-1-zadaniya`).
2. Для каждой темы сопоставляет строки БД с заданиями источника по «отпечатку»
   вариантов (нормализованный набор подписей) и вхождению текста.
3. Лучшую строку на задание приводит один в один: текст = текст задания (+ уже
   дописанная формула, если она была), варианты = варианты источника, ответ =
   ответ источника.
4. Лишние строки темы (дубли, синтетические соответствия) снимает с тестов:
   `test_questions` удаляется, сама строка остаётся в базе с
   `answer_status='duplicate'`.

Пишет план в `.tmp/chem-align-plan.json` и меняет данные только с `--apply`.

    python3.13 tools/chem/align_chem_to_methodichka.py            # план
    python3.13 tools/chem/align_chem_to_methodichka.py --apply
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"
THEME_RE = re.compile(r"p1-([0-9]+)[._:]([0-9]+)")


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def norm(value: str) -> str:
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    v = v.replace("–", "-").replace("—", "-").replace("−", "-")
    v = v.replace("«", '"').replace("»", '"')
    return re.sub(r"[\s\u00a0]+", " ", v).strip()


def labels(options) -> list[str]:
    return [((o.get("label", "") if isinstance(o, dict) else str(o)) or "") for o in options or []]


def core(value: str) -> str:
    """Только «содержание»: без пробелов, знаков и типографики.

    «C₆H₅-CH₂-CH(OH)-CH₂CH(CH₃)-CH₃» и «C6H5-CH2-CH(OH)-CH2-CH(CH3)-CH3» —
    одна и та же формула, разница только в дефисах и индексах. Сравнивать их
    побайтно бессмысленно: сайт должен повторять задание, а не его вёрстку.
    """
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", v)


def similar(a: str, b: str) -> bool:
    """Один текст, если один входит в другой или совпадает на 90 %."""
    if not a or not b:
        return False
    if a in b or b in a:
        return True
    import difflib
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.90


def fingerprint(options) -> str:
    return "|".join(sorted(norm(x) for x in labels(options) if norm(x)))


def main() -> int:
    ap = argparse.ArgumentParser(description="Выравнивание химии по методичке")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--plan", default=".tmp/chem-align-plan.json")
    args = ap.parse_args()

    src = json.loads(SRC.read_text(encoding="utf-8"))["themes"]
    env = load_env()

    plan: dict[str, list[dict]] = {}
    totals: Counter[str] = Counter()

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, coalesce(q.source_key, ''), q.text, q.options,
                   btrim(coalesce(q.answer, '')), q.type, q.answer_status
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'chemistry_organic_physical' and q.source_key like 'dvgmu-2016-p1%'
        """)
        rows = cur.fetchall()

    by_theme: dict[str, list[tuple]] = defaultdict(list)
    for row in rows:
        m = THEME_RE.search(row[1])
        if m:
            by_theme[f"{m.group(1)}.{m.group(2)}"].append(row)

    for theme, block in src.items():
        items = block["items"]
        db_rows = by_theme.get(theme, [])
        used: set[str] = set()
        theme_plan: list[dict] = []

        for item in items:
            if item.get("kind") != "mcq":
                theme_plan.append({"kind": "matching-нужно-собрать", "num": item["num"],
                                   "text": item["text"][:70], "pairs": len(item.get("pairs") or [])})
                totals["matching в источнике"] += 1
                continue
            src_fp = fingerprint(item["options"])
            src_text = core(item["text"])
            best, best_score = None, 0
            for row in db_rows:
                if str(row[0]) in used:
                    continue
                score = 0
                if fingerprint(row[3]) == src_fp:
                    score = 3
                if similar(src_text, core(row[2])):
                    score += 2
                if item.get("answer") and norm(row[4]) == norm(item["answer"]):
                    score += 1
                if score > best_score:
                    best, best_score = row, score
            if best is None or best_score < 3:
                theme_plan.append({"kind": "нет строки в БД", "num": item["num"], "text": item["text"][:70]})
                totals["нет строки в БД"] += 1
                continue

            used.add(str(best[0]))
            problems = []
            if not similar(src_text, core(best[2])):
                problems.append("text")
            if [core(x) for x in labels(best[3])] != [core(o["label"]) for o in item["options"]]:
                problems.append("options")
            if item.get("answer") and not similar(core(best[4]), core(item["answer"])):
                problems.append("answer")
            theme_plan.append({
                "kind": "обновить" if problems else "уже 1:1",
                "id": str(best[0]), "num": item["num"], "what": problems,
                "db": {"text": (best[2] or "")[:90], "options": [x[:40] for x in labels(best[3])], "answer": best[4][:40]},
                "src": {"text": item["text"][:90], "options": [o["label"][:40] for o in item["options"]], "answer": (item.get("answer") or "")[:40]},
            })
            totals["обновить" if problems else "уже 1:1"] += 1

        extra = [r for r in db_rows if str(r[0]) not in used]
        for row in extra:
            theme_plan.append({"kind": "лишняя строка", "id": str(row[0]), "text": (row[2] or "")[:70],
                               "type": row[5]})
        totals["лишние строки"] += len(extra)
        plan[theme] = theme_plan

    print("итог плана:")
    for k, v in totals.most_common():
        print(f"  {v:5d}  {k}")
    out = Path(args.plan)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nплан: {out}")

    if not args.apply:
        return 0

    def trusted(answer: str) -> bool:
        """Верить ли ответу из разбора: в ключе методички есть опечатки OCR.

        «-J?-М» и «-J» — это распознанные с ошибкой «-I». Ставить такой ответ
        студенту нельзя: лучше оставить как в базе и показать в отчёте.
        """
        a = (answer or "").strip()
        return bool(a) and "?" not in a and not re.search(r"(^|[^A-Za-z])J([^A-Za-z]|$)", a)

    fixed_answers = fixed_options = stripped = hidden = 0
    skipped: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        for theme, entries in plan.items():
            items = {item["num"]: item for item in src[theme]["items"]}

            for entry in entries:
                if entry["kind"] == "лишняя строка":
                    # Соответствия и задания с письменным ответом не трогаем:
                    # разбор методички их не описывает (kind='match'), и снять
                    # их с тестов значило бы выбросить настоящие задания —
                    # так и случилось 11.12, вернули 208 строк.
                    if entry.get("type") in ("matching", "open"):
                        continue
                    cur.execute("delete from public.test_questions where question_id = %s", (entry["id"],))
                    cur.execute("""update public.questions set is_published = false,
                                   answer_status = case when answer_status = 'known' then 'known' else answer_status end
                                   where id = %s""", (entry["id"],))
                    hidden += 1

            for entry in entries:
                if entry["kind"] != "обновить":
                    continue
                item = items.get(entry["num"]) or {}
                qid = entry["id"]

                cur.execute("select text from public.questions where id = %s", (qid,))
                row = cur.fetchone()
                if row and re.match(r"^Задание\s+[0-9]+\.\s*", row[0] or ""):
                    cur.execute("update public.questions set text = regexp_replace(text, '^Задание\\s+[0-9]+\\.\\s*', '') where id = %s", (qid,))
                    stripped += 1

                if "options" in entry["what"]:
                    src_opts = [o["label"] for o in item.get("options") or []]
                    uniq = {core(o) for o in src_opts}
                    if len(uniq) == len(src_opts) and src_opts and all(trusted(o) for o in src_opts):
                        import json as _json
                        cur.execute("update public.questions set options = %s::jsonb where id = %s",
                                    (_json.dumps([{"key": str(i + 1), "label": o} for i, o in enumerate(src_opts)], ensure_ascii=False), qid))
                        fixed_options += 1
                    else:
                        skipped.append({"id": qid, "theme": theme, "num": entry["num"],
                                        "why": "варианты источника с повторами/опечатками", "src": src_opts})

                if "answer" in entry["what"]:
                    src_answer = (item.get("answer") or "").strip()
                    if trusted(src_answer):
                        cur.execute("update public.questions set answer = %s, answer_status = 'known' where id = %s",
                                    (src_answer, qid))
                        fixed_answers += 1
                    else:
                        skipped.append({"id": qid, "theme": theme, "num": entry["num"],
                                        "why": "ответ в ключе методички с опечаткой OCR", "src": src_answer})
        conn.commit()

    print(f"\nЗАПИСАНО: снято с тестов {hidden}, снят префикс «Задание N.» у {stripped}, "
          f"варианты выправлены у {fixed_options}, ответы выправлены у {fixed_answers}, "
          f"пропущено {len(skipped)}")
    Path(".tmp/chem-align-skipped.json").write_text(json.dumps(skipped, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
