#!/usr/bin/env python3.13
"""Сборка коллоквиума по органической химии из методички кафедры.

Источники (только они, ничего не придумывается):

* `docs/methodichki/metodichka-1-zadaniya/tema-*.md` — задания по темам;
* `otvety.md` — ответы кафедры (разобраны `tools/chem/parse_methodichka.py`);
* `prilozheniya.md` — справочные таблицы (хромофоры, ИК, ПМР, электронные
  эффекты). Они идут как `theory`-карточки: в раннере такой пункт отмечается
  «прочитано», а не оценивается.

Контракт — `workers/api/src/lib/attestation.ts` (`normalizeAttestation`):
теория/тест/задача, `options` и `correct` (индексы 0-based), id из букв, цифр,
`-` и `_`.

    python3.13 tools/chem/build_colloquium.py            # собрать JSON
    python3.13 tools/chem/build_colloquium.py --apply    # записать в site_content
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
PARSED = ROOT / "data" / "chemistry" / "methodichka-2026-12-11.json"
PRILOZ = ROOT / "docs" / "methodichki" / "metodichka-1-zadaniya" / "prilozheniya.md"
OUT = ROOT / "data" / "chemistry" / "colloquium-organic-2026-12-11.json"
SUBJECT = "chemistry_organic_physical"
SLUG = "kollokvium-organic"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def nk(value: str) -> str:
    return re.sub(r"[^\wа-я]+", "", (value or "").lower().replace("ё", "е"))


def theory_items() -> list[dict]:
    """Справочные таблицы приложений → theory-карточки."""
    text = PRILOZ.read_text(encoding="utf-8")
    blocks = re.split(r"^###\s+", text, flags=re.M)[1:]
    items = []
    for i, block in enumerate(blocks, start=1):
        lines = block.splitlines()
        title = lines[0].strip()
        body_lines = [ln for ln in lines[1:] if ln.strip() and not ln.startswith(">")]
        body = "\n".join(body_lines).strip()
        if not title or len(body) < 40:
            continue
        items.append({
            "id": f"t-{i:02d}",
            "kind": "theory",
            "title": title[:160],
            "body": body[:4000],
            "answer": f"Справочная таблица методички: {title[:120]}. Нужна для решения задач этапа.",
        })
    return items


def test_item(idx: int, theme: str, num: int, task: dict) -> dict | None:
    options = [o["label"].strip() for o in task.get("options") or [] if o["label"].strip()]
    answer = (task.get("answer") or "").strip()
    if len(options) < 2 or not answer:
        return None
    hit = [i for i, label in enumerate(options) if nk(label) == nk(answer)]
    if len(hit) != 1:
        return None
    return {
        "id": f"q-{idx:03d}",
        "kind": "test",
        "title": f"{theme} · {task['text'][:150]}",
        "body": task["text"],
        "options": options[:8],
        "correct": [hit[0]],
        "answer": options[hit[0]],
        "explanation": f"Тема {theme}, задание {num} методички; ответ кафедры.",
    }


def task_item(idx: int, theme: str, num: int, task: dict) -> dict | None:
    answer = (task.get("answer") or "").strip()
    if not answer:
        return None
    return {
        "id": f"z-{idx:03d}",
        "kind": "task",
        "title": f"{theme} · {task['text'][:150]}",
        "body": task["text"],
        "answer": answer[:400],
        "explanation": f"Тема {theme}, задание {num}: эталон из ответов методички.",
    }


def build() -> dict:
    parsed = json.loads(PARSED.read_text(encoding="utf-8"))["themes"]

    def collect(prefixes: tuple[str, ...], limit: int) -> tuple[list[dict], list[dict]]:
        tests, tasks = [], []
        for theme in sorted(parsed, key=lambda t: [int(x) for x in t.split(".")]):
            if not theme.startswith(prefixes):
                continue
            for item in parsed[theme]["items"]:
                if item["kind"] == "mcq" and len(tests) < limit:
                    built = test_item(len(tests) + 1, theme, item["num"], item)
                    if built:
                        tests.append(built)
                elif item["kind"] == "match" and len(tasks) < limit:
                    built = task_item(len(tasks) + 1, theme, item["num"], item)
                    if built:
                        tasks.append(built)
        return tests, tasks

    theory = theory_items()
    t1, z1 = collect(("1.",), 18)
    t2, _ = collect(("2.",), 10)
    t3, z3 = collect(("3.",), 30)

    stages = [
        {
            "id": "stage-1",
            "title": "Раздел 1. Теоретические основы",
            "description": "Номенклатура, химическая связь и электронные эффекты, стереохимия, кислотность и основность.",
            "items": theory + t1 + z1[:6],
        },
        {
            "id": "stage-2",
            "title": "Раздел 2. Методы идентификации",
            "description": "ИК- и УФ-спектроскопия, ПМР: как по данным прибора узнать класс соединения.",
            "items": t2,
        },
        {
            "id": "stage-3",
            "title": "Раздел 3. Классы соединений",
            "description": "Углеводороды, галогенпроизводные, спирты и фенолы, амины, диазосоединения, альдегиды и кетоны, кислоты, гетероциклы.",
            "items": t3 + z3,
        },
    ]

    # уникальность id во всём документе: раннер хранит прогресс по id
    seen: set[str] = set()
    counter: dict[str, int] = {}
    for stage in stages:
        for item in stage["items"]:
            base = item["id"].split("-")[0]
            counter[base] = counter.get(base, 0) + 1
            item["id"] = f"{base}-{counter[base]:03d}"
            while item["id"] in seen:
                counter[base] += 1
                item["id"] = f"{base}-{counter[base]:03d}"
            seen.add(item["id"])

    return {
        "slug": SLUG,
        "subject_slug": SUBJECT,
        "subject_name": "Органическая и физическая химия",
        "type": "colloquium",
        "title": "Коллоквиум · органическая химия (по методичке кафедры)",
        "description": (
            "Программа по трём разделам методички: теория, тесты и задачи с эталонами "
            "кафедры. Тесты собраны из заданий с официальными ответами, задачи — "
            "соответствия и названия соединений."
        ),
        "course_number": 2,
        "semester": 3,
        "pass_score": 60,
        "is_published": True,
        "stages": stages,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Собрать коллоквиум по оргхимии")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    doc = build()
    counts = {s["id"]: sum(1 for i in s["items"] if i["kind"] == "test") for s in doc["stages"]}
    kinds = {}
    for s in doc["stages"]:
        for i in s["items"]:
            kinds[i["kind"]] = kinds.get(i["kind"], 0) + 1

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"этапов: {len(doc['stages'])} | пунктов: {sum(len(s['items']) for s in doc['stages'])}")
    print("по типам:", kinds)
    for s in doc["stages"]:
        print(f"  {s['title']}: {len(s['items'])} пунктов (тестов {counts[s['id']]})")

    if args.apply:
        env = load_env()
        key = f"attestation:{SUBJECT}:{SLUG}"
        with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
            cur.execute(
                """insert into public.site_content (key, payload, updated_at)
                   values (%s, %s::jsonb, now())
                   on conflict (key) do update set payload = excluded.payload, updated_at = now()""",
                (key, json.dumps(doc, ensure_ascii=False)),
            )
            conn.commit()
        print(f"записано: site_content[{key}]")
    else:
        print(f"сухой прогон (файл {OUT.relative_to(ROOT)}); запись — с --apply")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
