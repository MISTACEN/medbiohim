#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Применение дословных эталонов к public/content/histology/*.json.

По умолчанию — dry-run: показывает, что было бы записано, ничего не меняя.
С `--apply` пишет JSON и кладёт резервные копии в .tmp/histology-answers/backup-<UTC>/.
Перед записью повторно проверяет, что вопрос всё ещё без ответа: если кто-то
уже заполнил его — пропускает и считает расхождением.

Запуск:
  python tools/histology/apply_missing_answers.py                # dry-run
  python tools/histology/apply_missing_answers.py --apply        # запись + backup
"""
from __future__ import annotations

import argparse
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CONTENT = REPO / "public" / "content" / "histology"
DEFAULT_CANDIDATES = REPO / ".tmp" / "histology-answers" / "candidates.json"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", type=Path, default=DEFAULT_CANDIDATES)
    parser.add_argument("--apply", action="store_true", help="записать изменения (иначе dry-run)")
    args = parser.parse_args()

    if not args.candidates.exists():
        raise SystemExit(f"нет файла кандидатов: {args.candidates} (сначала extract_missing_answers.py)")
    report = json.loads(args.candidates.read_text(encoding="utf-8"))
    candidates = [c for c in report.get("candidates") or [] if c.get("confidence") in ("verbatim", "duplicate")]
    if not candidates:
        print("кандидатов нет — писать нечего; пустые эталоны остаются без источника")
        return 0

    by_file: dict[str, list[dict]] = {}
    for candidate in candidates:
        by_file.setdefault(candidate["file"], []).append(candidate)

    backup_dir = REPO / ".tmp" / "histology-answers" / f"backup-{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}"
    changed: dict[str, dict] = {}
    applied = skipped = 0

    for filename, items in sorted(by_file.items()):
        path = CONTENT / filename
        data = json.loads(path.read_text(encoding="utf-8"))
        touched = False
        for item in items:
            try:
                bank = data["banks"][int(item["id"].split(":")[1])]
            except (KeyError, IndexError, ValueError):
                skipped += 1
                continue
            question = next((q for q in bank.get("questions") or [] if q.get("number") == item["number"]), None)
            if question is None or str(question.get("answer") or "").strip():
                skipped += 1
                continue
            answer = str(item.get("answer") or "").strip()
            if not answer:
                skipped += 1
                continue
            if args.apply:
                question["answer"] = answer
                question.setdefault("answer_source", item.get("source_file"))
            touched = True
            applied += 1
            print(f"{'ЗАПИСЬ' if args.apply else 'DRY   '} {item['id']} ← {item.get('source_file')}: {answer[:70]}")

        if touched:
            changed[filename] = data

    if args.apply and changed:
        backup_dir.mkdir(parents=True, exist_ok=True)
        for filename, data in changed.items():
            shutil.copy2(CONTENT / filename, backup_dir / filename)
            (CONTENT / filename).write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"бэкап: {backup_dir}")

    print(f"итого: {'записано' if args.apply else 'к записи'} {applied}, пропущено {skipped}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
