#!/usr/bin/env python3.13
"""Починка битых wiki-ссылок в vault: переименованные заметки → актуальные имена.

Vault живёт с 2026-11: заметки переименовывались и переезжали, а ссылки на
старые имена остались. Скрипт находит все `[[цель]]`, у которых нет файла,
ищет ближайшее существующее имя (по сходству ≥ порога) и переписывает ссылку.

Не трогает:
* `[[…]]` и прочие заглушки из шаблонов;
* ссылки, для которых нет похожего имени — такие остаются в отчёте.

    python3.13 tools/vault/fix_broken_links.py [--apply] [--min-ratio=0.86]
"""

from __future__ import annotations

import argparse
import difflib
import re
from collections import Counter, defaultdict
from pathlib import Path

VAULT = Path(r"C:\Users\MISTACEN\Documents\medbioDMfiles\medbio")
# В таблицах Obsidian экранирует разделитель: [[Имя\|алиас]] — хвостовой
# обратный слэш не часть имени, иначе каждая такая ссылка считалась битой.
LINK_RE = re.compile(r"\[\[([^\]|#]+?)\\?(?:\|[^\]]*)?\]\]")
SKIP = {"…", "...", "Оглавление", "TOC"}


def norm(value: str) -> str:
    return re.sub(r"[^\wа-яё]+", "", value.lower().replace("ё", "е"))


def main() -> int:
    ap = argparse.ArgumentParser(description="Починка битых ссылок vault")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--min-ratio", type=float, default=0.86)
    args = ap.parse_args()

    notes = [p for p in VAULT.rglob("*.md") if ".notion-sync" not in str(p).lower()]
    by_name = {p.stem: p for p in notes}
    names = list(by_name)
    norm_index: dict[str, list[str]] = defaultdict(list)
    for n in names:
        norm_index[norm(n)].append(n)

    broken: Counter[str] = Counter()
    pages: dict[str, list[Path]] = defaultdict(list)
    for p in notes:
        try:
            text = p.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        for m in LINK_RE.finditer(text):
            target = m.group(1).strip()
            if not target or target in SKIP:
                continue
            if (VAULT / f"{target}.md").exists() or by_name.get(target):
                continue
            broken[target] += 1
            pages[target].append(p)

    mapping: dict[str, str] = {}
    unresolved: list[tuple[str, int]] = []
    for target, count in broken.most_common():
        n = norm(target)
        best, best_ratio = None, 0.0
        for cand in norm_index.get(n, []):
            best, best_ratio = cand, 1.0
            break
        if best is None:
            for cand in names:
                ratio = difflib.SequenceMatcher(None, n, norm(cand)).ratio()
                if ratio > best_ratio:
                    best, best_ratio = cand, ratio
        if best and best_ratio >= args.min_ratio:
            mapping[target] = best
        else:
            unresolved.append((target, count))

    print(f"битых целей: {len(broken)} (ссылок {sum(broken.values())})")
    print(f"нашлось соответствие: {len(mapping)}; без пары: {len(unresolved)}")
    for old, new in list(mapping.items())[:15]:
        print(f"  «{old[:44]}» → «{new[:44]}»")

    if args.apply and mapping:
        changed = 0
        for p in notes:
            text = p.read_text(encoding="utf-8")
            original = text
            for old, new in mapping.items():
                text = text.replace(f"[[{old}]]", f"[[{new}]]")
                text = text.replace(f"[[{old}|", f"[[{new}|")
            if text != original:
                p.write_text(text, encoding="utf-8")
                changed += 1
        print(f"перезаписано заметок: {changed}")

    if unresolved:
        print("\nбез пары (остаются в отчёте):")
        for target, count in unresolved[:12]:
            print(f"  {count:2d}  «{target[:60]}»")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
