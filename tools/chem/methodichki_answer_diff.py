"""Сверка эталонов: ключ методички (otvety.md) против answer в прод-БД.

Источник истины — оцифрованная методичка. Печатает, сколько эталонов совпадает,
сколько расходится и сколько в БД пусто; примеры расхождений пишет в JSON.

    python3.13 tools/chem/methodichki_answer_diff.py            # только сводка
    python3.13 tools/chem/methodichki_answer_diff.py --json     # + файл расхождений
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import methodichki_gaps as mg  # noqa: E402

OUT = os.path.join(mg.ROOT, "data", "chemistry", "methodichki-2026-12-09", "answer-diff.json")


def comparable(value: str) -> str:
    """Грубое сравнение: строчные, без пунктуации, ё→е, «Б»≡«б»."""
    text = mg.norm(value)
    return text


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    db, _ = mg.load_db()
    keys = mg.parse_keys(os.path.join(mg.MD_DIR, mg.LIB, "otvety.md"))
    rows = {}
    for row in db:
        m = re.match(r"dvgmu-2016-p1-([\d.]+):(\d+)$", row.get("source_key") or "")
        if m:
            rows[(m.group(1), int(m.group(2)))] = row

    same = diff = empty = missing = 0
    diffs = []
    for (theme, num), key_answer in sorted(keys.items(), key=lambda kv: ([int(p) for p in kv[0][0].split(".")], kv[0][1])):
        row = rows.get((theme, num))
        if row is None:
            missing += 1
            continue
        db_answer = str(row.get("answer") or "").strip()
        if not db_answer:
            empty += 1
            continue
        # В ключе сборника — номер варианта или буква, в БД — текст ответа.
        # Поэтому сначала переводим ключ в текст варианта, а уже потом сравниваем.
        options = [str(o.get("label") or "") for o in (row.get("options") or [])]
        expected = []
        raw_key = str(key_answer).strip()
        if re.fullmatch(r"[1-9]+", raw_key) and options:
            expected = [options[int(ch) - 1] for ch in raw_key if int(ch) - 1 < len(options)]
        elif re.fullmatch(r"[А-ЯA-Z](?:\s*[,;]\s*[А-ЯA-Z])*", raw_key.upper()):
            letters = re.findall(r"[А-ЯA-Z]", raw_key.upper())
            alphabet = "АБВГДЕ"
            for letter in letters:
                idx = alphabet.index(letter) if letter in alphabet else -1
                if 0 <= idx < len(options) and options[idx] and options[idx] != letter:
                    expected.append(options[idx])
                else:
                    expected.append(letter)
        else:
            expected = [raw_key]
        a = " | ".join(comparable(e) for e in expected)
        b = comparable(db_answer)
        if a == b or (a and b and (a in b or b in a)) or any(
            comparable(e) and comparable(e) in b.split("|") for e in expected
        ):
            same += 1
            continue
        diff += 1
        diffs.append({
            "source_key": f"dvgmu-2016-p1-{theme}:{num}",
            "key": key_answer,
            "db": db_answer,
            "type": row.get("type"),
            "options": [o.get("label") for o in (row.get("options") or [])][:6],
        })

    print(f"номеров с ключом: {len(keys)}")
    print(f"  эталон совпадает : {same}")
    print(f"  эталон расходится: {diff}")
    print(f"  в БД пусто       : {empty}")
    print(f"  нет строки в БД  : {missing}")
    for item in diffs[:15]:
        print(f"  {item['source_key']}: ключ «{item['key'][:36]}» ≠ БД «{item['db'][:36]}»")

    if args.json:
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump({"generated_at": mg.datetime.now(mg.timezone.utc).isoformat(timespec="seconds"),
                       "counts": {"keys": len(keys), "same": same, "diff": diff,
                                  "empty": empty, "missing": missing},
                       "diffs": diffs}, fh, ensure_ascii=False, indent=1)
        print("\nрасхождения записаны:", OUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
