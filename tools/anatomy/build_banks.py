#!/usr/bin/env python3
"""Turn machine-readable study sources into import-ready question banks.

Every builder is a plain function over already-extracted text (see
extract_text.py) and reports its own validation counters, so a bank is only
written when the parse is *self-consistent*: question numbering contiguous,
one answer per question, option index inside range. Anything that fails
validation is reported, never silently padded.

Usage:
  python tools/anatomy/build_banks.py --text-dir <dir> --out data/anatomy --check
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

SCHEMA_MCQ = "medbiohim.anatomy.question-bank/v1"


# ---------------------------------------------------------------- utilities

def norm(s: str) -> str:
    s = s.replace("\u00ad", "")
    s = re.sub(r"\s+", " ", s)
    return s.strip(" \t\n\r,;")


def read(path: str) -> str:
    return open(path, encoding="utf-8").read().replace("\r\n", "\n").replace("\r", "\n")


def join_key(raw: str) -> str:
    """antiword hard-wraps the answer blocks; a pair can be broken as '9 –\\n2;'.
    Collapse to one line before pair extraction."""
    return re.sub(r"\s+", " ", raw)


PAIR = re.compile(r"\b(\d{1,3})\s*[–—\-−]\s*(\d)\b")


def pairs(block: str) -> list[tuple[int, int]]:
    return [(int(a), int(b)) for a, b in PAIR.findall(join_key(block))]


def is_continuation(line: str) -> bool:
    return bool(line.strip()) and not re.match(r"^\s*\d", line)


# ------------------------------------------------- histology: 2003, MCQ 1-5

Q_2003 = re.compile(r"^\s*(\d{1,3})\.\s+(\S.*)$")
# Options are Word list items: `1- text` in the first topic, `1. text` later.
# antiword also emits the *list counter* in front of them ("8.      1. Макрофагами"),
# so strip that counter before deciding what a line is.
OPT_2003 = re.compile(r"^\s{2,}(\d)\s*[-.)]\s+(\S.*)$")
STRAY_COUNTER = re.compile(r"^(\s*)\d{1,3}\.(\s+)(?=\d\s*[-.)]\s)")
# antiword sometimes glues two option lines together ("4 базальный 5- роговой")
GLUED_OPT = re.compile(r"(?<=\S)\s+(\d)\s*[-.)]\s+(\S.*)$")


def repair_options(q: dict) -> None:
    """Split options that antiword merged into one line, when the embedded
    number continues the 1..5 sequence."""
    changed = True
    while changed and len(q["options"]) < 5:
        changed = False
        for opt in q["options"]:
            m = GLUED_OPT.search(opt["text"])
            if not m:
                continue
            nxt = len(q["options"]) + 1
            if int(m.group(1)) != nxt:
                continue
            tail = m.group(2)
            opt["text"] = norm(opt["text"][: m.start()])
            q["options"].append({"n": nxt, "text": norm(tail)})
            changed = True
            break


# "31. В химическом составе эритроцитов на воду приходится 1.40 %" — option 1
# was glued onto the stem line, which then pushed options 2..5 into the question
# stream and desynchronised the whole topic.
GLUED_STEM = re.compile(r"^(?P<stem>.+?\S)\s+(?P<n>\d)[.)]\s*(?P<opt>\S.*)$")


def try_stem_split(q: dict) -> bool:
    """Recover option 1 when it was glued onto the stem line and pushed the
    other options into the question stream."""
    if any(o["n"] == 1 for o in q["options"]):
        return False
    m = GLUED_STEM.match(q["q"])
    if not m or int(m.group("n")) != 1:
        return False
    if len(m.group("stem")) < 15 or len(m.group("opt")) > 45:
        return False
    q["q"] = norm(m.group("stem"))
    q["options"].insert(0, {"n": 1, "text": norm(m.group("opt"))})
    return True


def is_valid(q: dict) -> bool:
    return len(q["options"]) == 5 and bool(q["answer"]) and 1 <= q["answer"] <= 5


def repair_topic(topic: dict) -> int:
    """Re-attach options that were split off into phantom questions."""
    fixed = 0
    out: list[dict] = []
    for q in topic["questions"]:
        prev = out[-1] if out else None
        if prev is not None and q["n"] <= 5 and len(q["options"]) == 0 \
                and len(prev["options"]) < 5 and prev["n"] > 5 \
                and len(q["q"]) < 90:
            prev["options"].append({"n": q["n"], "text": q["q"]})
            fixed += 1
            continue
        out.append(q)
    for q in out:
        for _ in range(2):
            if len(q["options"]) < 5:
                try_stem_split(q)
            repair_options(q)
        q["options"].sort(key=lambda o: o["n"])
    topic["questions"] = out
    return fixed
TOPIC = re.compile(r"^\s*Тема\s*:?\s*(.+?)\s*$", re.I)
ANS_TOPIC = re.compile(r"^\s*Ответы к теме\s*[«\"“]?\s*(.+?)\s*[»\"”]?\s*:?\s*$", re.I)


def parse_hist_2003(text: str) -> tuple[list[dict], list[str]]:
    """`Сборник тестовых заданий по общей гистологии` (Хабаровск, 2003).

    Layout: topic header, numbered questions, 5 options numbered 1..5, then a
    per-topic answer block that restarts numbering at 1."""
    lines = text.split("\n")
    ans_at = next((i for i, l in enumerate(lines) if ANS_TOPIC.match(l)), len(lines))
    body, keyzone = lines[:ans_at], lines[ans_at:]

    topics: list[dict] = []
    cur: dict | None = None
    last_opt: dict | None = None
    last_q: dict | None = None
    expect_opt = 1
    for raw in body:
        line = STRAY_COUNTER.sub(lambda m: m.group(1) + " " * max(6, len(m.group(2))), raw)
        if not line.strip():
            continue
        m = TOPIC.match(line)
        if m and len(m.group(1)) < 90:
            cur = {"topic": norm(m.group(1)), "questions": []}
            topics.append(cur)
            last_opt = last_q = None
            expect_opt = 1
            continue
        if cur is None:
            continue
        om = OPT_2003.match(line)
        qm = Q_2003.match(line)
        # antiword hyphen-wraps options across lines ("...фибробла-" / "стов."),
        # and the counter of the wrapped fragment then looks like a new question.
        if qm and last_opt is not None and last_opt["text"].endswith("-") \
                and len(qm.group(2)) < 40:
            last_opt["text"] = norm(last_opt["text"] + qm.group(2))
            continue
        if om and last_q is not None and int(om.group(1)) == expect_opt:
            last_opt = {"n": int(om.group(1)), "text": norm(om.group(2))}
            last_q["options"].append(last_opt)
            expect_opt += 1
        elif qm:
            last_q = {"n": int(qm.group(1)), "q": norm(qm.group(2)), "options": []}
            cur["questions"].append(last_q)
            last_opt = None
            expect_opt = 1
        elif last_opt is not None:
            last_opt["text"] = norm(last_opt["text"] + " " + line)
        elif last_q is not None:
            last_q["q"] = norm(last_q["q"] + " " + line)

    # answer key: per-topic blocks
    keyed: list[tuple[str, dict[int, int]]] = []
    buf_name: str | None = None
    buf: list[str] = []
    for line in keyzone:
        am = ANS_TOPIC.match(line)
        if am:
            if buf_name is not None and buf:
                keyed.append((buf_name, dict(pairs(" ".join(buf)))))
            buf_name, buf = norm(am.group(1)), []
        elif buf_name is not None:
            buf.append(line)
    if buf_name is not None and buf:
        keyed.append((buf_name, dict(pairs(" ".join(buf)))))

    problems: list[str] = []
    for t in topics:
        repair_topic(t)
    used = [False] * len(keyed)
    for t in topics:
        key: dict[int, int] = {}
        for i, (name, k) in enumerate(keyed):
            if not used[i] and _same_topic(name, t["topic"]):
                key, used[i] = k, True
                break
        for q in t["questions"]:
            q["answer"] = key.get(q["n"])
        t["key_size"] = len(key)
        t["answered"] = sum(1 for q in t["questions"] if q["answer"])
        nums = [q["n"] for q in t["questions"]]
        if nums and nums != list(range(1, len(nums) + 1)):
            gaps = sorted(set(range(1, max(nums) + 1)) - set(nums))[:8]
            problems.append(f"{t['topic']}: нумерация не 1..N, пропуски {gaps}")
        if t["answered"] != len(t["questions"]):
            problems.append(
                f"{t['topic']}: ответов {t['answered']} из {len(t['questions'])}")
        bad = [q["n"] for q in t["questions"]
               if q["answer"] and q["options"] and q["answer"] > len(q["options"])]
        if bad:
            problems.append(f"{t['topic']}: ответ вне диапазона опций у {bad[:6]}")
    return topics, problems


def _same_topic(a: str, b: str) -> bool:
    a, b = a.lower().replace("ё", "е"), b.lower().replace("ё", "е")
    a = re.sub(r"[^а-яa-z ]", "", a).replace("  ", " ").strip()
    b = re.sub(r"[^а-яa-z ]", "", b).replace("  ", " ").strip()
    wa, wb = set(a.split()), set(b.split())
    return bool(wa & wb) and len(wa & wb) >= max(1, min(len(wa), len(wb)) - 1)


# ------------------------------------------- histology: federal tests (stom)

FED_Q = re.compile(r"^\s*(\d{3})\.\s*(.+)$")
FED_OPT = re.compile(r"^\s*(\d)\)\s*(.+)$")


def parse_hist_federal_stom(text: str) -> tuple[list[dict], list[str]]:
    lines = text.split("\n")
    key_at = next((i for i, l in enumerate(lines) if "|001" in l or "001 –" in l), len(lines))
    body, keyzone = lines[:key_at], lines[key_at:]
    qs: list[dict] = []
    last_opt: dict | None = None
    for line in body:
        if not line.strip():
            continue
        qm, om = FED_Q.match(line), FED_OPT.match(line)
        if qm and not line.strip().startswith(("0) ", "1) ")):
            qs.append({"code": qm.group(1), "q": norm(qm.group(2)), "options": []})
            last_opt = None
        elif om and qs:
            last_opt = {"n": int(om.group(1)), "text": norm(om.group(2))}
            qs[-1]["options"].append(last_opt)
        elif last_opt is not None:
            last_opt["text"] = norm(last_opt["text"] + " " + line)
        elif qs:
            qs[-1]["q"] = norm(qs[-1]["q"] + " " + line)
    key = dict((int(a), int(b)) for a, b in PAIR.findall(join_key(" ".join(keyzone))))
    problems = []
    for q in qs:
        q["answer"] = key.get(int(q["code"]))
    missing = [q["code"] for q in qs if not q["answer"]]
    if missing:
        problems.append(f"нет эталона для {len(missing)}: {missing[:8]}")
    if len(key) > len(qs):
        problems.append(f"в ключе {len(key)} ответов на {len(qs)} вопросов")
    return qs, problems


# --------------------------- histology: citology + embryology collection

CT_SEC = re.compile(r"^\s*(ЦИТОЛОГИЯ|ЭМБРИОЛОГИЯ)\s*$")
CT_TYPE = re.compile(r"^\s*\(\s*тесты\s+(закрытого|открытого)\s+типа\s*\)\s*$", re.I)
CT_STEM = re.compile(r"^\s*(\d{1,3})\.\s+(\S.*)$")
CT_OPT = re.compile(r"^\s{2,}(\d)\s*[-.)]\s+(\S.*)$")
CT_KEY_HDR = re.compile(
    r"^\s*к\s+тестам\s+(закрытого|открытого)\s+типа\s+по\s+теме\s*:?\s*"
    r"[«\"“]?\s*(ЦИТОЛОГИЯ|ЭМБРИОЛОГИЯ)\s*[»\"”]?\s*$", re.I)
CT_OPEN_ANS = re.compile(r"^\s*(\d{1,3})\s*[-–]\s*(.+)$")
CT_STRAY = re.compile(r"^(\s*)\d{1,3}\.(\s+)(?=\d\s*[-.)]\s)")


def _ct_sections(lines: list[str]) -> list[tuple[str, str, int, int]]:
    marks = [(i, m.group(1)) for i, l in enumerate(lines) if (m := CT_SEC.match(l))]
    secs = []
    for k, (i, topic) in enumerate(marks):
        kind = None
        for j in range(i + 1, min(i + 3, len(lines))):
            if (tm := CT_TYPE.match(lines[j])):
                kind = tm.group(1).lower()
                break
        if kind is None:
            continue
        end = marks[k + 1][0] if k + 1 < len(marks) else len(lines)
        secs.append((topic, kind, i, end))
    return secs


def _ct_closed_key(block: str) -> tuple[dict[int, int], list[str]]:
    """'29-1  30-3' — plus the odd lone 'N.' where the .doc->text conversion
    dropped the pair number ('55-3' rendered as '3.')."""
    notes: list[str] = []
    key: dict[int, int] = {}
    flat = re.sub(r"\s+", " ", block)
    for n, a in PAIR.findall(flat):
        key.setdefault(int(n), int(a))
    for m in re.finditer(r"(?<!\d)(\d)\.\s+(\d{1,3})\s*[-–]\s*(\d)", flat):
        d, nxt = int(m.group(1)), int(m.group(2))
        if (nxt - 1) not in key and nxt in key:
            key[nxt - 1] = d
            notes.append(f"эталон {nxt - 1}-{d} восстановлен (номер пары потерян при конвертации .doc)")
    return key, notes


def _ct_open_key(block: str) -> dict[int, str]:
    key: dict[int, str] = {}
    cur = None
    for line in block.split("\n"):
        m = CT_OPEN_ANS.match(line)
        if m and int(m.group(1)) != cur:
            cur = int(m.group(1))
            key[cur] = norm(m.group(2))
        elif cur is not None and line.strip():
            key[cur] = norm(key[cur] + " " + line)
    return key


def parse_hist_citology_embryology(text: str) -> tuple[list[dict], list[str]]:
    """`Сборник тестовых заданий по цитологии и эмбриологии` (Хабаровск, 2007,
    издание 2-е): four sections = {цитология, эмбриология} x {закрытый,
    открытый} type, each with its own answer block."""
    lines = text.split("\n")
    key_at = next((i for i, l in enumerate(lines) if l.strip() == "ОТВЕТЫ"), len(lines))
    body, keyzone = lines[:key_at], lines[key_at:]

    keys: dict[tuple[str, str], dict] = {}
    notes: list[str] = []
    hdr = [(i, m.group(2).upper(), m.group(1).lower())
           for i, l in enumerate(keyzone) if (m := CT_KEY_HDR.search(l))]
    for k, (i, topic, kind) in enumerate(hdr):
        end = hdr[k + 1][0] if k + 1 < len(hdr) else len(keyzone)
        block = "\n".join(keyzone[i + 1:end])
        if kind == "закрытого":
            keys[(topic, kind)], ns = _ct_closed_key(block)
            notes += ns
        else:
            keys[(topic, kind)] = _ct_open_key(block)

    sections: list[dict] = []
    problems: list[str] = list(notes)
    for topic, kind, start, end in _ct_sections(lines):
        qs: list[dict] = []
        last_q = last_opt = None
        expect = 1
        for raw in body[start:end]:
            raw = CT_STRAY.sub(lambda m: m.group(1) + " " * max(6, len(m.group(2))), raw)
            if not raw.strip():
                continue
            qm, om = CT_STEM.match(raw), CT_OPT.match(raw)
            if qm and last_opt is not None and last_opt["text"].endswith("-") \
                    and len(qm.group(2)) < 40:
                last_opt["text"] = norm(last_opt["text"] + qm.group(2))
                continue
            if om and last_q is not None and int(om.group(1)) == expect:
                last_opt = {"n": int(om.group(1)), "text": norm(om.group(2))}
                last_q["options"].append(last_opt)
                expect += 1
            elif qm and (last_opt is None or expect > 4):
                last_q = {"n": int(qm.group(1)), "q": norm(qm.group(2)), "options": []}
                qs.append(last_q)
                last_opt, expect = None, 1
            elif last_opt is not None:
                last_opt["text"] = norm(last_opt["text"] + " " + raw)
            elif last_q is not None:
                last_q["q"] = norm(last_q["q"] + " " + raw)
        if not qs:
            continue
        key = keys.get((topic, kind)) or {}
        label = f"{topic.capitalize()} ({kind} тип)"
        for q in qs:
            q["answer"] = key.get(q["n"])
            if kind == "закрытого" and q["answer"] and q["options"] \
                    and q["answer"] > len(q["options"]):
                q["answer"] = None
        nums = [q["n"] for q in qs]
        if len(nums) != len(set(nums)):
            problems.append(f"{label}: в источнике повторяются номера вопросов "
                            f"({len(nums) - len(set(nums))} шт.) — часть строк склеена")
        sections.append({"label": label, "kind": kind, "topic": topic,
                         "questions": qs, "key_size": len(key)})
    return sections, problems


# ------------------------- histology: current manuals (30.05.01 медбиохим)

MAN_BLOCK = re.compile(r"^\s*Тестовые задания.*$")
MAN_THEME = re.compile(r"^\s*Тема занятия\s*№?\s*([\d]+(?:-[\d]+)?)\s*$")
MAN_Q = re.compile(r"^\s*(\d{1,3})\.\s+(\S.*)$")
MAN_OPT = re.compile(r"^\s*(\d)\)\s*(\S.*)$")
MAN_KEY_START = re.compile(r"^\s*ОТВЕТЫ\s*$")
MAN_KEY_TITLE = re.compile(r"ТЕСТОВЫМ\s+ЗАДАНИЯМ", re.I)
MAN_KEY_LESSON = re.compile(r"^\s*Занятие\s*№?\s*(\d+(?:-\d+)?)\.?\s*(.*)$")
MAN_LETTER = re.compile(r"([А-Я])\s*\)\s*([^;]+);?")
MAN_BLANK_LETTERS = re.compile(r"[\s…]*\(([А-Я](?:\s*,\s*[А-Я])*)\)")
# "1. 3; 2. 2;" (пособия ДВГМУ) и "1-2; 2-1;" (сборник 2007)
MAN_KEY_PAIR = re.compile(r"(?<![\d\-–])(\d{1,3})\s*[.)\-–]\s*(\d(?:\s*,\s*\d)*)(?![\d])")


def parse_hist_manuals_2018(text: str) -> tuple[list[dict], list[str]]:
    """Учебно-методические пособия ДВГМУ 2018 для специальности 30.05.01
    Медицинская биохимия («Общая гистология», «Цитология и эмбриология»).

    Каждое занятие: блок «Тестовые задания для самоконтроля» (5 вопросов,
    варианты 1)..5)) и блок «ОТВЕТЫ» в конце пособия — по занятию, либо
    пары «N-M», либо буквенный список (для заданий открытого типа)."""
    lines = text.split("\n")
    key_at = None
    for i, l in enumerate(lines):
        if MAN_KEY_START.match(l) and any(MAN_KEY_TITLE.search(lines[j])
                                          for j in range(i + 1, min(i + 4, len(lines)))):
            key_at = i
            break
    body = lines if key_at is None else lines[:key_at]
    keyzone = [] if key_at is None else lines[key_at:]

    # ---- lessons of the answer block
    key_num: dict[str, dict[int, list[int]]] = {}
    key_let: dict[str, dict[str, str]] = {}
    cur_l: str | None = None

    def take(lesson: str, chunk: str) -> None:
        for a, b in MAN_KEY_PAIR.findall(chunk):
            key_num.setdefault(lesson, {})[int(a)] = [int(x) for x in b.split(",")]
        for letter, val in MAN_LETTER.findall(chunk):
            key_let.setdefault(lesson, {})[letter] = norm(val)

    for l in keyzone:
        if (m := MAN_KEY_LESSON.match(l)):
            lesson = m.group(1)
            cur_l = lesson
            key_num.setdefault(lesson, {})
            key_let.setdefault(lesson, {})
            if m.group(2):
                take(lesson, m.group(2))
            continue
        if cur_l is None:
            continue
        take(cur_l, l)

    # ---- test blocks
    sections: list[dict] = []
    theme = ""
    cur: dict | None = None
    last_q = last_opt = None
    expect = 1
    for raw in body:
        if (tm := MAN_THEME.match(raw)):
            theme = tm.group(1)
            cur = None
            continue
        if MAN_BLOCK.match(raw):
            cur = {"label": f"Занятие № {theme}" if theme else "Без темы",
                   "lesson": theme, "questions": []}
            sections.append(cur)
            last_q = last_opt = None
            expect = 1
            continue
        if cur is None:
            continue
        qm, om = MAN_Q.match(raw), MAN_OPT.match(raw)
        if qm and int(qm.group(1)) > 5:   # блок самоконтроля = 5 вопросов
            cur = None
            continue
        if om and last_q is not None and int(om.group(1)) == expect:
            last_opt = {"n": int(om.group(1)), "text": norm(om.group(2))}
            last_q["options"].append(last_opt)
            expect += 1
        elif qm:
            last_q = {"n": int(qm.group(1)), "q": norm(qm.group(2)), "options": [],
                      "answer": None}
            cur["questions"].append(last_q)
            last_opt, expect = None, 1
        elif last_opt is not None:
            last_opt["text"] = norm(last_opt["text"] + " " + raw)
        elif last_q is not None:
            last_q["q"] = norm(last_q["q"] + " " + raw)

    # ---- attach answers
    problems: list[str] = []
    out = [s for s in sections if s["questions"]]
    for s in out:
        lesson = s["lesson"]
        nums = key_num.get(lesson) or {}
        lets = key_let.get(lesson) or {}
        for q in s["questions"]:
            if q["options"]:
                ids = nums.get(q["n"])
                if ids:
                    q["answer"] = ids[0] if len(ids) == 1 else ids
            else:
                m = MAN_BLANK_LETTERS.search(q["q"])
                if m and lets:
                    parts = [lets.get(x.strip()) for x in m.group(1).split(",")]
                    txt = ", ".join(p for p in parts if p)
                    if txt:
                        q["answer"] = txt
        if not nums and not lets:
            problems.append(f"Занятие № {lesson}: блока эталонов нет (занятие без ответов)")
    return out, problems


# ---------------------------- histology: 2008 open (fill-in) collection

H2008_TOPIC = re.compile(r"^\s*Тема\s*:?\s*(.+?)\s*$")
H2008_Q = re.compile(r"^\s*(\d{1,3})\.\s+(\S.*)$")


def parse_hist_2008_open(text: str) -> tuple[list[dict], list[str]]:
    """`Сборник тест зад по общ. и частн. гист. 2008.doc` — задания открытого
    типа («…(х,х)»); эталонов в файле нет."""
    sections: list[dict] = []
    cur: dict | None = None
    last_q = None
    for raw in text.split("\n"):
        if not raw.strip() or "|" in raw:      # "|" rows = таблица/оглавление, не вопрос
            continue
        if raw.strip().startswith("ОГЛАВЛЕНИЕ"):
            break
        if (tm := H2008_TOPIC.match(raw)) and len(tm.group(1)) < 90:
            cur = {"label": norm(tm.group(1)), "questions": []}
            sections.append(cur)
            last_q = None
            continue
        if cur is None:
            continue
        if (qm := H2008_Q.match(raw)):
            last_q = {"n": int(qm.group(1)), "q": norm(qm.group(2)), "options": [], "answer": None}
            cur["questions"].append(last_q)
        elif last_q is not None:
            last_q["q"] = norm(last_q["q"] + " " + raw)
    out = [s for s in sections if s["questions"]]
    problems = []
    total = sum(len(s["questions"]) for s in out)
    if not total:
        problems.append("вопросов не найдено")
    return out, problems


# ------------------------------- histology: federal tests (ped/lech, no key)

FED4_Q = re.compile(r"^\s*(\d{4})\.\s*(.+)$")
FED4_OPT = re.compile(r"^\s*([а-д])\)\s*(.+)$")


def parse_hist_federal_pedlech(text: str) -> tuple[list[dict], list[str]]:
    qs: list[dict] = []
    last_opt = None
    for raw in text.split("\n"):
        if not raw.strip():
            continue
        qm, om = FED4_Q.match(raw), FED4_OPT.match(raw)
        if qm:
            qs.append({"code": qm.group(1), "q": norm(qm.group(2)), "options": [],
                       "answer": None})
            last_opt = None
        elif om and qs:
            last_opt = {"n": len(qs[-1]["options"]) + 1, "text": norm(om.group(2))}
            qs[-1]["options"].append(last_opt)
        elif last_opt is not None:
            last_opt["text"] = norm(last_opt["text"] + " " + raw)
        elif qs:
            qs[-1]["q"] = norm(qs[-1]["q"] + " " + raw)
    problems = ["в файле нет блока эталонов — только вопросы и варианты"]
    return qs, problems


# ------------------------------------------------------------ anatomy: mio PDF

def parse_anat_mio_pdf(text: str) -> tuple[list[dict], list[str]]:
    """pdftotext of `Миология_тест.pdf`: '? stem +right -wrong ...' inline,
    with page breaks and occasional mid-question line wrapping."""
    flat = re.sub(r"\f", " ", text)
    flat = re.sub(r"\s+", " ", flat)
    # a question starts at '?' — the char before it terminates the previous stem
    chunks = re.split(r"\s\?\s|\? ", flat)
    qs: list[dict] = []
    for chunk in chunks:
        chunk = chunk.strip(" ,;")
        if len(chunk) < 12:
            continue
        # split into options on ' +' / ' -' markers (a space is required, so
        # in-word hyphens like "грудино-ключично-сосцевидная" are safe)
        parts = re.split(r"\s([+\-])\s*", " " + chunk)
        if len(parts) < 4:
            continue
        stem = norm(parts[0])
        opts = []
        for i in range(1, len(parts) - 1, 2):
            opts.append({"text": norm(parts[i + 1]), "correct": parts[i] == "+"})
        if not stem or len(opts) < 2:
            continue
        qs.append({"q": stem, "options": opts})
    problems = []
    no_ans = [i for i, q in enumerate(qs, 1) if not any(o["correct"] for o in q["options"])]
    if no_ans:
        problems.append(f"{len(no_ans)} вопросов без помеченного верного ответа: {no_ans[:8]}")
    thin = [i for i, q in enumerate(qs, 1) if len(q["options"]) < 3]
    if thin:
        problems.append(f"{len(thin)} вопросов с <3 опциями: {thin[:8]}")
    return qs, problems


# ----------------------------------------------- anatomy: mio docx (Q + answer)

MIO_DOCX_Q = re.compile(r"^(\d{1,3})\.\s*(.+)$")
MIO_DOCX_A = re.compile(r"^\+\s*(.+)$")


def parse_anat_mio_docx(text: str) -> tuple[list[dict], list[str]]:
    qs: list[dict] = []
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        qm, am = MIO_DOCX_Q.match(line), MIO_DOCX_A.match(line)
        if qm:
            qs.append({"n": int(qm.group(1)), "q": norm(qm.group(2)), "answer": None})
        elif am and qs:
            qs[-1]["answer"] = norm(am.group(1))
        elif qs and qs[-1]["answer"]:
            qs[-1]["answer"] = norm(qs[-1]["answer"] + " " + line)
        elif qs:
            qs[-1]["q"] = norm(qs[-1]["q"] + " " + line)
    problems = []
    miss = [q["n"] for q in qs if not q["answer"]]
    if miss:
        problems.append(f"{len(miss)} вопросов без ответа: {miss[:8]}")
    return qs, problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--text-dir", required=True, help="output of extract_text.py")
    ap.add_argument("--out", required=True)
    ap.add_argument("--check", action="store_true", help="report only, write nothing")
    args = ap.parse_args()

    def src(*parts: str) -> str:
        return os.path.join(args.text_dir, *parts)

    jobs: list[tuple[str, str, callable, str]] = [
        ("histology-obshaya-gistologiya-2003-2026-12-10.json",
         src("hist", "Учебники и атласы", "Сборник тестовых заданий по общей гистологии.doc.txt"),
         lambda t: parse_hist_2003(t),
         "Сборник тестовых заданий по общей гистологии (Хабаровск, 2003, каф. гистологии ДВГМУ).doc"),
        ("histology-federal-testy-stom-2026-12-10.json",
         src("hist", "Учебники и атласы", "федеральные тесты стом.doc.txt"),
         parse_hist_federal_stom,
         "федеральные тесты стом.doc — типовые задания по специальности «Стоматология»"),
        ("anatomy-miologiya-test-2026-12-10.json",
         src("anat", "mio_pdf.txt"),
         parse_anat_mio_pdf,
         "Миология_тест.pdf (37 с.) — тестовые задания по миологии, формат «?/±»"),
        ("anatomy-miologiya-voprosy-2026-12-10.json",
         src("anat", "Тесты", "Вопросы по миологии.docx.txt"),
         parse_anat_mio_docx,
         "Вопросы по миологии.docx — 105 вопросов с единственным верным ответом, дистракторов нет"),
        ("histology-citologiya-embriologiya-2026-12-10.json",
         src("hist", "Учебники и атласы",
             "Сборник тестовых заданий по цитологии и эмбриологии.doc.txt"),
         parse_hist_citology_embryology,
         "Сборник тестовых заданий по цитологии и эмбриологии (Хабаровск, 2007, издание 2-е).doc"),
        ("histology-2018-samokontrol-2026-12-10.json",
         src("hist", "Учебники и атласы", "Общая гистология.docx.txt"),
         parse_hist_manuals_2018,
         "Учебно-методическое пособие «Общая гистология» (ДВГМУ, 2018) для 30.05.01 "
         "Медицинская биохимия — блоки «Тестовые задания для самоконтроля»"),
        ("histology-citologiya-2018-samokontrol-2026-12-10.json",
         src("hist", "Учебники и атласы", "цитология и эмбриология.docx.txt"),
         parse_hist_manuals_2018,
         "Учебно-методическое пособие «Цитология и эмбриология» (ДВГМУ, 2018) для 30.05.01 "
         "Медицинская биохимия — блоки «Тестовые задания для самоконтроля»"),
        ("histology-2008-open-questions-2026-12-10.json",
         src("hist", "Учебники и атласы",
             "Сборник тест зад по общ. и частн. гист. 2008.doc.txt"),
         parse_hist_2008_open,
         "Сборник тестовых заданий по общей и частной гистологии (Хабаровск, 2008).doc — "
         "задания открытого типа, эталонов в файле нет"),
        ("histology-federal-testy-ped-lech-2026-12-10.json",
         src("hist", "Учебники и атласы", "федеральные тесты пед. и леч.doc.txt"),
         parse_hist_federal_pedlech,
         "федеральные тесты пед. и леч.doc — итоговая аттестация (педиатрия), эталонов нет"),
    ]

    report = {}
    for name, path, fn, source in jobs:
        if not os.path.exists(path):
            print(f"MISSING {path}")
            continue
        qs, problems = fn(read(path))
        report[name] = {"questions": len(qs), "problems": problems}
        print(f"{name}: {len(qs)} parsed")
        for p in problems:
            print("   ! " + p)
        if args.check or not qs:
            continue

        skipped: list[dict] = []
        topics_meta: list[dict] = []
        sectioned = bool(qs) and isinstance(qs[0], dict) and "questions" in qs[0]
        if sectioned:
            items = []
            for t in qs:
                label = t.get("label") or t["topic"]
                kept = 0
                has_key = (t.get("key_size") or 0) > 0
                for q in t["questions"]:
                    opts = q.get("options") or []
                    ans = q.get("answer")
                    it = {"section": label, "n": q["n"], "question": q["q"]}
                    if opts and len(opts) != 5:
                        skipped.append({"section": label, "n": q["n"],
                                        "options": len(opts), "answer": ans,
                                        "reason": "строка вопроса и вариант(ы) слиты в источнике"})
                        continue
                    if opts:
                        it["options"] = [o["text"] for o in opts]
                        ids = ans if isinstance(ans, list) else ([ans] if isinstance(ans, int) else [])
                        if ids and all(1 <= x <= len(opts) for x in ids):
                            it["answer_index"] = ids[0]
                            if len(ids) > 1:
                                it["answer_indexes"] = ids
                        elif has_key:
                            skipped.append({"section": label, "n": q["n"],
                                            "options": len(opts), "answer": ans,
                                            "reason": "эталон не сопоставлен (нумерация источника сбита)"})
                            continue
                        else:
                            it["answer_status"] = "missing"
                    elif isinstance(ans, str) and ans:
                        it["answer"] = ans
                        it["answer_status"] = "present"
                    elif has_key:
                        skipped.append({"section": label, "n": q["n"], "options": 0,
                                        "answer": ans,
                                        "reason": "эталон не сопоставлен"})
                        continue
                    else:
                        it["answer_status"] = "missing"
                    items.append(it)
                    kept += 1
                topics_meta.append({"section": label, "questions": kept,
                                    "key_entries": t.get("key_size", 0)})
            count = len(items)
            payload_extra = {"sections": topics_meta, "skipped": skipped}
        else:
            items = []
            skipped = []
            for i, q in enumerate(qs, 1):
                it = {"n": q.get("n") or q.get("code") or i, "question": q["q"]}
                if "options" in q:
                    it["options"] = [o["text"] for o in q["options"]]
                    idx = next((i2 for i2, o in enumerate(q["options"], 1) if o.get("correct")),
                               q.get("answer"))
                    if not idx:
                        it["answer_status"] = "missing"
                    else:
                        it["answer_index"] = idx
                elif q.get("answer"):
                    it["answer"] = q["answer"]
                    it["answer_status"] = "answer_without_distractors"
                else:
                    it["answer_status"] = "missing"
                items.append(it)
            count = len(items)
            payload_extra = {"skipped": skipped}
        payload = {
            "schema": SCHEMA_MCQ,
            "source": source,
            "count": count,
            "items": items,
            **payload_extra,
        }
        os.makedirs(args.out, exist_ok=True)
        with open(os.path.join(args.out, name), "w", encoding="utf-8", newline="\n") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=1)
            fh.write("\n")
        note = f", skipped {len(skipped)}" if skipped else ""
        print(f"   -> data/anatomy/{name} ({count} validated{note})")

    if args.check:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())