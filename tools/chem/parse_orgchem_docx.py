"""Разбор методички по органической химии из docx: задания + таблицы ответов.

Зачем: на сайте химия должна быть один в один с методичкой — вопрос, варианты
и ответ. В docx лежит и то и другое: первая часть (задания с вариантами) и
раздел «ОТВЕТЫ» (таблицы «№ п/п / ответы», по три пары в строке).

Формат ответа в ключе неоднороден: для тестового контроля это номер варианта
(«3») или буква («Г»), для открытых заданий — текст («4-метил-1-фенилпентанол-2»).
Поэтому сохраняем ответ как есть, а разворачиваем в текст варианта уже при
сопоставлении с базой, когда известно, номер это или буква.

Запуск: python3.13 tools/chem/parse_orgchem_docx.py
Выход: data/chemistry/orgchem-docx-2026-12-11.json
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import docx
from docx.table import Table
from docx.text.paragraph import Paragraph

DOCX = Path("docs/methodichki/MEDBIOHIM-organic-chemistry-methodichki.docx")
OUT = Path("data/chemistry/orgchem-docx-2026-12-11.json")

THEME_RE = re.compile(r"^Тема\s+(\d+\.\d+)\.\s*(.+)$")
TASK_RE = re.compile(r"^(\d{1,3})\.\s*(.+)$")
OPT_RE = re.compile(r"^(\d{1,2})\)\s*(.+)$")
LETTERS = "АБВГДЕ"


def blocks_of(document: docx.Document) -> list[dict]:
    out: list[dict] = []
    for child in document.element.body.iterchildren():
        tag = child.tag.split("}")[-1]
        if tag == "p":
            text = Paragraph(child, document).text.strip()
            if text:
                out.append({"k": "p", "t": text})
        elif tag == "tbl":
            table = Table(child, document)
            rows = [[cell.text.strip() for cell in row.cells] for row in table.rows]
            if rows:
                out.append({"k": "tbl", "rows": rows})
    return out


def parse_key(blocks: list[dict]) -> dict[str, dict[str, str]]:
    """Таблицы раздела «ОТВЕТЫ»: тема → {номер задания: ответ}."""
    key: dict[str, dict[str, str]] = {}
    start = next(i for i, b in enumerate(blocks) if b.get("t") == "ОТВЕТЫ")
    theme = None
    for block in blocks[start:]:
        text = block.get("t")
        if text:
            if re.match(r"^ПРИЛОЖЕНИЯ", text):
                break
            m = THEME_RE.match(text)
            if m:
                theme = m.group(1)
                key.setdefault(theme, {})
            continue
        if theme is None:
            continue
        rows = block["rows"]
        header = [c.lower() for c in rows[0]]
        if not any("ответ" in c for c in header):
            continue
        # Пары колонок: (номер, ответ). Заголовок повторяется, поэтому идём
        # по индексам колонок «№ п/п» и берём следующую за ней ячейку.
        num_cols = [i for i, c in enumerate(header) if "№" in c]
        for row in rows[1:]:
            for index in num_cols:
                if index + 1 >= len(row):
                    continue
                num = row[index].strip().rstrip(".")
                answer = row[index + 1].strip()
                if num.isdigit() and answer:
                    key[theme].setdefault(num, answer)
    return key


def parse_tasks(blocks: list[dict]) -> dict[str, dict[str, dict]]:
    """Задания первой части: тема → номер → {text, options[]}."""
    tasks: dict[str, dict[str, dict]] = {}
    theme = None
    current = None
    for block in blocks[: next(i for i, b in enumerate(blocks) if b.get("t") == "ОТВЕТЫ")]:
        text = block.get("t")
        if not text:
            continue
        m = THEME_RE.match(text)
        if m and not text.isupper():
            theme = m.group(1)
            tasks.setdefault(theme, {})
            current = None
            continue
        if theme is None:
            continue
        option = OPT_RE.match(text)
        if option and current is not None:
            tasks[theme][current]["options"].append(option.group(2).strip())
            continue
        task = TASK_RE.match(text)
        if task:
            num = task.group(1)
            # Номера повторяются в разных подразделах темы; первый заход важнее.
            if num in tasks[theme]:
                current = None
                continue
            tasks[theme][num] = {"text": task.group(2).strip(), "options": []}
            current = num
            continue
        if current is not None and not tasks[theme][current]["options"]:
            # Строка после условия — формула или продолжение текста.
            tasks[theme][current]["text"] += " " + text
    return tasks


def resolve(answer: str, options: list[str]) -> tuple[str | None, str]:
    """Ответ ключа → текст варианта. Возвращает (текст|null, как разобрали)."""
    answer = answer.strip()
    if not answer:
        return None, "пусто"
    if answer.isdigit():
        index = int(answer)
        if 1 <= index <= len(options):
            return options[index - 1], "номер 1-based"
        return None, "номер вне вариантов"
    if len(answer) == 1 and answer in LETTERS:
        index = LETTERS.index(answer)
        if index < len(options):
            return options[index], "буква"
        return None, "буква вне вариантов"
    for option in options:
        if option.strip().lower() == answer.lower():
            return option, "текст совпал"
    return None, "текст вне вариантов"


def main() -> None:
    document = docx.Document(str(DOCX))
    blocks = blocks_of(document)
    key = parse_key(blocks)
    tasks = parse_tasks(blocks)

    resolved = 0
    unresolved = 0
    how: dict[str, int] = {}
    payload: dict[str, dict] = {}
    for theme, items in tasks.items():
        payload[theme] = {}
        for num, task in items.items():
            answer_raw = key.get(theme, {}).get(num)
            text, method = (None, "нет в ключе") if answer_raw is None else resolve(answer_raw, task["options"])
            how[method] = how.get(method, 0) + 1
            if text:
                resolved += 1
            else:
                unresolved += 1
            payload[theme][num] = {
                "num": num,
                "text": task["text"],
                "options": task["options"],
                "answer_raw": answer_raw,
                "answer": text,
                "how": method,
            }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")

    total = sum(len(v) for v in payload.values())
    print(f"тем: {len(payload)}, заданий: {total}")
    print(f"ответ развёрнут: {resolved}, не развёрнут: {unresolved}")
    for method, count in sorted(how.items(), key=lambda x: -x[1]):
        print(f"   {count:4d}  {method}")
    sample = payload.get("1.1", {})
    for num in list(sample)[:3]:
        item = sample[num]
        print(f"пример {num}: {item['text'][:50]} | вар={len(item['options'])} | ключ={item['answer_raw']} → {item['answer']}")


if __name__ == "__main__":
    main()
