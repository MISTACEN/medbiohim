"""Граф vault: блоки, сироты, битые ссылки, дубли имён, устаревшие снимки."""
from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

VAULT = Path(r"C:\Users\MISTACEN\Documents\medbioDMfiles\medbio")
SKIP = {".obsidian", ".trash", "06_Attachments"}

files: list[Path] = []
for p in VAULT.rglob("*.md"):
    rel = p.relative_to(VAULT)
    if any(part in SKIP or part.startswith(".") for part in rel.parts):
        continue
    files.append(p)

stems: dict[str, list[Path]] = defaultdict(list)
for p in files:
    stems[p.stem].append(p)

# Вложения: Obsidian разрешает `![[картинка.png]]` по имени файла в любом месте
# vault, а не рядом с заметкой. Без этого такие ссылки попадали в «битые»
# (7 штук в аудите вёрстки, 11.12.2026), хотя файлы лежат в `06 Аудиты/.../shots`.
attachments = {
    p.stem
    for p in VAULT.rglob("*")
    if p.is_file() and p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".pdf"}
}

blocks: dict[str, int] = defaultdict(int)
for p in files:
    blocks[p.relative_to(VAULT).parts[0]] += 1

link_re = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
incoming: dict[str, int] = defaultdict(int)
broken: dict[str, list[str]] = defaultdict(list)
total_links = 0

for p in files:
    text = p.read_text(encoding="utf-8", errors="ignore")
    # Примеры ссылок в документации живут в обратных кавычках (`[[цель]]`,
    # `[[картинка.png]]`): это не ссылки, а текст. Без вырезания кода они
    # попадали в «битые» и мешали видеть настоящий разрыв графа.
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    text = re.sub(r"`[^`\n]*`", "", text)
    for raw in link_re.findall(text):
        # В таблицах Obsidian алиас экранируют: [[цель\|алиас]]. Хвостовой
        # обратный слэш не часть имени — раньше такие ссылки молча выпадали
        # из подсчёта (895 штук, 10.12.2026).
        target = raw.strip().rstrip("\\").strip()
        if not target:
            continue
        key = Path(target).stem if ("/" in target or "\\" in target) else target
        total_links += 1
        if key in stems or key in attachments or Path(key).stem in attachments:
            incoming[key] += 1
        else:
            broken[key].append(str(p.relative_to(VAULT)))

orphans = sorted(p.stem for p in files
                 if incoming.get(p.stem, 0) == 0 and p.stem not in ("INDEX", "hot"))
dupes = {k: [str(x.relative_to(VAULT)) for x in v] for k, v in stems.items() if len(v) > 1}
dated = sorted(p.stem for p in files if re.search(r"\d{2}\.\d{2}\.\d{4}", p.stem))

report = {
    "files": len(files),
    "blocks": dict(sorted(blocks.items(), key=lambda kv: -kv[1])),
    "links": total_links,
    "orphans_count": len(orphans),
    "orphans": orphans,
    "broken_count": len(broken),
    "broken": {k: v[:3] for k, v in sorted(broken.items(), key=lambda kv: -len(kv[1]))[:40]},
    "duplicate_names": dupes,
    "dated_snapshots": len(dated),
}
out = Path("data/vault-graph-2026-12-09.json")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")

print(f"заметок: {len(files)} | ссылок: {total_links} | сирот: {len(orphans)} | битых: {len(broken)} | дублей имён: {len(dupes)}")
print("по блокам:", ", ".join(f"{k}={v}" for k, v in report["blocks"].items()))
print("\nсироты (первые 25):")
for name in orphans[:25]:
    print("  -", name)
print("\nбитые ссылки (топ-12):")
for name, where in list(report["broken"].items())[:12]:
    print(f"  - [[{name}]] — из {len(broken[name])} заметок, напр. {where[0]}")
if dupes:
    print("\nдубли имён файлов:")
    for name, paths in dupes.items():
        print(f"  - {name}: {paths}")