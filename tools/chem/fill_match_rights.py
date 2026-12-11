"""Достраивает правую колонку соответствий из docx методички.

Задача: у 84 заданий-соответствий в базе есть левые части и эталон, но нет
правой колонки — значит выбрать нечего, кроме верных ответов. В docx методички
те же задания свёрстаны таблицами: слева «1. …», справа «А. …» (включая
неверные). Берём правую колонку оттуда.

Сопоставление — по левым частям: нормализуем текст и требуем, чтобы не меньше
60 % левых колонок базы нашлись в таблице. Этого достаточно, потому что левые
части — формулы и термины, а не общие слова.

Запуск: python3.13 tools/chem/fill_match_rights.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import psycopg

BLOCKS = Path(".tmp/orgchem-blocks.json")
REPORT = Path(".tmp/chem-match-rights.json")
LEFT_NO = re.compile(r"^\s*\d{1,2}\s*[).]\s*")
RIGHT_LETTER = re.compile(r"^\s*[А-ДA-D]\s*[).]\s*")
MIN_MATCH = 0.6


def core(value: str) -> str:
    value = unicodedata.normalize("NFKC", value or "").lower().replace("ё", "е")
    return re.sub(r"[^0-9a-zа-я]+", "", value)


def parse_tables() -> list[dict]:
    """Таблицы «Установите соответствие» первой методички: левые и правые части."""
    blocks = json.loads(BLOCKS.read_text(encoding="utf-8"))
    end = next((i for i, b in enumerate(blocks) if (b.get("t") or "").startswith("Методичка 2")), len(blocks))
    tables: list[dict] = []
    for index, block in enumerate(blocks[:end]):
        if block["k"] != "tbl":
            continue
        rows = block["rows"]
        lefts: list[str] = []
        rights: list[str] = []
        for row in rows[1:]:
            if len(row) < 2:
                continue
            left_cell, right_cell = row[0].strip(), row[1].strip()
            if left_cell:
                lefts.append(LEFT_NO.sub("", left_cell).strip())
            if right_cell and RIGHT_LETTER.match(right_cell):
                rights.append(RIGHT_LETTER.sub("", right_cell).strip())
        if len(lefts) >= 2 and len(rights) >= 2:
            tables.append({"index": index, "lefts": lefts, "rights": rights})
    return tables


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in Path(".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            data[m.group(1)] = m.group(2).strip().strip('"')
    return data


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    tables = parse_tables()
    print(f"таблиц соответствий в методичке: {len(tables)}")

    db = env()
    plan: list[dict] = []
    stats: dict[str, int] = {}
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select q.id, q.text, q.options, btrim(coalesce(q.answer,''))
                   from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.type='matching'""",
            )
            rows = cur.fetchall()

        for qid, text, options, answer in rows:
            options = options or []
            labels = [(o.get("label") if isinstance(o, dict) else o) or "" for o in options]
            sides = [str(o.get("side") or "") if isinstance(o, dict) else "" for o in options]
            if not labels or "right" in sides or not answer:
                stats["не тот класс"] = stats.get("не тот класс", 0) + 1
                continue
            keys = {core(label) for label in labels if core(label)}
            best: dict | None = None
            best_ratio = 0.0
            for table in tables:
                table_keys = {core(left) for left in table["lefts"] if core(left)}
                if not table_keys:
                    continue
                ratio = len(keys & table_keys) / len(keys)
                if ratio > best_ratio:
                    best, best_ratio = table, ratio
            if best is None or best_ratio < MIN_MATCH:
                stats["таблица не нашлась"] = stats.get("таблица не нашлась", 0) + 1
                continue
            # Правые части берём из таблицы только если эталон целиком в них есть:
            # иначе студент физически не сможет собрать верную пару, а неверные
            # варианты окажутся «единственно возможными».
            right_keys = {core(right) for right in best["rights"] if core(right)}
            etalon = [part.strip() for part in re.split(r"[|;]", answer) if part.strip()]
            if not etalon or not all(core(part) in right_keys for part in etalon):
                stats["эталона нет среди правых"] = stats.get("эталона нет среди правых", 0) + 1
                continue
            plan.append(
                {
                    "qid": str(qid),
                    "text": (text or "")[:80],
                    "matched": round(best_ratio, 2),
                    "lefts": labels,
                    "etalon": answer,
                    "rights": best["rights"],
                }
            )
            stats["достроить правую колонку"] = stats.get("достроить правую колонку", 0) + 1

        if args.apply and plan:
            with conn.cursor() as cur:
                for item in plan:
                    payload = [{"id": chr(97 + i), "label": label, "side": "left"} for i, label in enumerate(item["lefts"])]
                    offset = len(payload)
                    for index, label in enumerate(item["rights"]):
                        payload.append({"id": chr(97 + offset + index), "label": label, "side": "right"})
                    cur.execute(
                        "update public.questions set options=%s::jsonb where id=%s",
                        (json.dumps(payload, ensure_ascii=False), item["qid"]),
                    )
            conn.commit()

    REPORT.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    for reason, count in sorted(stats.items(), key=lambda kv: -kv[1]):
        print(f"   {count:4d}  {reason}")
    print(f"{'записано' if args.apply else 'в плане'}: {len(plan)}")
    for item in plan[:3]:
        print(f"   {item['matched']} «{item['text'][:40]}» права: {item['rights'][:3]}")


if __name__ == "__main__":
    main()
