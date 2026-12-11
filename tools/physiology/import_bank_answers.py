#!/usr/bin/env python3.13
"""Эталоны физиологии из банка кафедры (`05_Банк_тестов_294_с_ответами_и_пояснениями.md`).

В банке 294 задания с официальными ключами: под формулировкой стоит
`✅ **3) начального сегмента аксона**`. Вариантов ответа в файле нет — они в
базе, поэтому скрипт не создаёт вопросы, а **ищет существующий** по тексту и
подставляет эталон, если он совпадает ровно с одним вариантом.

Так закрываются вопросы, которые сейчас помечены `missing`, потому что в старом
импорте ответ был перечнем или мусором.

    python3.13 tools/physiology/import_bank_answers.py [--apply]
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(r"C:\Users\MISTACEN\Desktop\вуз\06_Физиология\Тесты\05_Банк_тестов_294_с_ответами_и_пояснениями.md")
REPORT = ROOT / ".tmp" / "phys-bank-answers.json"

TASK_RE = re.compile(r"^\*\*(\d+)\.\s*(.+?)\*\*\s*$")
ANSWER_RE = re.compile(r"^✅\s*\*\*(\d+)\)\s*(.+?)\*\*")


ABBREV = [("ПД", "потенциалдействия"), ("ВПСП", "возбуждающийпостсинаптическийпотенциал"),
          ("ТПСП", "тормозныйпостсинаптическийпотенциал"), ("ЦНС", "центральнаянервнаясистема"),
          ("АХЭ", "ацетилхолинэстераза"), ("КОМТ", "катехолометилтрансфераза")]


def core(value: str) -> str:
    """Нормализация и раскрытие сокращений.

    В банке пишут «ПД», в базе — «потенциал действия»; без раскрытия тексты
    не совпадают, и 217 заданий выглядели отсутствующими.
    """
    v = unicodedata.normalize("NFKC", value or "").replace("ё", "е")
    for short, full in ABBREV:
        v = re.sub(rf"{short}", full, v)
    v = v.lower()
    v = re.sub(r"это", "", v)
    return re.sub(r"[^0-9a-zа-я]+", "", v)


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def parse_bank(text: str) -> list[dict]:
    items: list[dict] = []
    current: dict | None = None
    for line in text.splitlines():
        m = TASK_RE.match(line.strip())
        if m:
            current = {"num": int(m.group(1)), "text": m.group(2).strip(), "answer_num": None, "answer": None}
            items.append(current)
            continue
        a = ANSWER_RE.match(line.strip())
        if a and current is not None:
            current["answer_num"] = int(a.group(1))
            current["answer"] = a.group(2).strip()
    return [i for i in items if i["answer"]]


def main() -> int:
    ap = argparse.ArgumentParser(description="Эталоны физиологии из банка кафедры")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    bank = parse_bank(SRC.read_text(encoding="utf-8"))
    print(f"в банке: {len(bank)} заданий с эталоном")

    env = load_env()
    stats: Counter[str] = Counter()
    fixes: list[dict] = []

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, q.text, q.options, btrim(coalesce(q.answer, '')), q.answer_status
            from public.questions q join public.subjects s on s.id = q.subject_id
            where s.slug = 'physiology' and q.type = 'mcq'
        """)
        rows = cur.fetchall()

        by_text: dict[str, list[int]] = {}
        for idx, row in enumerate(rows):
            by_text.setdefault(core(row[1]), []).append(idx)

        for item in bank:
            key = core(item["text"])
            index = None
            for cand_key, idxs in by_text.items():
                if cand_key and (key in cand_key or cand_key in key) and abs(len(cand_key) - len(key)) <= 12:
                    index = idxs[0]
                    break
            if index is None:
                best_ratio, best_idx = 0.0, None
                for idx, row in enumerate(rows):
                    cand = core(row[1])
                    if not cand:
                        continue
                    ratio = difflib.SequenceMatcher(None, key, cand).ratio()
                    if ratio > best_ratio:
                        best_ratio, best_idx = ratio, idx
                if best_ratio >= 0.78:
                    index = best_idx
            if index is None:
                stats["нет такого вопроса в базе"] += 1
                continue
            qid, text, options, answer, status = rows[index]
            labels = [(o.get("label", "") if isinstance(o, dict) else str(o)) for o in options or []]
            hit = [l for l in labels if core(l) == core(item["answer"])]
            if len(hit) != 1:
                stats["ответ не совпал ровно с одним вариантом"] += 1
                continue
            if core(answer) == core(hit[0]) and status == "known":
                stats["уже верно"] += 1
                continue
            stats["исправить ответ"] += 1
            fixes.append({"id": str(qid), "num": item["num"], "was": answer[:60], "now": hit[0][:60],
                          "status_before": status})

        if args.apply:
            for f in fixes:
                cur.execute("update public.questions set answer = %s, answer_status = 'known' where id = %s",
                            (f["now"], f["id"]))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: правок {len(fixes)}")
    for k, v in stats.most_common():
        print(f"  {v:4d}  {k}")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps({"fixes": fixes, "stats": dict(stats)}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"отчёт: {REPORT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
