#!/usr/bin/env python3
"""Переносит разборы из docs/physiology-explanations/*.md в контент практики.

Что делает:
  * контрольным вопросам, учебным и ситуационным задачам добавляет `answer`
    (подробный разбор) и `short` (краткая суть);
  * переносит в занятие позиции, которые в документе помечены
    «_(в методичке; на сайт ещё не перенесено)_» — их на сайте просто нет;
  * практическим работам добавляет `protocol` (протокол и вывод) и `short`.

Строки остаются строками, если разбора нет: UI понимает оба вида.

Использование:
    python tools/physiology/import_explanation_answers.py            # сухой прогон
    python tools/physiology/import_explanation_answers.py --apply    # записать JSON
    python tools/physiology/import_explanation_answers.py --report .tmp/answers-report.json
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MD_DIR = ROOT / "docs" / "physiology-explanations"
CONTENT = ROOT / "public" / "content" / "physiology"

TOPICS = [
    "vozbudimye-sistemy",
    "cns",
    "krov-endokrin",
    "serdce-sosudistaya",
    "dyhanie-vydelenie",
    "pishchevarenie-obmen",
    "sensornye-vnd",
]

# Явные подписи брака вёрстки, которые нельзя переносить в контент. Список
# ведётся вручную: каждый случай проверен глазами в отчёте импорта.
GARBLED_SIGNS = [
    "Общими моторную функцию",
    "показате- принципами",
]

MARKER = "на сайт ещё не перенесено"
SECTIONS = {
    "Контрольные": "questions",
    "Учебные": "tasks",
    "Ситуационные": "situational",
}


def clean(text: str) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", " ", text)
    # перенос слова через дефис («физиоло- гический») — склеиваем обратно
    text = re.sub(r"([а-яё])-\s+([а-яё])", r"\1-\2", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s*_\(в методичке; на сайт ещё не перенесено\)_", "", text)
    return text.strip()


def is_garbled(text: str) -> bool:
    """Отбраковка брака PDF — только по явным подписям склейки колонок.

    Правило намеренно узкое: эвристики по заглавным буквам и коротким фразам
    ловят имена собственные и обычные перечисления. Всё, что здесь не
    перечислено, попадает в контент и видно в отчёте --report.
    """
    return any(sign in text for sign in GARBLED_SIGNS)


def norm(text: str) -> str:
    return re.sub(r"\W+", "", text.lower())


def md_sections(topic: str) -> list[tuple[str, str]]:
    raw = (MD_DIR / f"{topic}-2026-11-28.md").read_text(encoding="utf-8")
    parts = re.split(r"(?m)^##\s+(.+)$", raw)
    heads = [(parts[i].strip(), parts[i + 1]) for i in range(1, len(parts), 2)]
    return [head for head in heads if not head[0].startswith("Тестовые задания (общие")]


def md_subsections(body: str) -> dict[str, str]:
    parts = re.split(r"(?m)^###\s+(.+)$", body)
    return {parts[i].strip(): parts[i + 1] for i in range(1, len(parts), 2)}


def parse_items(body: str) -> list[dict]:
    parts = re.split(r"(?m)^(\d+)\.\s+", body)
    items: list[dict] = []
    for index in range(1, len(parts), 2):
        number, chunk = int(parts[index]), parts[index + 1]
        answer = re.search(r"\*\*Ответ\.\*\*\s*(.+?)(?=\n\s*\*\*Кратко\.\*\*|\Z)", chunk, re.S)
        short = re.search(r"\*\*Кратко\.\*\*\s*(.+?)(?=\n\s*\*\*|\n\s*\d+\.\s|\Z)", chunk, re.S)
        text = clean(re.split(r"\*\*Ответ\.\*\*", chunk)[0])
        items.append(
            {
                "number": number,
                "text": text,
                "answer": clean(answer.group(1)) if answer else "",
                "short": clean(short.group(1)) if short else "",
                "marked": MARKER in chunk,
                "garbled": is_garbled(text),
            }
        )
    return items


def parse_practical(body: str) -> list[dict]:
    blocks = re.split(r"(?m)^\*\*(\d+)\.\s*(.+?)\*\*\s*$", body)
    works: list[dict] = []
    for index in range(1, len(blocks), 3):
        chunk = blocks[index + 2]
        protocol = re.search(r"\*\*Протокол и вывод\.\*\*\s*(.+?)(?=\n\s*\*\*Кратко\.\*\*|\Z)", chunk, re.S)
        short = re.search(r"\*\*Кратко\.\*\*\s*(.+?)(?=\n\s*\S|\Z)", chunk, re.S)
        works.append(
            {
                "number": int(blocks[index]),
                "title": blocks[index + 1].strip(),
                "protocol": clean(protocol.group(1)) if protocol else "",
                "short": clean(short.group(1)) if short else "",
            }
        )
    return works


def parse_test_blocks(topic: str) -> list[dict]:
    """Блоки тестовых заданий с разборами: номер, ключ, «Разбор» и «Кратко»."""
    raw = (MD_DIR / f"{topic}-2026-11-28.md").read_text(encoding="utf-8")
    parts = re.split(r"(?m)^(#{3}\s+Тестовые задания.*|##\s+Тестовые задания \(общие.*)$", raw)
    blocks: list[dict] = []
    for index in range(1, len(parts), 2):
        title = parts[index].strip("# ").strip()
        body = parts[index + 1] if index + 1 < len(parts) else ""
        chunks = re.split(r"(?m)^\*\*(\d+)\.\*\*\s*", body)
        questions = []
        for position in range(1, len(chunks), 2):
            number, chunk = int(chunks[position]), chunks[position + 1]
            answer = re.search(r"\*\*Ответ:\*\*\s*(.+)", chunk)
            if not answer:
                continue
            explanation = re.search(r"\*\*Разбор\.\*\*\s*(.+?)(?=\n\s*\*\*Кратко\.\*\*|\Z)", chunk, re.S)
            short = re.search(r"\*\*Кратко\.\*\*\s*(.+?)(?=\n\s*\*\*|\n\s*\d+\.\s|\Z)", chunk, re.S)
            questions.append(
                {
                    "number": number,
                    "answer": clean(answer.group(1)),
                    "explanation": clean(explanation.group(1)) if explanation else "",
                    "short": clean(short.group(1)) if short else "",
                }
            )
        blocks.append({"title": title, "questions": questions})
    return blocks


def answer_blocks(manual: dict, topic: str, report: dict) -> int:
    """Проставляет тестам разбор и краткую суть. Возвращает число обновлённых."""
    groups = [(group["title"], group["questions"]) for lesson in manual["lessons"] for group in lesson["tests"]]
    groups += [(bank["title"], bank["questions"]) for bank in manual["banks"]]
    updated = 0
    for block in parse_test_blocks(topic):
        title = norm(block["title"])[:30]
        group = next((questions for name, questions in groups if title and title in norm(name)), None)
        if group is None:
            group = next((questions for _, questions in groups if len(questions) == len(block["questions"])), None)
        if group is None:
            report["unmatched_blocks"].append(f"{topic}: {block['title'][:60]}")
            continue
        for parsed, question in zip(block["questions"], group):
            if parsed["explanation"]:
                question["explanation"] = parsed["explanation"]
            if parsed["short"]:
                question["short"] = parsed["short"]
            if parsed["explanation"] or parsed["short"]:
                updated += 1
    return updated


def item_text(item) -> str:
    return item["text"] if isinstance(item, dict) else item


def attach(items: list[dict], current: list, report: dict, field: str) -> list:
    """Сшивает разборы с текущими позициями и добавляет недостающие.

    Порядок берётся из документа: позиции идут как в методичке, поэтому
    «Задача 5» не уезжает в конец списка. Позиции контента, которых в
    документе нет, сохраняются и добавляются в конце.
    """
    result: list = []
    used: set[int] = set()
    for parsed in items:
        key = norm(parsed["text"])[:40]
        target = None
        if key:
            for index, existing in enumerate(current):
                if index in used:
                    continue
                if key in norm(item_text(existing))[:60]:
                    target = index
                    break
        if target is None and parsed["garbled"]:
            report["garbled"].append({"field": field, "text": parsed["text"][:80]})
            continue
        if target is None:
            if not parsed["text"] or len(parsed["text"]) < 12:
                continue
            result.append(
                {
                    "text": parsed["text"],
                    "answer": parsed["answer"],
                    "short": parsed["short"],
                }
            )
            report["added"] += 1
            report["added_items"].append({"field": field, "text": parsed["text"][:110]})
            continue
        used.add(target)
        existing = current[target]
        if isinstance(existing, str):
            if not parsed["answer"] and not parsed["short"]:
                result.append(existing)
                continue
            result.append({"text": existing, "answer": parsed["answer"], "short": parsed["short"]})
            report["answered"] += 1
        else:
            existing.setdefault("answer", parsed["answer"])
            existing.setdefault("short", parsed["short"])
            result.append(existing)
            report["answered"] += 1

    for index, existing in enumerate(current):
        if index not in used:
            result.append(existing)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="записать изменения в JSON")
    parser.add_argument("--report", type=str, default="", help="куда сохранить отчёт JSON")
    parser.add_argument("--show-added", action="store_true", help="напечатать добавленные позиции")
    args = parser.parse_args()

    report: dict = {
        "added": 0,
        "answered": 0,
        "protocols": 0,
        "explanations": 0,
        "garbled": [],
        "added_items": [],
        "unmatched_blocks": [],
        "topics": {},
    }

    for topic in TOPICS:
        path = CONTENT / f"{topic}.json"
        manual = json.loads(path.read_text(encoding="utf-8"))
        sections = md_sections(topic)
        if len(sections) != len(manual["lessons"]):
            raise SystemExit(
                f"{topic}: в документе {len(sections)} занятий, в контенте {len(manual['lessons'])}"
            )

        per_topic = {"added": 0, "answered": 0, "protocols": 0}
        for lesson, (_, body) in zip(manual["lessons"], sections):
            subs = md_subsections(body)
            for prefix, field in SECTIONS.items():
                name = next((key for key in subs if key.startswith(prefix)), None)
                if name is None:
                    continue
                before_add, before_ans = report["added"], report["answered"]
                lesson[field] = attach(parse_items(subs[name]), lesson[field], report, f"{topic}.{field}")
                per_topic["added"] += report["added"] - before_add
                per_topic["answered"] += report["answered"] - before_ans

            practical_name = next((key for key in subs if key.startswith("Практические")), None)
            if practical_name:
                parsed_works = parse_practical(subs[practical_name])
                for work in lesson["practical"]:
                    source = next((w for w in parsed_works if w["number"] == work["number"]), None)
                    if not source:
                        continue
                    if source["protocol"]:
                        work["protocol"] = source["protocol"]
                        per_topic["protocols"] += 1
                    if source["short"]:
                        work["short"] = source["short"]

        report["topics"][topic] = per_topic
        explanations = answer_blocks(manual, topic, report)
        report["explanations"] += explanations
        print(
            f"{topic:22} разборов к вопросам/задачам {per_topic['answered']:4}"
            f" | добавлено позиций {per_topic['added']:3}"
            f" | протоколов {per_topic['protocols']:3}"
            f" | разборов тестов {explanations:4}"
        )
        if args.apply:
            path.write_text(json.dumps(manual, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    report["protocols"] = sum(item["protocols"] for item in report["topics"].values())
    print()
    print(
        f"ИТОГО: разборов {report['answered']}, добавлено позиций {report['added']}, "
        f"протоколов {report['protocols']}, пропущено как мусор {len(report['garbled'])}"
    )
    for bad in report["garbled"]:
        print(f"  мусор ({bad['field']}): {bad['text']}")

    if args.show_added:
        print("\nдобавленные позиции:")
        for item in report["added_items"]:
            print(f"  [{item['field']}] {item['text']}")

    if args.report:
        target = ROOT / args.report if not Path(args.report).is_absolute() else Path(args.report)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"отчёт: {target}")

    if not args.apply:
        print("\nсухой прогон: JSON не изменён (добавьте --apply)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
