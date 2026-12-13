"""Триаж реестра багов: есть ли дефектный текст ещё в коде.

Читает открытые строки реестра, вытаскивает из описания цитаты UI-текста
(«…» и `…`) и ищет их в репозитории. Наличие цитаты = дефект, скорее всего,
жив; отсутствие = текст переписан или элемент удалён (но это не
доказательство — нужна проверка глазами).

    python3.13 tools/qa/registry_triage.py            # отчёт в stdout
    python3.13 tools/qa/registry_triage.py --json     # машиночитаемо
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
REGISTRY = pathlib.Path(r"C:\Users\MISTACEN\Documents\medbioDMfiles\medbio\05 Качество\Реестр багов.md")
QUOTE = re.compile(r"«([^»]{4,70})»|`([^`]{4,50})`")


def rows() -> list[dict]:
    text = REGISTRY.read_text(encoding="utf-8")
    out, seen = [], set()
    for line in text.splitlines():
        if not re.match(r"^\|\s*B-\d+\s*\|", line) or "| open |" not in line:
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) < 5 or cells[0] in seen:
            continue
        seen.add(cells[0])
        out.append({"id": cells[0], "sev": cells[1], "where": cells[3], "what": cells[4]})
    return out


def grep(pattern: str) -> int:
    """Сколько файлов в репозитории содержат строку (0 = нет в коде)."""
    result = subprocess.run(
        ["rg", "-F", "-l", "--no-messages", pattern, "src", "workers/api/src", "integrations", "public/content"],
        cwd=ROOT, capture_output=True, text=True, timeout=120,
    )
    return len([line for line in result.stdout.splitlines() if line.strip()])


def main() -> None:
    report = []
    for row in rows():
        quotes = [m.group(1) or m.group(2) for m in QUOTE.finditer(row["what"])]
        hits = []
        for quote in quotes:
            clean = quote.strip()
            if len(clean) < 5 or clean.lower() in {"все", "показать", "скрыть"}:
                continue
            hits.append({"quote": clean, "files": grep(clean)})
        verdict = "unknown"
        if hits:
            verdict = "жив" if any(h["files"] for h in hits) else "нет в коде"
        report.append({**row, "hits": hits, "verdict": verdict})

    if "--json" in sys.argv:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return

    alive = [r for r in report if r["verdict"] == "жив"]
    gone = [r for r in report if r["verdict"] == "нет в коде"]
    unknown = [r for r in report if r["verdict"] == "unknown"]
    print(f"всего открытых: {len(report)} | текст дефекта в коде: {len(alive)} | цитат в коде нет: {len(gone)} | без цитат: {len(unknown)}")
    print("\n— текст дефекта ещё в коде (проверять в первую очередь):")
    for row in alive[:25]:
        quote = next(h["quote"] for h in row["hits"] if h["files"])
        print(f"  {row['id']} {row['sev']}: {quote[:60]}  ← {row['where'][:40]}")
    print("\n— цитат в коде нет (вероятно исправлено, нужно подтвердить):")
    for row in gone[:25]:
        print(f"  {row['id']} {row['sev']}: {row['what'][:70]}")


if __name__ == "__main__":
    main()
