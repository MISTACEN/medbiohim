# -*- coding: utf-8 -*-
"""Разбор методичек по физиологии (DOC/DOCX -> txt) на секции.

Задача этого скрипта — не «идеальный импорт», а проверяемая инвентаризация:
для каждой методички находим занятия и внутри них блоки
(контрольные вопросы / ситуационные задачи / тесты / вопросы коллоквиума /
эталоны ответов), считаем позиции и сохраняем текст для последующей оцифровки.

Вход:  %TEMP%/phys/txt/*.txt  (получены LibreOffice/pdftotext, см. README подготовки)
Выход: data/physiology/manuals-2026-11-28/structure.json
       data/physiology/manuals-2026-11-28/parse-report.txt
"""
import io
import json
import os
import re
import sys

TXT = os.path.join(os.environ.get("TEMP", "/tmp"), "phys", "txt")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUTDIR = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28")

# slug методички -> (файл txt, человеческое название, семестр, часы)
MANUALS = [
    ("vozbudimye-sistemy", "src_Вводное_занятие_Физиология_возбудимых_систем_Для_практических_занятий.txt",
     "Физиология возбудимых систем", 3, 44),
    ("cns", "src_Физиология_ЦНС_МБХ_для_практических_работ_и_самостоятельной_работы.txt",
     "Физиология центральной нервной системы", 3, 37),
    ("krov-endokrin", "src_Физ.крови-эндМБХ_22.txt",
     "Физиология крови и эндокринной системы", 3, 40),
    ("serdce-sosudistaya", "src_Физиол._с.-с._с._для_МБХ_22.txt",
     "Физиология сердечно-сосудистой системы", 3, 40),
    ("dyhanie-vydelenie", "src_физиология_дых._-_выделения_МБХ-_23.txt",
     "Физиология дыхания и выделения", 3, 36),
    # pdf_*.txt для этих двух — старые дампы pdftotext без -enc UTF-8 (кириллица потеряна)
    ("pishchevarenie-obmen", "src_Пищ.обмен_toМБХ22.txt",
     "Физиология пищеварения и обмена веществ", 4, 48),
    ("sensornye-vnd", "src_Физиол.сенс.сист.ВНД23МБХWord_4.txt",
     "Физиология сенсорных систем и ВНД", 4, 40),
]

TOPIC = re.compile(r"^\s*(?:тема занятия\s*№?\s*\d+.*|занятие\s*№?\s*\d+.*|"
                   r"тема\s*занятия\s*№?\s*\d+.*|итоговое занятие.*|т[её]ма\s*\d+.*)$", re.I)
# Строки оглавления: длинный текст с номером страницы в конце.
TOC = re.compile(r"\s{3,}\d{1,3}\s*$")
HEAD_PATTERNS = [
    ("control_questions", re.compile(r"^\s*контрольные вопросы.*$", re.I)),
    ("situational", re.compile(r"^\s*(?:реши(?:те|ть)|решение)?\s*ситуационн\w* задач\w*.*$", re.I)),
    ("tests", re.compile(r"^\s*(?:банк тестовых заданий.*|тестовые задания.*|"
                         r"тестовая\w* задани\w*.*)$", re.I)),
    ("answers", re.compile(r"^\s*(?:эталоны?\s+ответов.*|ответы на тестовые задания.*)$", re.I)),
    ("colloquium", re.compile(r"^\s*(?:вопросы к коллоквиуму.*|"
                              r"контрольные вопросы к коллоквиуму.*|перечень вопросов.*)$", re.I)),
]
NUM_LINE = re.compile(r"^\s{0,8}(\d{1,3})\s*[.)]\s*\t?\s*(\S.*)$")
PAIR = re.compile(r"(\d{1,3})\s*[.)]?\s*\t\s*([\d][\d,\s]*)")
# Начало вопроса: номер 1..400 с точкой, отступ <=3 (в тестах варианты сдвинуты вправо),
# либо номер внутри строки после двух и более пробелов (свёрстанные в строку варианты).
Q_AT_LINE = re.compile(r"^ {0,3}(\d{1,3})\.\s+(?=\S)")
Q_INLINE = re.compile(r"[ \t]{2,}(\d{1,3})\.\s+(?=[A-ZА-ЯЁ«(\"'])")


def load_lines(name):
    raw = io.open(os.path.join(TXT, name), encoding="utf-8-sig", errors="replace").read()
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    return raw.split("\n")


def classify(line):
    s = line.strip()
    if not s or len(s) > 220:
        return None
    for kind, rx in HEAD_PATTERNS:
        if rx.match(line):
            return kind
    return None


def count_items(lines):
    """Счёт номеров-пунктов: монотонная последовательность 1,2,3... по началу строк."""
    expected, count, nums = 1, 0, []
    for line in lines:
        m = NUM_LINE.match(line)
        if not m:
            continue
        n = int(m.group(1))
        if n == expected:
            nums.append(n)
            expected += 1
            count += 1
    return count, nums


def count_questions(lines):
    """Число вопросов теста: монотонная цепочка 1,2,3... по началам вопросов."""
    last, count = 0, 0
    for line in lines:
        hits = []
        m = Q_AT_LINE.match(line)
        if m:
            hits.append(int(m.group(1)))
        for m in Q_INLINE.finditer(line):
            hits.append(int(m.group(1)))
        for n in hits:
            if n == last + 1:
                last = n
                count += 1
    return count


def parse_answers(lines):
    """Пары «номер -> ответ» из таблиц эталонов, разбитые на прогоны сброса нумерации."""
    runs, cur = [], {}
    for line in lines:
        if "\t" not in line and not re.search(r"\d\s+\d", line):
            continue
        pairs = PAIR.findall(line)
        if not pairs:
            continue
        for n, a in pairs:
            k = int(n)
            v = re.sub(r"[^\d,]", "", a).strip(",")
            if not v or k < 1 or k > 400:
                continue
            if k in cur and k == 1:
                runs.append(cur)
                cur = {}
            if k in cur:
                continue
            cur[k] = v
    if cur:
        runs.append(cur)
    return runs


def parse_manual(slug, fname, title, semester, hours):
    path = os.path.join(TXT, fname)
    if not os.path.exists(path):
        return {"slug": slug, "title": title, "file": fname, "error": "нет txt"}
    lines = load_lines(fname)
    lessons, sections = [], []
    cur_lesson = None
    cur_block = None

    def close_block():
        nonlocal cur_block
        if not cur_block:
            return
        body = cur_block["lines"]
        if cur_block["kind"] == "tests":
            cnt = count_questions(body)
            nums = []
        else:
            cnt, nums = count_items(body)
        cur_block["item_count"] = cnt
        cur_block["numbers"] = nums[:3] + ["…"] + nums[-3:] if cnt > 6 else nums
        cur_block["text_len"] = sum(len(x.strip()) for x in body)
        cur_block["text"] = [x.strip() for x in body if x.strip()]
        del cur_block["lines"]
        sections.append(cur_block)
        cur_block = None

    def new_lesson(name):
        nonlocal cur_lesson
        close_block()
        cur_lesson = {"title": name, "sections": []}
        lessons.append(cur_lesson)

    for line in lines:
        if TOPIC.match(line) and not TOC.search(line):
            new_lesson(line.strip()[:200])
            continue
        kind = classify(line)
        if kind:
            close_block()
            if cur_lesson is None:
                new_lesson("(до первого занятия)")
            cur_block = {"kind": kind, "heading": line.strip()[:200], "lines": [],
                         "lesson": cur_lesson["title"]}
            cur_lesson["sections"].append(len(sections))
            continue
        if cur_block is not None:
            cur_block["lines"].append(line)
    close_block()

    # ответы тянем отдельно по всей методичке: они идут отдельными таблицами
    ans_lines = []
    collecting = False
    for line in lines:
        if classify(line) == "answers":
            collecting = True
            continue
        if collecting and classify(line) in ("tests",) or (collecting and TOPIC.match(line)):
            collecting = False
        if collecting:
            ans_lines.append(line)
    answer_runs = parse_answers(ans_lines)

    for i, s in enumerate(sections):
        s["section_index"] = i
        if s["kind"] == "tests":
            runs = [r for r in answer_runs]
            # ответы привязываем по порядку тестовых секций
            tests_seen = [x for x in sections[:i + 1] if x["kind"] == "tests"]
            idx = len(tests_seen) - 1
            if idx < len(runs):
                keys = {str(k) for k in runs[idx]}
                s["answers_found"] = len(runs[idx])
                s["answers_cover"] = sum(1 for n in range(1, s["item_count"] + 1) if str(n) in keys)
            else:
                s["answers_found"] = 0
                s["answers_cover"] = 0
    return {
        "slug": slug, "title": title, "file": fname, "semester": semester, "hours": hours,
        "lines": len(lines), "lessons": lessons, "sections": sections,
        "answer_runs": [len(r) for r in answer_runs],
    }


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    data = {"generated": "2026-11-28", "source": "C:/Users/MISTACEN/Desktop/вуз/06_Физиология",
            "manuals": []}
    rep = io.StringIO()
    for slug, fname, title, semester, hours in MANUALS:
        m = parse_manual(slug, fname, title, semester, hours)
        data["manuals"].append(m)
        rep.write(f"\n### {slug} — {title}\n")
        if m.get("error"):
            rep.write(f"  ОШИБКА: {m['error']}\n")
            continue
        rep.write(f"  строк {m['lines']}, занятий {len(m['lessons'])}, секций {len(m['sections'])}, "
                  f"таблиц ответов {len(m['answer_runs'])}\n")
        for s in m["sections"]:
            extra = ""
            if s["kind"] == "tests":
                extra = f" ответов {s.get('answers_found', 0)} покрыто {s.get('answers_cover', 0)}"
            rep.write(f"    [{s['kind']:<17}] {s['item_count']:4d}{extra}  "
                      f"{s['lesson'][:50]} | {s['heading'][:70]}\n")
    with io.open(os.path.join(OUTDIR, "structure.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    io.open(os.path.join(OUTDIR, "parse-report.txt"), "w", encoding="utf-8",
            newline="\n").write(rep.getvalue())
    print("ok", OUTDIR)


if __name__ == "__main__":
    sys.exit(main())
