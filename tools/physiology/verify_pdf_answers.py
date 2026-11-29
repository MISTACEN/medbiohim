# -*- coding: utf-8 -*-
"""Сверка эталонов PDF-методички (сенсорные системы, ВНД) с банками сайта.

В PDF методички таблица ответов напечатана в три колонки: «№ — ответ».
xpdf-извлечение с `-table` сохраняет физическую раскладку, поэтому строка
таблицы — это набор ячеек, разделённых двумя и более пробелами, а номер
вопроса всегда стоит первым в ячейке (либо это двузначное число: варианты
ответа в этой методичке не бывают больше 7).

Номера в таблице идут по колонкам, а не построчно (1, 10, 19 / 2, 11, 20 …),
поэтому номер определяется по значению, а не по позиции в строке.

Выход: data/physiology/manuals-2026-11-28/pdf-answers-diff.json и .txt.
"""
import io
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
OUTDIR = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28")
SITE = os.path.join(REPO, "public", "content", "physiology")

PDF = ("C:/Users/MISTACEN/Desktop/вуз/06_Физиология/Учебники и атласы/"
       "Физиол.сенс.сист.ВНД23МБХWord (4).pdf")
PDF_TXT = os.path.join(TXT, "pdf-сенсорные-таблица.txt")

sys.path.insert(0, HERE)
from verify_site_answers import norm, site_answers  # noqa: E402

SENS_HEAD = "Эталоны ответов на тестовые задания к разделу «Физиология"
PSY_HEAD = "Эталоны ответов к тестовым заданиям по разделу"
END_HEAD = "СОДЕРЖАНИЕ"


def extract():
    """Текст PDF в режиме таблиц (кириллица только с -enc UTF-8)."""
    os.makedirs(TXT, exist_ok=True)
    if not os.path.exists(PDF_TXT) or os.path.getmtime(PDF_TXT) < os.path.getmtime(PDF):
        subprocess.run(["pdftotext", "-enc", "UTF-8", "-table", PDF, PDF_TXT],
                       check=True)
    return io.open(PDF_TXT, encoding="utf-8-sig", errors="replace").read()


def parse_table(lines):
    """{номер: ответ} из строк таблицы «№ — ответ» в три колонки."""
    keys = {}
    for line in lines:
        cells = [c.strip() for c in re.split(r"\s{2,}", line.strip()) if c.strip()]
        if len(cells) < 2:
            continue  # пустая строка или одинокий номер страницы
        current = None
        for index, cell in enumerate(cells):
            is_number = bool(re.fullmatch(r"\d{1,3}", cell)) and (
                index == 0 or int(cell) >= 10)
            if is_number:
                current = int(cell)
                keys.setdefault(current, "")
                continue
            if current is None:
                continue
            keys[current] = (keys[current] + " " + cell).strip()
    return {number: re.sub(r"\s+", "", answer) for number, answer in keys.items()}


def main():
    text = extract()
    lines = text.splitlines()
    stripped = [line.strip() for line in lines]
    start = next(i for i, line in enumerate(stripped) if line.startswith(SENS_HEAD))
    psycho = next(i for i, line in enumerate(stripped)
                  if line.startswith(PSY_HEAD) and i > start)
    end = next(i for i, line in enumerate(stripped)
               if line == END_HEAD and i > psycho)
    sensory = parse_table(lines[start:psycho])
    behavior = parse_table(lines[psycho:end])

    report = ["Сенсорные системы: ключей {0} (1..128 — {1}); ВНД: ключей {2}.".format(
        len(sensory), "полный набор" if set(range(1, 129)) <= set(sensory) else "есть пропуски",
        len(behavior))]
    diff = {"sensory": sensory, "behavior": behavior, "banks": []}

    banks = site_answers(os.path.join(SITE, "sensornye-vnd.json"))
    # Первые два банка — разделы сенсорных систем (нумерация сквозная 1..128),
    # третий — психофизиология и ВНД со своей нумерацией 1..104. Ключи делим по
    # тем же границам, иначе соседний раздел числится «ключ без вопроса».
    sections = [(sensory, 1, 27), (sensory, 28, 128),
                (behavior, 1, max(behavior) if behavior else 0)]
    for index, bank in enumerate(banks):
        source, low, high = sections[index]
        table = {n: a for n, a in source.items() if low <= n <= high}
        questions = bank["questions"]
        numbers = [q.get("number") for q in questions]
        diffs, missing = [], []
        for q in questions:
            number = q.get("number")
            if number not in table:
                missing.append({"number": number, "question": (q.get("text") or "")[:140]})
                continue
            if norm(q.get("answer", "")) != norm(table[number]):
                diffs.append({"number": number, "manual": table[number],
                              "site": str(q.get("answer", "")),
                              "question": (q.get("text") or "")[:140]})
        extra = sorted(n for n in table if n not in set(numbers))
        report.append("\n### банк «{0}»: вопросов {1}, ключей сопоставлено {2}, "
                      "без ключа {3}, ключей без вопроса {4}, расхождений {5}".format(
                          bank["title"][:60], len(numbers), len(numbers) - len(missing),
                          len(missing), len(extra), len(diffs)))
        for item in missing:
            report.append("    без ключа: №{0} — {1}".format(item["number"], item["question"]))
        for number in extra:
            report.append("    ключ без вопроса: №{0} → {1}".format(number, table[number]))
        for item in diffs:
            report.append("    расхождение №{0}: методичка {1} ≠ сайт {2} — {3}".format(
                item["number"], item["manual"], item["site"], item["question"]))
        diff["banks"].append({"title": bank["title"], "missing": missing,
                              "extra": extra, "diffs": diffs})

    os.makedirs(OUTDIR, exist_ok=True)
    io.open(os.path.join(OUTDIR, "pdf-answers-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(diff, ensure_ascii=False, indent=1) + "\n")
    out = os.getenv("PYTHONIOENCODING") or sys.stdout.encoding or "utf-8"
    print("\n".join(report))
    print("\nвсего расхождений:", sum(len(b["diffs"]) for b in diff["banks"]),
          "| без ключа:", sum(len(b["missing"]) for b in diff["banks"]),
          "| ключей без вопроса:", sum(len(b["extra"]) for b in diff["banks"]))


if __name__ == "__main__":
    main()
