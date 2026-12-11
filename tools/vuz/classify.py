"""Классификация извлечённых текстов «вуз» по содержанию, а не по папке.

Название папки врёт: в «Тестах» лежат конспекты, в «Прочем» — лекции. Поэтому
смотрим на текст и решаем по признакам:

* **тест с ответами** — есть строки «Ответ: N» или «Верный ответ», и заданий
  с вариантами не меньше пяти;
* **билеты/вопросы** — много нумерованных пунктов, но ответов нет;
* **лекция/конспект** — длинный связный текст;
* **презентация** — много слайдов;
* **таблица** — преобладают строки с разделителем « | »;
* **прочее/пусто** — меньше 500 знаков.

Выход: .tmp/vuz-classified.json (по файлу: класс, счётчики, оценка числа заданий)
"""

from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

TEXT_DIR = Path(".tmp/vuz-text")
ANSWER = re.compile(r"(?mi)^\s*(?:Ответ|Верный ответ|Эталон)\s*[:\-–]?\s*\S")
TASK = re.compile(r"(?m)^\s*\d{1,3}[.)]\s+\S")
OPTION = re.compile(r"(?m)^\s*\d{1,2}\)\s*\S")
SLIDE = re.compile(r"(?m)^--- слайд \d+ ---")


def classify(text: str) -> tuple[str, dict]:
    answers = len(ANSWER.findall(text))
    tasks = len(TASK.findall(text))
    options = len(OPTION.findall(text))
    slides = len(SLIDE.findall(text))
    rows = text.count(" | ")
    stats = {"chars": len(text), "answers": answers, "tasks": tasks, "options": options, "slides": slides, "rows": rows}
    if len(text) < 500:
        return "пусто/мусор", stats
    if slides >= 5:
        return "презентация", stats
    if answers >= 5 and tasks >= 5:
        return "тест с ответами", stats
    if tasks >= 10 and options >= 10 and answers < 5:
        return "тест без ответов", stats
    if rows >= 20 and rows * 40 > len(text) * 0.5:
        return "таблица", stats
    if tasks >= 10:
        return "вопросы/билеты", stats
    if len(text) >= 3000:
        return "лекция/конспект", stats
    return "прочее", stats


def main() -> None:
    index = json.loads((TEXT_DIR / "index.json").read_text(encoding="utf-8"))
    out: list[dict] = []
    for entry in index:
        name = re.sub(r"[^\w.-]+", "_", entry["path"].replace("\\", "/").split("вуз/")[-1])[:150]
        path = TEXT_DIR / f"{name}.txt"
        text = path.read_text(encoding="utf-8", errors="ignore") if path.exists() else ""
        kind, stats = classify(text)
        out.append({**entry, "kind": kind, **stats})
    Path(".tmp/vuz-classified.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    per_subject: dict[str, Counter] = defaultdict(Counter)
    for item in out:
        per_subject[item["subject"] or "(без предмета)"][item["kind"]] += 1
    print(f"файлов: {len(out)}\n")
    for subject, counts in sorted(per_subject.items(), key=lambda kv: -sum(kv[1].values())):
        print(f"{sum(counts.values()):4d}  {subject:22s} " + " · ".join(f"{k}: {v}" for k, v in counts.most_common()))

    tests = [item for item in out if item["kind"] in ("тест с ответами", "тест без ответов")]
    print(f"\nдокументов с заданиями: {len(tests)}; суммарно заданий по счётчику: {sum(i['tasks'] for i in tests)}")
    top = sorted(tests, key=lambda i: -i["tasks"])[:12]
    print("\nсамые крупные:")
    for item in top:
        print(f"  {item['tasks']:4d} заданий · {item['answers']:4d} ответов · {item['subject'] or '—':14s} {item['path'].split('вуз/')[-1][:70]}")


if __name__ == "__main__":
    main()
