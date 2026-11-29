# -*- coding: utf-8 -*-
"""Сверка эталонных ответов методичек с банками тестов на сайте.

Методички (DOC/DOCX -> txt) содержат таблицы «№ — ответ». Сайт хранит те же
задания в public/content/physiology/*.json (banks[].questions[].answer либо
lessons[].tests[].questions[].answer). Скрипт разбирает таблицы ответов,
склеивает страничные обрывы и сравнивает по номерам.

Выход: data/physiology/manuals-2026-11-28/answers-diff.json + отчёт в stdout.
"""
import io
import json
import os
import re
import sys

TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SITE = os.path.join(REPO, "public", "content", "physiology")
OUTDIR = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28")

MANUALS = {
    "cns": ("src_Физиология_ЦНС_МБХ_для_практических_работ_и_самостоятельной_работы.txt", "cns.json"),
    "krov-endokrin": ("src_Физ.крови-эндМБХ_22.txt", "krov-endokrin.json"),
    "serdce-sosudistaya": ("src_Физиол._с.-с._с._для_МБХ_22.txt", "serdce-sosudistaya.json"),
    "vozbudimye-sistemy": ("src_Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.txt",
                           "vozbudimye-sistemy.json"),
}

ANS_HEAD = re.compile(r"^\s*(?:эталоны?\s+ответов.*|ответы на тестовые задания.*)$", re.I)
NUMBER_CELL = re.compile(r"^(\d{1,3})[.)]?$")


def read_lines(name):
    raw = io.open(os.path.join(TXT, name), encoding="utf-8-sig", errors="replace").read()
    return raw.replace("\r\n", "\n").split("\n")


def parse_answer_runs(lines):
    """Таблицы «№ — ответ», разобранные по ячейкам.

    Строка таблицы — чередование ячеек: номер, ответ, номер, ответ… Пустая
    ячейка ответа (в методичках такие есть, например «13» без ответа) не должна
    сдвигать разбор: регулярка по строке цеплялась за соседнюю колонку и
    теряла ключи. Новая таблица начинается, когда нумерация возвращается к 1.
    """
    tables: list[dict[int, str]] = []
    cur: dict[int, str] = {}
    collecting = False
    for line in lines:
        if ANS_HEAD.match(line):
            collecting = True
            continue
        if not collecting:
            continue
        if re.match(r"^\s*(?:тестовые задания|банк тестовых)", line, re.I):
            collecting = False
            continue
        cells = [cell.strip() for cell in line.split("\t")]
        pairs: list[tuple[int, str]] = []
        for index in range(0, len(cells) - 1, 2):
            cell_match = NUMBER_CELL.match(cells[index])
            if not cell_match:
                continue
            number = int(cell_match.group(1))
            answer = re.sub(r"[^\d,]", "", cells[index + 1]).strip(",")
            if 1 <= number <= 400 and answer:
                pairs.append((number, answer))
        if not pairs:
            continue
        # Новая таблица — когда снова встречается №1: разделы методички (и
        # эндокринный блок) начинают счёт заново. Откат номера не годится:
        # строки с пустой ячейкой начинаются со второй колонки.
        if cur and 1 in [number for number, _ in pairs]:
            tables.append(cur)
            cur = {}
        for number, answer in pairs:
            cur[number] = answer
    if cur:
        tables.append(cur)
    return tables


def site_answers(path):
    j = json.load(io.open(path, encoding="utf-8"))
    out = []
    for b in j.get("banks") or []:
        qs = sorted(b.get("questions") or [], key=lambda q: q.get("number", 0))
        out.append({"title": b.get("title", ""), "answers": [str(q.get("answer", "")) for q in qs],
                    "questions": qs})
    for lesson in j.get("lessons") or []:
        for t in lesson.get("tests") or []:
            qs = sorted(t.get("questions") or [], key=lambda q: q.get("number", 0))
            out.append({"title": "{0} · {1}".format(lesson.get("title", "")[:40], t.get("title", "")[:40]),
                        "answers": [str(q.get("answer", "")) for q in qs], "questions": qs})
    return [x for x in out if x["answers"]]


def pick_table(tables, numbers):
    """Таблица эталонов этого банка: максимальное пересечение по номерам.

    В одной методичке бывает несколько таблиц (разделы или отдельный
    эндокринный блок), поэтому выбираем по номерам, а не по порядку.
    """
    best, overlap = {}, -1
    wanted = set(numbers)
    for table in tables:
        common = len(wanted & set(table))
        if common > overlap:
            best, overlap = table, common
    return best


def norm(a):
    """Ответ — последовательность цифр.

    Эталон пишется и слитно («3651427», «15», «45»), и через запятую; цифры
    читаются по одной. Порядок сохраняется: для заданий на последовательность
    он и есть проверяемое.
    """
    return tuple(int(char) for char in re.findall(r"\d", str(a or "")))


def main():
    report = []
    diff_all = {}
    for slug, (txt_name, site_name) in MANUALS.items():
        tables = parse_answer_runs(read_lines(txt_name))
        site = site_answers(os.path.join(SITE, site_name))
        report.append("\n### {0}: таблиц эталонов {1}, банков на сайте {2}.".format(
            slug, len(tables), len(site)))
        diffs, only_site = [], []
        site_total = matched = 0
        all_numbers = set()
        used_tables = []
        # Ключи без задания у банков со своей нумерацией (кровь 1..263 +
        # эндокринный блок 1..121) нельзя объединять по номеру: №101 есть в обоих.
        extra_numbers = []
        # Таблицы и банки идут в одном порядке по методичке; если таблиц меньше
        # (один сквозной эталон на несколько разделов) — берём единственную.
        by_order = len(tables) >= len(site)
        # Своя таблица на каждый банк — только когда таблиц столько же, сколько
        # банков. Один сквозной эталон ЦНС (1..294) иначе давал бы каждому банку
        # ключи соседей как «без вопроса».
        separate = by_order and len(tables) == len(site)
        for index, bank in enumerate(site):
            questions = bank["questions"]
            numeric = [q for q in questions if not q.get("match")]
            letters = len(questions) - len(numeric)
            numbers = [q.get("number") for q in numeric]
            # Задания на соответствие проверяются по буквам, но номер у них
            # есть: иначе их ключи (122–131) считались бы ключами без задания.
            numbers_all = [q.get("number") for q in questions]
            site_total += len(numbers)
            table = tables[index] if by_order else pick_table(tables, numbers)
            used_tables.append(table)
            all_numbers.update(numbers_all)
            common = len(set(numbers) & set(table))
            matched += common
            missing_keys = sorted(n for n in table if n not in set(numbers_all))
            if separate:
                for number in missing_keys:
                    extra_numbers.append(number)
                    report.append("    ключ без вопроса: №{0} → {1}".format(number, table[number]))
            report.append("  банк «{0}»: вопросов {1}{2}, ключей сопоставлено {3}, без ключа {4}, ключей без вопроса {5}".format(
                bank["title"][:60], len(numbers), " (+{0} на соответствие)".format(letters) if letters else "",
                common, len([n for n in numbers if n not in table]),
                len(missing_keys) if separate else "—"))
            for q in numeric:
                number = q.get("number")
                if number not in table:
                    report.append("    без ключа: №{0} — {1}".format(number, (q.get("text") or "")[:110]))
                    only_site.append({"bank": bank["title"], "number": number, "question": q.get("text")})
                    continue
                if norm(q.get("answer", "")) != norm(table[number]):
                    diffs.append({"bank": bank["title"], "number": number, "manual": table[number],
                                  "site": str(q.get("answer", "")), "question": (q.get("text") or "")[:120]})
                    report.append("    расхождение №{0}: методичка {1} ≠ сайт {2} — {3}".format(
                        number, table[number], q.get("answer", ""), (q.get("text") or "")[:90]))
        # Когда таблиц меньше, чем банков, один сквозной эталон покрывает
        # несколько банков — тогда ключи без вопроса считаем по объединению,
        # иначе они продублируются в каждом банке.
        if separate:
            only_manual = sorted(set(extra_numbers))
        else:
            merged = {}
            for table in used_tables:
                for number, answer in table.items():
                    if number not in all_numbers:
                        merged.setdefault(number, answer)
            for number in sorted(merged):
                report.append("    ключ без вопроса: №{0} → {1}".format(number, merged[number]))
            only_manual = sorted(merged)
        report.append("  итого: вопросов {0}, ключей сопоставлено {1}, расхождений {2}, "
                      "(без ключа {3}, ключей без вопроса {4})".format(
                          site_total, matched, len(diffs), len(only_site), len(only_manual)))
        diff_all[slug] = {"manual_total": matched, "site_total": site_total,
                          "mismatches": diffs, "only_manual": only_manual,
                          "only_site": [item["number"] for item in only_site]}
    text = "\n".join(report)
    io.open(os.path.join(OUTDIR, "answers-diff.json"), "w", encoding="utf-8",
            newline="\n").write(json.dumps(diff_all, ensure_ascii=False, indent=1))
    io.open(os.path.join(OUTDIR, "answers-diff.txt"), "w", encoding="utf-8",
            newline="\n").write(text)
    print("ok")


if __name__ == "__main__":
    sys.exit(main())
