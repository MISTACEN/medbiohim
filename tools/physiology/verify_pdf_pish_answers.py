# -*- coding: utf-8 -*-
"""Сверка эталонов PDF-методички «Пищеварение и обмен» с банком сайта.

В этой методичке нет таблицы ответов: верный вариант помечен звёздочкой прямо
в тексте задания («3) пищеварительного конвейера*;»). Поэтому сверять можно
только по тексту задания, а не по номеру: нумерация в PDF начинается заново в
каждом разделе (общие вопросы, ротовая полость, желудок, поджелудочная железа
и печень, кишечник, обмен веществ, терморегуляция), а на сайте банк сквозной
1..374 в том же порядке. Задания сопоставляются по стему: первые 26 значимых
символов текста вопроса ищутся последовательно, начиная с предыдущей находки.

Звёздочка может стоять на строке-продолжении варианта (в PDF текст варианта
переносится), поэтому вариант собирается вместе с переносами, а звёздочка
ищется во всём собранном тексте варианта. Это важный случай: у №18 сайт и
методичка совпадают (2,3), и без учёта переносов скрипт «терял» второй ответ.

Выход: data/physiology/manuals-2026-11-28/pdf-pish-diff.json и отчёт в stdout.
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
       "Пищ.обмен toМБХ22.pdf")
PDF_TXT = os.path.join(TXT, "pdf-пищеварение.txt")
BANK = "pishchevarenie-obmen.json"

# Начало раздела тестовых заданий: до него идут задачи и контрольные вопросы.
START = "с эталонами ответов"

QRE = re.compile(r"^\s*(\d{1,3})\.\s+(\S.*)$")
OPT = re.compile(r"^\s*(\d{1,3})\s*[).;]\s*(.*)$")


# Заголовки разделов, которые в PDF приклеиваются к стему («рН слюны:
# Пищеварение в ротовой полости»).
HEADINGS = [
    "Пищеварение в ротовой полости",
    "Пищеварение в желудке",
    "Пищеварение в кишечнике",
    "Участие поджелудочной железы и печени в пищеварении",
    "Обмен веществ и энергии",
]

HOMOGLYPHS = str.maketrans("aceopxykmt hb".replace(" ", ""),
                           "асеорхукмтнв")


def norm(text):
    # В тексте PDF кириллица местами набрана латиницей («Откpытию», «сфинктеpа»);
    # без свёртки гомоглифов такие стемы не сопоставляются.
    text = text.lower().replace("ё", "е").translate(HOMOGLYPHS)
    return re.sub(r"[^а-яa-z0-9]+", "", text)


def digits(answer):
    return tuple(int(c) for c in re.findall(r"\d", str(answer or "")))


def extract():
    """Текст PDF (кириллица только с -enc UTF-8)."""
    os.makedirs(TXT, exist_ok=True)
    if not os.path.exists(PDF_TXT) or os.path.getmtime(PDF_TXT) < os.path.getmtime(PDF):
        subprocess.run(["pdftotext", "-enc", "UTF-8", "-layout", PDF, PDF_TXT],
                       check=True)
    raw = io.open(PDF_TXT, encoding="utf-8-sig", errors="replace").read()
    return raw[raw.find(START):].splitlines()


def anchor_lines(lines, questions):
    """Номер строки, с которой начинается стем каждого задания сайта."""
    text, owner = [], []
    for index, line in enumerate(lines):
        part = norm(line)
        text.append(part)
        owner.extend([index] * len(part))
    text = "".join(text)
    starts, pos = [], 0
    for question in questions:
        key = norm(question.get("text") or "")[:26]
        found = text.find(key, pos)
        if found < 0:
            raise SystemExit("не нашёл на странице задание №{0}: {1}".format(
                question.get("number"), (question.get("text") or "")[:60]))
        starts.append(owner[found])
        pos = found + len(key)
    return starts


def option_groups(lines, low, high):
    """Группы вариантов ответа в блоке строк [low; high).

    Новая группа начинается с варианта №1 — это либо само задание, либо
    следующее задание, которое на сайт не попало. Текст варианта склеивается
    с переносами, звёздочка ищется во всём варианте.
    """
    groups, group, current = [], [], None
    for line in lines[low + 1:high]:
        match = OPT.match(line)
        if match:
            number = int(match.group(1))
            if number == 1 and group:
                groups.append(group)
                group = []
            current = [number, "*" in match.group(2), match.group(2)]
            group.append(current)
        elif current is not None and line.strip():
            current[1] = current[1] or "*" in line
            current[2] = (current[2] + " " + line.strip()).strip()
    if group:
        groups.append(group)
    return groups


def missing_candidates(lines, site_text):
    """Задания методички, стема которых нет на сайте.

    Признак начала задания: номер с точкой, не вариант (варианты оканчиваются
    на «;»), и сразу за ним идёт вариант №1. Проверка эвристическая — список
    идёт в отчёт как «требует ручной сверки».
    """
    site_stems = [s for s in site_text.split("\n") if len(s) >= 18]
    found, last = [], -10
    for index, line in enumerate(lines):
        match = QRE.match(line)
        if not match or line.strip().endswith(";"):
            continue
        stem = match.group(2).strip()
        key = norm(stem)
        for heading in HEADINGS:
            key = key.replace(norm(heading), "")
        if len(key) < 12:
            continue
        # Стем может быть склеен с заголовком раздела («Реакция кишечного сока:
        # Пищеварение в кишечнике.»). Тогда стем сайта — подстрока ключа.
        if key[:40] in site_text or any(s in key for s in site_stems):
            continue
        nxt = index + 1
        while nxt < len(lines) and not lines[nxt].strip():
            nxt += 1
        if nxt >= len(lines):
            continue
        opt = OPT.match(lines[nxt])
        if not opt or int(opt.group(1)) != 1:
            continue
        if index - last < 4:
            continue
        found.append({"line": index, "stem": stem[:120]})
        last = index
    return found


def main():
    lines = extract()
    data = json.load(io.open(os.path.join(SITE, BANK), encoding="utf-8"))
    questions = data["banks"][0]["questions"]

    starts = anchor_lines(lines, questions)
    site_text = "\n".join(norm(q.get("text") or "") for q in questions)

    diffs, empty, groups_tail = [], [], 0
    for index, question in enumerate(questions):
        low = starts[index]
        high = starts[index + 1] if index + 1 < len(starts) else len(lines)
        groups = option_groups(lines, low, high)
        if not groups:
            empty.append(question.get("number"))
            continue
        groups_tail += len(groups) - 1
        stars = sorted({number for number, starred, _ in groups[0] if starred})
        manual = ",".join(str(number) for number in stars)
        if digits(question.get("answer")) != digits(manual):
            diffs.append({"number": question.get("number"),
                          "manual": manual, "site": str(question.get("answer") or ""),
                          "question": (question.get("text") or "")[:140]})

    missing = missing_candidates(lines, site_text)

    report = [
        "Заданий в банке: {0}; стемов найдено в PDF: {1}; без вариантов: {2}.".format(
            len(questions), len(starts), len(empty)),
        "Расхождений ответов: {0}.".format(len(diffs)),
        "Лишних групп вариантов внутри блоков (признак задания, обрезанного "
        "при переносе): {0}.".format(groups_tail),
        "Заданий методички, которых нет на сайте (эвристика, нужна ручная "
        "сверка): {0}.".format(len(missing)),
    ]
    for item in diffs:
        report.append("    расхождение №{0}: методичка {1} ≠ сайт {2} — {3}".format(
            item["number"], item["manual"] or "—", item["site"], item["question"]))
    for item in missing:
        report.append("    нет на сайте: строка {0} — {1}".format(
            item["line"], item["stem"]))

    os.makedirs(OUTDIR, exist_ok=True)
    payload = {"bank": BANK, "questions": len(questions), "empty": empty,
               "diffs": diffs, "missing": missing}
    io.open(os.path.join(OUTDIR, "pdf-pish-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(payload, ensure_ascii=False, indent=1) + "\n")

    out = os.getenv("PYTHONIOENCODING") or sys.stdout.encoding or "utf-8"
    print("\n".join(report).encode(out, "replace").decode(out))


if __name__ == "__main__":
    main()
