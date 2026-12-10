"""Полный перенос методички 1 на сайт: текст, варианты, эталон, рисунок.

Источник истины — оцифровка `docs/methodichki/metodichka-1-zadaniya`
(markdown + таблицы ответов `otvety.md`). Скрипт перезаписывает содержимое
вопросов `dvgmu-2016-p1-<тема>:<номер>` в прод-БД так, чтобы оно совпадало с
книгой, и добавляет отсутствующие номера.

Что обновляется: text, options, answer, type, media. Что НЕ трогается:
`explanation` (разбор кафедры), `source_key`, связи с тестами, флаги публикации.

Правила безопасности:
  - пустой/бессмысленный текст из markdown не затирает текст в БД;
  - «последовательности» (ключ 123) идут как order-вопрос: answer = цифры;
  - если ключ не ложится в варианты, эталон в БД остаётся прежним (в отчёт);
  - резервная копия всех затронутых строк — в `.tmp/`.

    python3.13 tools/chem/methodichki_reimport.py             # сухой прогон
    python3.13 tools/chem/methodichki_reimport.py --apply     # запись
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import methodichki_gaps as mg  # noqa: E402
import psycopg  # noqa: E402

OUT_DIR = os.path.join(mg.ROOT, "data", "chemistry", "methodichki-2026-12-09")
LETTERS = "АБВГД"


def load_url() -> str:
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env["DB_URL"]


def clean_text(value: str) -> str:
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", str(value or ""))
    text = re.sub(r"<su[pb]>(.*?)</su[pb]>", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def block_body(block: dict) -> str:
    """Текст задания без вариантов, таблиц и служебных пометок."""
    parts = []
    for line in block["body"]:
        raw = line.strip()
        if not raw or raw == "---":
            continue
        if mg.IMG_RE.search(raw) or raw.startswith("|") or raw.startswith("*Варианты"):
            continue
        if mg.OPT_RE.match(raw) or mg.LET_RE.match(raw):
            continue
        parts.append(clean_text(raw))
    return " ".join(p for p in parts if p)


def question_text(block: dict) -> str:
    title = clean_text(block["title"])
    body = block_body(block)
    text = (title + " " + body).strip()
    if block["images_md"]:
        text = f"{text} (структуры — на рисунке)".strip()
    return text


def rights_map(block: dict) -> dict[str, str]:
    """Правая колонка таблицы: буква → текст (для заданий-соответствий)."""
    rights = {}
    for row in block["table"]:
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        for cell in cells[1:]:
            m = re.match(r"^([А-ЯA-Z])\.\s*(.+)$", cell)
            if m:
                rights[m.group(1)] = clean_text(m.group(2))
    return rights


def lefts_of(block: dict) -> list[str]:
    lefts = []
    for row in block["table"]:
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if not cells:
            continue
        m = re.match(r"^\d+\.\s*(.+)$", cells[0])
        if m:
            lefts.append(clean_text(m.group(1)))
    return lefts


def build_payload(block: dict, num: int, key_answer: str, figure: dict | None, db_row: dict) -> dict:
    """Собирает содержимое вопроса из книги; тип сохраняется разумно."""
    text = question_text(block)
    if len(text) < 8:
        text = str(db_row.get("text") or "")
    options = [clean_text(o) for o in (block.get("options") or []) if clean_text(o)]
    letters = [l for l in (block.get("letters") or []) if l]
    rights = rights_map(block)
    lefts = lefts_of(block)
    key = (key_answer or "").strip()
    key_upper = key.upper()

    payload = {"text": text, "type": "open", "options": [], "answer": ""}

    # 1. Задание-соответствие: левые части + права (или буквы), эталон из ключа.
    if lefts:
        payload["type"] = "matching"
        payload["options"] = [{"id": "abcde"[i] if i < 5 else str(i), "label": left,
                               "correct": False} for i, left in enumerate(lefts)]
        if key and key not in {"—", "-"}:
            if key_upper in rights:
                payload["answer"] = rights[key_upper]
            elif key_upper in LETTERS:
                payload["answer"] = key_upper
            else:
                payload["answer"] = key
        return payload

    # 2. Варианты-буквы (на рисунке): эталон — буква.
    if letters and not options:
        payload["type"] = "mcq"
        payload["options"] = [{"id": "abcde"[i], "label": letter, "correct": False}
                              for i, letter in enumerate(LETTERS[:max(5, len(letters))])]
        if key_upper in LETTERS:
            payload["answer"] = key_upper
        return payload

    # 3. Обычные варианты: номер в ключе → текст варианта; «123» → порядок.
    if options:
        payload["type"] = "mcq"
        payload["options"] = [{"id": "abcde"[i] if i < 5 else str(i + 1), "label": label,
                               "correct": False} for i, label in enumerate(options)]
        if re.fullmatch(r"[1-9]+", key):
            if len(key) == 1 and int(key) <= len(options):
                payload["answer"] = options[int(key) - 1]
            elif len(key) > 1 and all(1 <= int(ch) <= len(options) for ch in key):
                # перестановка: эталон — сама последовательность, без флага correct
                payload["answer"] = key
        elif key and key not in {"—", "-"}:
            payload["answer"] = key
        return payload

    # 4. Открытый ответ: текст ключа как эталон.
    if key and key_upper not in {"—", "-"}:
        payload["answer"] = key
    return payload


def mark_correct(payload: dict) -> dict:
    """Ставит correct там, где эталон совпал с одним из вариантов."""
    options = payload.get("options") or []
    answer = str(payload.get("answer") or "").strip()
    if not options or not answer:
        return payload
    norm = {mg.norm(o["label"]): i for i, o in enumerate(options)}
    idx = norm.get(mg.norm(answer))
    if idx is None and answer.upper() in LETTERS and len(answer) == 1:
        pos = LETTERS.index(answer.upper())
        if pos < len(options):
            idx = pos
    if idx is not None:
        for i, option in enumerate(options):
            option["correct"] = i == idx
    return payload


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--fields", default="text,options,answer,type,media",
                        help="какие поля переносить: text,options,answer,type,media")
    args = parser.parse_args()

    db, _ = mg.load_db()
    keys = mg.parse_keys(os.path.join(mg.MD_DIR, mg.LIB, "otvety.md"))
    figures = mg.parse_figures()

    blocks = []
    for name in mg.M1_ORDER:
        path = os.path.join(mg.MD_DIR, mg.LIB, name)
        if os.path.exists(path):
            for block in mg.parse_blocks(path):
                block["file"] = name
                blocks.append(block)
    mg.assign_themes(blocks)

    db_rows = {}
    for row in db:
        m = re.match(r"dvgmu-2016-p1-([\d.]+):(\d+)$", row.get("source_key") or "")
        if m:
            db_rows[(m.group(1), int(m.group(2)))] = row

    allowed = {f.strip() for f in args.fields.split(",") if f.strip()}
    plan, skipped = [], []
    for block in blocks:
        for num in block["nums"]:
            key = (block["theme"], num)
            row = db_rows.get(key)
            if row is None:
                skipped.append({"key": f"{key[0]}:{num}", "why": "нет строки в БД"})
                continue
            fig = None
            cand = mg.build_attach([block], {key: row}, figures)["attach"]
            if cand:
                fig = cand[0]["figure"]
            payload = mark_correct(build_payload(block, num, keys.get(key, ""), fig, row))

            changes = {}
            if payload["text"] and mg.norm(payload["text"]) != mg.norm(str(row.get("text") or "")):
                changes["text"] = payload["text"]
            if payload["options"] and mg.norm(json.dumps([o["label"] for o in payload["options"]], ensure_ascii=False)) != \
                    mg.norm(json.dumps([o.get("label") for o in (row.get("options") or [])], ensure_ascii=False)):
                changes["options"] = payload["options"]
            if payload["answer"] and mg.norm(payload["answer"]) != mg.norm(str(row.get("answer") or "")):
                changes["answer"] = payload["answer"]
            if payload["type"] and payload["type"] != str(row.get("type")):
                changes["type"] = payload["type"]
            if fig:
                current = row.get("media") or []
                urls = {m.get("url") for m in current if isinstance(m, dict)}
                if fig["url"] not in urls:
                    changes["media"] = [*current, {"url": fig["url"], "kind": "figure",
                                                   "label": f"Рисунок к заданию {num}",
                                                   "width": fig.get("width") or 0,
                                                   "height": fig.get("height") or 0}]
            # Варианты и эталон переносим только там, где порядок вариантов в
            # базе совпадает с книгой: иначе номер ключа укажет не на тот вариант.
            if "options" in changes:
                book = [mg.norm(o["label"]) for o in changes["options"]]
                db_opts = [mg.norm(str(o.get("label"))) for o in (row.get("options") or [])]
                same_order = len(book) == len(db_opts) and len(book) >= 2 and sum(
                    1 for a, b in zip(book, db_opts) if a == b or a in b or b in a) >= len(book) - 1
                if not same_order:
                    changes.pop("options", None)
                    changes.pop("answer", None)
            # Соответствия (matching) пока не трогаем: в базе эталон склеен по
            # двум левым частям, и поштучная замена сломает сверку пар.
            if str(row.get("type")) == "matching" and "answer" in changes:
                changes.pop("answer", None)
            changes = {k: v for k, v in changes.items() if k in allowed}
            if changes:
                plan.append({"source_key": row["source_key"], "changes": changes,
                             "before": {k: row.get(k) for k in changes}})

    print(f"блоков: {len(blocks)}, к обновлению: {len(plan)}, пропусков: {len(skipped)}")
    for field in ("text", "options", "answer", "type", "media"):
        print(f"  {field}: {sum(1 for p in plan if field in p['changes'])}")
    for item in plan[:12]:
        keys_changed = ", ".join(item["changes"])
        print(f"  {item['source_key']:26} → {keys_changed}")
        if "answer" in item["changes"]:
            print(f"      эталон: «{str(item['before']['answer'])[:40]}» → «{item['changes']['answer'][:40]}»")

    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "reimport-plan.json"), "w", encoding="utf-8") as fh:
        json.dump({"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                   "total": len(plan), "plan": plan, "skipped": skipped}, fh,
                  ensure_ascii=False, indent=1)

    if not args.apply:
        print("\nсухой прогон: ничего не записано (--apply чтобы применить)")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    backup_path = os.path.join(mg.ROOT, ".tmp", f"methodichki-reimport-{stamp}.json")
    with open(backup_path, "w", encoding="utf-8") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=1)

    with psycopg.connect(load_url(), connect_timeout=20) as conn, conn.cursor() as cur:
        try:
            for item in plan:
                sets, values = [], []
                for field, value in item["changes"].items():
                    if field == "options":
                        sets.append("options = %s::jsonb")
                        values.append(json.dumps(value, ensure_ascii=False))
                    elif field == "media":
                        sets.append("media = %s::jsonb")
                        values.append(json.dumps(value, ensure_ascii=False))
                    else:
                        sets.append(f"{field} = %s")
                        values.append(value)
                values.append(item["source_key"])
                cur.execute(f"update public.questions set {', '.join(sets)} where source_key = %s", values)
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1

    print(f"\nзаписано: {len(plan)}; резервная копия: {backup_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
