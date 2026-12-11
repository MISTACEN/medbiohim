"""Собирает 26 мёртвых соответствий химии из текста вопроса + ключа методички.

У этих заданий `options` пустой, а обе колонки лежат в `text` строкой:
`Окончание → Класс | 1:-аль; 2:-оат ↔ А:карбоновая кислота; Б:амин; …`.
Ключ к ним в базе не сохранён, но он есть в таблицах раздела «ОТВЕТЫ» docx:
у соответствий ответ — буква (А, Б, В…), и каждая буква относится к заданию
с номером из `source_key` (`local:1.1-6-7` → тема 1.1, задания 6 и 7).

Собираем: левые и правые части из текста, ответ — по буквам из ключа.
Запись только с `--apply`.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

import psycopg

BLOCKS = Path(".tmp/orgchem-blocks.json")
REPORT = Path(".tmp/chem-match-dead.json")
LETTERS = "АБВГДЕ"
THEME_RE = re.compile(r"^Тема\s+(\d+\.\d+)\.")


def load_keys() -> dict[str, dict[str, str]]:
    """Таблицы «№ п/п / ответ» → тема → {номер задания: ответ}."""
    blocks = json.loads(BLOCKS.read_text(encoding="utf-8"))
    start = next(i for i, b in enumerate(blocks) if b.get("t") == "ОТВЕТЫ")
    keys: dict[str, dict[str, str]] = {}
    theme = None
    for block in blocks[start:]:
        text = block.get("t")
        if text:
            if text.startswith("ПРИЛОЖЕНИЯ"):
                break
            m = THEME_RE.match(text)
            if m:
                theme = m.group(1)
                keys.setdefault(theme, {})
            continue
        if theme is None:
            continue
        rows = block["rows"]
        header = [cell.lower() for cell in rows[0]]
        if not any("ответ" in cell for cell in header):
            continue
        number_columns = [i for i, cell in enumerate(header) if "№" in cell]
        for row in rows[1:]:
            for index in number_columns:
                if index + 1 >= len(row):
                    continue
                num = row[index].strip().rstrip(".")
                answer = row[index + 1].strip()
                if num.isdigit() and answer:
                    keys[theme].setdefault(num, answer)
    return keys


def parse_text(text: str) -> tuple[list[str], list[str]] | None:
    """`… | 1:…; 2:… ↔ А:…; Б:…` → (левые, правые)."""
    if "↔" not in text:
        return None
    left_block, right_block = text.split("↔", 1)
    if "|" in left_block:
        left_block = left_block.split("|", 1)[1]
    lefts = []
    for part in left_block.split(";"):
        label = part.split(":", 1)[1].strip() if ":" in part else part.strip()
        if label:
            lefts.append(label)
    rights = []
    for part in right_block.split(";"):
        label = part.split(":", 1)[1].strip() if ":" in part else part.strip()
        if label:
            rights.append(label)
    if len(lefts) < 2 or len(rights) < 2:
        return None
    return lefts, rights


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

    keys = load_keys()
    stats: dict[str, int] = {}
    plan: list[dict] = []

    db = env()
    with psycopg.connect(db["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """select q.id, q.source_key, q.text, btrim(coalesce(q.answer,''))
                   from public.questions q join public.subjects s on s.id=q.subject_id
                   where s.slug='chemistry_organic_physical' and q.type='matching'
                     and (q.options is null or jsonb_array_length(q.options)=0)""",
            )
            rows = cur.fetchall()

        for qid, source_key, text, answer in rows:
            parsed = parse_text(text or "")
            if not parsed:
                stats["текст не разбирается"] = stats.get("текст не разбирается", 0) + 1
                continue
            lefts, rights = parsed
            m = re.match(r"^local:(\d+\.\d+)-([\d-]+)$", source_key or "")
            if not m:
                stats["нет темы и номеров в ключе"] = stats.get("нет темы и номеров в ключе", 0) + 1
                continue
            theme, numbers = m.group(1), m.group(2)
            nums = [part for part in numbers.split("-") if part]
            theme_keys = keys.get(theme, {})
            answers = [theme_keys.get(num, "") for num in nums]
            if not all(answers):
                stats["ответа нет в ключе"] = stats.get("ответа нет в ключе", 0) + 1
                continue
            correct = []
            ok = True
            for letter in answers:
                letter = letter.strip().upper()
                index = LETTERS.find(letter)
                if index < 0 or index >= len(rights) or len(letter) != 1:
                    ok = False
                    break
                correct.append(rights[index])
            if not ok or len(correct) != len(lefts):
                stats["буква вне правой колонки"] = stats.get("буква вне правой колонки", 0) + 1
                continue
            plan.append(
                {
                    "qid": str(qid),
                    "source_key": source_key,
                    "lefts": lefts,
                    "rights": rights,
                    "answers": answers,
                    "etalon": correct,
                }
            )
            stats["собрать заново"] = stats.get("собрать заново", 0) + 1

        if args.apply and plan:
            with conn.cursor() as cur:
                for item in plan:
                    payload = [{"id": chr(97 + i), "label": label, "side": "left"} for i, label in enumerate(item["lefts"])]
                    offset = len(payload)
                    for index, label in enumerate(item["rights"]):
                        payload.append({"id": chr(97 + offset + index), "label": label, "side": "right"})
                    cur.execute(
                        """update public.questions
                           set options=%s::jsonb, answer=%s, answer_status='known'
                           where id=%s""",
                        (
                            json.dumps(payload, ensure_ascii=False),
                            " | ".join(item["etalon"]),
                            item["qid"],
                        ),
                    )
            conn.commit()

    REPORT.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    for reason, count in sorted(stats.items(), key=lambda kv: -kv[1]):
        print(f"   {count:4d}  {reason}")
    print(f"{'записано' if args.apply else 'в плане'}: {len(plan)}")
    for item in plan[:3]:
        print(f"   {item['source_key']}: {item['lefts']} → {item['etalon']}")


if __name__ == "__main__":
    main()
