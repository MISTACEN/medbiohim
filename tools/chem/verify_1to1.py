#!/usr/bin/env python3.13
"""Сверка химии «один в один» с методичкой: текст, варианты, ответ.

Источник истины — `data/chemistry/methodichka-2026-12-11.json` (разбор
`tools/chem/parse_methodichka.py` поверх `docs/methodichki/metodichka-1-zadaniya`).

Сопоставление:
* `chem-part1-t<тема>-q<номер>` — точная привязка к заданию методички;
* `dvgmu-2016-p1-<тема>` — старый агрегированный импорт той же темы:
  сверяется по нормализованному тексту вопроса.

Каждая карточка БД получает вердикт: `ok`, `text`, `options`, `answer`,
`not_in_source`. Ничего не исправляет — только считает и пишет отчёт.

    python3.13 tools/chem/verify_1to1.py [--report=.tmp/chem-1to1.json]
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
KEY_RE = re.compile(r"^chem-part1-t([0-9]+)_([0-9]+)-q([0-9]+)$")
AGG_RE = re.compile(r"^dvgmu-2016-p1-([0-9]+)\.([0-9]+)$")


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def norm(value: str) -> str:
    """Нормализация: NFKC (CH₂ → CH2), регистр, ё→е, пробелы, тире и кавычки."""
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    v = v.replace("–", "-").replace("—", "-").replace("−", "-")
    v = v.replace("«", '"').replace("»", '"').replace("“", '"').replace("”", '"')
    v = re.sub(r"[\s\u00a0]+", " ", v).strip()
    return v


def core(value: str) -> str:
    """Содержание без типографики и индексов: CH₃-CH₂ ≡ CH3-CH2."""
    v = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", v)


def labels(options) -> list[str]:
    out = []
    for o in options or []:
        out.append((o.get("label", "") if isinstance(o, dict) else str(o)) or "")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Сверка химии 1:1 с методичкой")
    ap.add_argument("--report", default=".tmp/chem-1to1.json")
    args = ap.parse_args()

    data = json.loads(SRC.read_text(encoding="utf-8"))
    source: dict[tuple[str, int], dict] = {}
    for theme, block in data["themes"].items():
        for item in block["items"]:
            source[(theme, int(item["num"]))] = item

    by_text: dict[str, list[tuple[str, int]]] = defaultdict(list)
    for (theme, num), item in source.items():
        by_text[norm(item["text"])].append((theme, num))

    env = load_env()
    verdicts: Counter[str] = Counter()
    per_family: Counter[tuple[str, str]] = Counter()
    issues: list[dict] = []
    unmatched: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, coalesce(q.source_key, ''), q.text, q.options, btrim(coalesce(q.answer, '')),
                   q.answer_status, q.type
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'chemistry_organic_physical'
        """)
        rows = cur.fetchall()

    for qid, key, text, options, answer, status, qtype in rows:
        target = None
        m = KEY_RE.match(key)
        if m:
            target = source.get((f"{m.group(1)}.{m.group(2)}", int(m.group(3))))
        else:
            ma = AGG_RE.match(key)
            if ma:
                hits = by_text.get(norm(text), [])
                if len(hits) == 1:
                    target = source[hits[0]]
            elif key.startswith("chem-archive:"):
                hits = by_text.get(norm(text), [])
                if len(hits) == 1:
                    target = source[hits[0]]

        fam = ":".join(key.split(":")[:1]) if key else "(без ключа)"
        fam = re.sub(r"^(chem-part1)-t.*", r"\1", fam)
        fam = re.sub(r"^(dvgmu-2016-p1)-.*", r"\1", fam)
        fam = re.sub(r"^(manual)[:].*", r"\1", fam)
        fam = re.sub(r"^(local)[:].*", r"\1", fam)
        fam = re.sub(r"^(chem-archive)[:].*", r"\1", fam)
        fam = re.sub(r"^(dvgmu-orgchem)[:].*", r"\1", fam)

        if target is None:
            verdicts["нет точной пары в источнике"] += 1
            per_family[(fam, "нет пары")] += 1
            if len(unmatched) < 200:
                unmatched.append({"id": str(qid), "key": key, "text": (text or "")[:90]})
            continue

        problems = []
        # Текст: в БД к формулировке дописана формула/структура (её нет в
        # markdown-разборе), поэтому текст источника должен входить в текст БД,
        # а не совпадать с ним целиком.
        if core(target["text"]) not in core(text):
            problems.append("text")
        src_labels = [o["label"] for o in target["options"]]
        db_labels = labels(options)
        if [core(x) for x in src_labels] != [core(x) for x in db_labels]:
            problems.append("options")
        src_answer = target.get("answer") or ""
        if src_answer and core(answer) != core(src_answer):
            problems.append("answer")

        if not problems:
            verdicts["совпало 1:1"] += 1
            per_family[(fam, "1:1")] += 1
        else:
            verdicts["расходится"] += 1
            per_family[(fam, "расходится")] += 1
            for p in problems:
                verdicts[f"  в том числе {p}"] += 1
            if len(issues) < 400:
                issues.append({
                    "id": str(qid), "key": key, "what": problems,
                    "db": {"text": (text or "")[:120], "options": [x[:60] for x in db_labels], "answer": answer[:60]},
                    "src": {"text": target["text"][:120], "options": [x[:60] for x in src_labels], "answer": src_answer[:60]},
                })

    print("вердикты:")
    for k, v in verdicts.most_common():
        print(f"  {v:5d}  {k}")

    print("\nпо семействам источника:")
    for (fam, what), n in sorted(per_family.items(), key=lambda x: (x[0][0], x[0][1])):
        print(f"  {fam[:22]:22s} {what:12s} {n:5d}")

    report = {"verdicts": dict(verdicts), "per_family": {f"{k[0]}|{k[1]}": v for k, v in per_family.items()},
              "issues": issues, "unmatched": unmatched}
    out = Path(args.report)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nотчёт: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
