"""Второй проход по файлам, где извлечение не удалось: чинит путь и метод.

Причины провала разные, но в 81 из 94 случаев файл никуда не пропал — в инвентаре
путь побит при переносе (`C:\\Users\\...\\01_\\  \\_$      .doc`), и вместо файла
открывался огрызок имени. Здесь путь восстанавливается по имени файла внутри
папки «вуз», после чего текст снимается заново.

Отдельно: `.docx`, который «not a zip», — на самом деле старый `.doc`; для него
вызывается antiword. Старый `.ppt` без конвертера остаётся без текста (честно
помечается в индексе).

Запуск: python3.13 tools/vuz/repair.py [--apply]
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

import docx

TEXT_DIR = Path(".tmp/vuz-text")
ROOT = Path(r"C:\Users\MISTACEN\Desktop\вуз")


def slug(path: str) -> str:
    return re.sub(r"[^\w.-]+", "_", path.replace("\\", "/").split("вуз/")[-1])[:150]


def from_docx(path: Path) -> str:
    document = docx.Document(str(path))
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells))
    return "\n".join(parts)


def from_doc(path: Path) -> str:
    result = subprocess.run(["antiword", "-m", "UTF-8.txt", str(path)], capture_output=True, timeout=180)
    if result.returncode != 0 or not result.stdout:
        raise RuntimeError(result.stderr.decode("utf-8", "ignore")[:160] or "antiword: пусто")
    return result.stdout.decode("utf-8", "ignore")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    index_path = TEXT_DIR / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    by_name: dict[str, list[Path]] = {}
    for path in ROOT.rglob("*"):
        if path.is_file():
            by_name.setdefault(path.name.lower(), []).append(path)

    failed = [item for item in index if item.get("method") == "fail" and item["ext"] != ".pdf"]
    repaired = 0
    still = []
    for item in failed:
        name = Path(item["path"].replace("/", "\\")).name.lower()
        candidates = by_name.get(name) or []
        if not candidates:
            still.append((item["path"], "файла нет в папке"))
            continue
        # Предпочитаем файл в той же папке предмета.
        subject_part = item["path"].split("вуз")[-1].split("\\")[1] if "\\" in item["path"] else ""
        target = next((p for p in candidates if subject_part and subject_part in str(p)), candidates[0])
        try:
            if target.suffix.lower() == ".docx":
                try:
                    text = from_docx(target)
                except Exception:
                    text = from_doc(target)          # .docx, который на самом деле .doc
            elif target.suffix.lower() == ".doc":
                text = from_doc(target)
            else:
                text = target.read_text(encoding="utf-8", errors="ignore")
            if len(text.strip()) < 200:
                still.append((item["path"], "текста почти нет"))
                continue
            if args.apply:
                (TEXT_DIR / f"{slug(item['path'])}.txt").write_text(text, encoding="utf-8")
            item.update({"chars": len(text), "method": "repaired", "real_path": str(target)})
            repaired += 1
        except Exception as error:  # noqa: BLE001
            still.append((item["path"], str(error)[:120]))

    if args.apply:
        index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"починено: {repaired}, осталось без текста: {len(still)}")
    for path, reason in still[:10]:
        print(f"   - {Path(path.replace('/', chr(92))).name[:60]} — {reason}")


if __name__ == "__main__":
    main()
