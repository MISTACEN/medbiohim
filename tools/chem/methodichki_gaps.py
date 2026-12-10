#!/usr/bin/env python3.13
"""Сверка оцифрованных методичек (docs/methodichki) с тем, что уже на сайте.

Что делает:
  1) разбирает markdown методичек в блоки заданий (тема, номер, страница, текст,
     варианты, картинки);
  2) выгружает действующие вопросы химии из БД (public.questions, активная строка
     предмета) и портальные банки public/content/portals/mc-*.json;
  3) сверяет по номеру в теме и по тексту: что перенесено, чего нет, где дубли;
  4) пишет рабочие файлы для импортёра и отчёт для владельца.

Запуск (нужен psycopg — есть только в python3.13):
    python3.13 tools/chem/methodichki_gaps.py
    python3.13 tools/chem/methodichki_gaps.py --out data/chemistry/methodichki-2026-12-09

Ничего не пишет в БД. Код возврата: 0 — отчёт собран, 2 — источник/БД не читаются.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MD_DIR = os.path.join(ROOT, "docs", "methodichki")
LIB = "metodichka-1-zadaniya"       # ДВГМУ, «Теоретические основы органической химии»
WORK = "metodichka-2-uprazhneniya"  # Минаева/Пронкина, «Задачи и упражнения»
PORTALS = os.path.join(ROOT, "public", "content", "portals")
FIG_DIR = os.path.join(PORTALS, "figures", "chem-p1")
DEFAULT_OUT = os.path.join(ROOT, "data", "chemistry", "methodichki-2026-12-09")

# порядок файлов методички 1 = порядок тем в книге
M1_ORDER = ["tema-1-1.md", "tema-1-2.md", "tema-1-3.md", "tema-1-4.md",
            "razdel-2-metody-analiza.md"] + [f"tema-3-{i}.md" for i in range(1, 14)]
M1_THEME = ["1.1", "1.2", "1.3", "1.4", "2.1"] + [f"3.{i}" for i in range(1, 14)]
M1_FILES = dict(zip(M1_ORDER, M1_THEME))

NUM_RE = re.compile(r"^\*\*\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*\.")
PAGE_RE = re.compile(r"^##\s*Стр\.?\s*(\d+)")
IMG_RE = re.compile(r"!\[(?P<alt>[^\]]*)\]\((?P<src>[^)]+)\)")
OPT_RE = re.compile(r"^(?P<num>[1-9])[).]\s*(?P<text>.+)$")
LET_RE = re.compile(r"^(?P<let>[А-ЯA-Z])[).]\s*(?P<text>.+)$")
FIG_NAME_RE = re.compile(r"^t(\d+\.\d+)-(?:p(\d+)-)?q([\d-]+?)(?:-[a-z]+)?\.webp$")


def norm(value: str) -> str:
    """Нормализация для сверки: ё→е, регистр, пунктуация, индексы."""
    text = unicodedata.normalize("NFKC", str(value or "")).replace("ё", "е").lower()
    return re.sub(r"[^a-zа-я0-9γδαβσπφωλμ]+", " ", text).strip()


def tokens(value: str, minlen: int = 3) -> set:
    return {w for w in norm(value).split() if len(w) >= minlen}


def similarity(a: set, b: set) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def read(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        return fh.read().replace("\r\n", "\n")


def parse_blocks(path: str) -> list[dict]:
    """Блок задания: заголовок **N.** / **N-M.** и всё до следующего заголовка."""
    items, cur, page = [], None, None
    for line in read(path).split("\n"):
        m = PAGE_RE.match(line)
        if m:
            page = int(m.group(1))
            continue
        m = NUM_RE.match(line)
        if m:
            if cur:
                items.append(cur)
            cur = {
                "num": int(m.group(1)),
                "num2": int(m.group(2)) if m.group(2) else None,
                "page": page,
                "title": line[m.end():].strip().strip("*").strip(),
                "body": [],
            }
            continue
        if cur is not None:
            cur["body"].append(line)
    if cur:
        items.append(cur)
    for item in items:
        item["options"] = []
        item["letters"] = []
        item["images"] = []
        item["table"] = []
        for line in item["body"]:
            img = IMG_RE.search(line)
            if img:
                item["images"].append({"src": img.group("src"), "alt": img.group("alt").strip()})
                continue
            if line.strip().startswith("|"):
                item["table"].append(line.strip())
                continue
            opt = OPT_RE.match(line.strip())
            if opt:
                item["options"].append(opt.group("text").strip())
                continue
            let = LET_RE.match(line.strip())
            if let:
                item["letters"].append(let.group("text").strip())
        item["nums"] = list(range(item["num"], (item["num2"] or item["num"]) + 1))
        item["images_md"] = [os.path.basename(i["src"]) for i in item["images"]]
        item["text"] = " ".join(
            [item["title"]] + [l.strip() for l in item["body"]
                               if l.strip() and l.strip() != "---" and not IMG_RE.search(l)
                               and not l.strip().startswith("|")]
        ).strip()
    return items


def assign_themes(blocks: list[dict]) -> None:
    """Блоки до первого «1» в файле — хвост нумерации предыдущей темы."""
    # порядок внутри файла важен: хвост темы идёт до первого «1»
    started = set()
    for block in blocks:
        if block["num"] == 1:
            started.add(block["file"])
        if block["file"] not in started:
            idx = M1_ORDER.index(block["file"])
            block["theme"] = M1_THEME[idx - 1]
            block["tail"] = True
        else:
            block["theme"] = M1_FILES[block["file"]]
            block["tail"] = False


def parse_keys(path: str) -> dict[tuple[str, int], str]:
    """Таблицы ответов: «№ п/п | ответ» (2 или 3 пары колонок), тема — из ###."""
    keys: dict[tuple[str, int], str] = {}
    theme = None
    for line in read(path).split("\n"):
        m = re.match(r"^###\s*Тема\s*(\d+\.\d+)", line)
        if m:
            theme = m.group(1)
            continue
        if not line.strip().startswith("|") or not theme:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if all(set(c) <= set("-: ") for c in cells):
            continue
        for i in range(0, len(cells) - 1, 2):
            num, ans = cells[i], cells[i + 1]
            if num.isdigit() and ans:
                keys[(theme, int(num))] = ans
    return keys


def image_size(path: str) -> tuple[int, int]:
    """Ширина/высота картинки — их требует ленивая загрузка в интерфейсе."""
    try:
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    except Exception:
        return (0, 0)


def parse_figures() -> dict[tuple[str, int], list[dict]]:
    """Картинки сайта (webp) по имени файла: тема + номера заданий."""
    figures: dict[tuple[str, int], list[dict]] = defaultdict(list)
    if not os.path.isdir(FIG_DIR):
        return figures
    for name in sorted(os.listdir(FIG_DIR)):
        m = FIG_NAME_RE.match(name)
        if not m:
            continue
        theme, page, numstr = m.group(1), int(m.group(2) or 0), m.group(3)
        nums = [int(x) for x in numstr.split("-") if x.isdigit()]
        width, height = image_size(os.path.join(FIG_DIR, name))
        entry = {"file": name, "url": f"/content/portals/figures/chem-p1/{name}",
                 "page": page, "nums": nums, "width": width, "height": height}
        for num in nums:
            figures[(theme, num)].append(entry)
    return figures


def load_db() -> tuple[list[dict], str]:
    import psycopg  # локально есть только в python3.13

    env = {}
    env_path = os.path.join(ROOT, ".env.local")
    if not os.path.exists(env_path):
        raise SystemExit("нет .env.local — читать БД нечем")
    for line in read(env_path).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    url = env.get("DB_URL")
    if not url:
        raise SystemExit("в .env.local нет DB_URL")
    sql = """
        select q.source_key, q.type::text, q.text, q.answer, q.options, q.is_published,
               q.answer_status::text, q.media,
               coalesce((select string_agg(t.source_key, ',') from public.test_questions tq
                         join public.tests t on t.id = tq.test_id
                         where tq.question_id = q.id), '') as tests
        from public.questions q
        join public.subjects s on s.id = q.subject_id
        where s.slug = 'chemistry_organic_physical' and s.is_active
    """
    with psycopg.connect(url, connect_timeout=20) as conn, conn.cursor() as cur:
        cur.execute(sql)
        rows = [dict(zip([c.name for c in cur.description], row)) for row in cur.fetchall()]
    for row in rows:
        opts = row.get("options")
        if isinstance(opts, str):
            try:
                row["options"] = json.loads(opts)
            except json.JSONDecodeError:
                row["options"] = []
        media = row.get("media")
        if isinstance(media, str):
            try:
                row["media"] = json.loads(media)
            except json.JSONDecodeError:
                row["media"] = []
    return rows, "public.questions (chemistry_organic_physical, is_active)"


def load_portal_banks() -> list[dict]:
    rows = []
    for path in glob.glob(os.path.join(PORTALS, "mc-*.json")):
        try:
            bank = json.load(open(path, encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        for question in bank.get("questions") or []:
            rows.append({"source_key": f"portal:{os.path.basename(path)}:{question.get('id')}",
                         "text": question.get("text", ""), "options": question.get("options") or []})
    return rows


def book1(db_rows: list[dict], blocks: list[dict], keys: dict, figures: dict) -> dict:
    by_key = {}
    for row in db_rows:
        m = re.match(r"dvgmu-2016-p1-([\d.]+):(\d+)$", row.get("source_key") or "")
        if m:
            by_key[(m.group(1), int(m.group(2)))] = row
    corpus = [tokens(r["text"]) for r in db_rows]

    themes: dict[str, dict] = {}
    for block in blocks:
        theme = block["theme"]
        state = themes.setdefault(theme, {"blocks": 0, "numbers": 0, "on_site": 0,
                                          "gaps": [], "without_figure": 0})
        state["blocks"] += 1
        for num in block["nums"]:
            state["numbers"] += 1
            row = by_key.get((theme, num))
            if row:
                state["on_site"] += 1
                block.setdefault("site", {})[num] = row["source_key"]
                if not (row.get("media") or []) and figures.get((theme, num)):
                    state["without_figure"] += 1
                continue
            key_answer = keys.get((theme, num), "")
            figs = [f["file"] for f in figures.get((theme, num), [])]
            own = block["images_md"]
            best, score = None, 0.0
            for idx, row in enumerate(db_rows):
                sc = similarity(tokens(block["text"]), corpus[idx])
                if sc > score:
                    best, score = row["source_key"], sc
            state["gaps"].append({
                "theme": theme, "num": num, "block_start": block["num"],
                "block_end": block["num2"] or block["num"], "page": block["page"],
                "title": block["title"], "text": block["text"],
                "options": block["options"], "letters": block["letters"],
                "table": block["table"], "images_md": own, "figures_site": figs,
                "key_answer": key_answer,
                "nearest": best, "nearest_score": round(score, 2),
            })
    return {
        "blocks": len(blocks),
        "numbers": sum(len(b["nums"]) for b in blocks),
        "themes": {t: {k: v for k, v in s.items() if k != "gaps"} | {"gaps": len(s["gaps"])}
                   for t, s in sorted(themes.items(), key=lambda kv: [int(p) for p in kv[0].split(".")])},
        "gaps": [g for s in themes.values() for g in s["gaps"]],
        "by_key": by_key,
    }


def figure_name(theme: str, page, nums: list[int]) -> str:
    """Имя webp по конвенции каталога: t3.7-p57-q9-10-11.webp."""
    part = "-".join(str(n) for n in nums)
    page_part = f"-p{page}" if page else ""
    return f"t{theme}{page_part}-q{part}.webp"


def build_attach(blocks: list[dict], by_key: dict, figures: dict) -> dict:
    """План картинок: какой webp к каким вопросам сайта; что надо нарезать из md."""
    attach, to_make, used = [], [], {}
    for block in blocks:
        if not block["images_md"]:
            continue
        nums = block["nums"]
        rows = [by_key[(block["theme"], n)] for n in nums if (block["theme"], n) in by_key]
        if not rows:
            continue
        pool = {tuple(f["nums"]): f for n in nums for f in figures.get((block["theme"], n), [])}
        exact = [f for f in pool.values() if set(f["nums"]) == set(nums)]
        overlap = sorted(
            (f for f in pool.values() if set(f["nums"]) & set(nums)),
            key=lambda f: (len(set(f["nums"]) & set(nums)) / max(1, len(nums)),
                           -abs(len(f["nums"]) - len(nums))),
            reverse=True,
        )
        if exact:
            figure = exact[0]
        elif overlap and len(set(overlap[0]["nums"]) & set(nums)) / max(1, len(nums)) >= 0.5:
            figure = overlap[0]
        else:
            name = figure_name(block["theme"], block["page"], nums)
            width, height = image_size(os.path.join(FIG_DIR, name))
            figure = {"file": name, "url": f"/content/portals/figures/chem-p1/{name}",
                      "page": block["page"], "nums": nums, "generated": True,
                      "width": width, "height": height}
            src = block["images"][0]
            to_make.append({"theme": block["theme"], "page": block["page"], "nums": nums,
                            "md": os.path.normpath(os.path.join(
                                MD_DIR, LIB, "img", os.path.basename(src["src"]))),
                            "out": name})
        # одна картинка может обслуживать несколько блоков (широкая полоса на два
        # задания) — тогда строки объединяются, а не теряются
        label = (block["images"][0]["alt"] or f"Рисунок к заданию {block['num']}")[:120]
        if figure["file"] in used:
            entry = used[figure["file"]]
            entry["source_keys"] = sorted({*entry["source_keys"], *(r["source_key"] for r in rows)})
            continue
        entry = {"figure": figure, "theme": block["theme"], "nums": nums, "label": label,
                 "source_keys": [r["source_key"] for r in rows]}
        used[figure["file"]] = entry
        attach.append(entry)
    # второй проход: рисунки, которые есть на сайте, но в markdown к этому номеру
    # картинки нет (нарезка из прошлых проходов) — довешиваем к строкам без media
    covered = {k for entry in attach for k in entry["source_keys"]}
    for (theme, num), figs in sorted(figures.items()):
        row = by_key.get((theme, num))
        if not row or row["source_key"] in covered:
            continue
        figure = sorted(figs, key=lambda f: len(f["nums"]))[0]
        entry = used.get(figure["file"])
        if entry is None:
            entry = {"figure": figure, "theme": theme, "nums": [num],
                     "label": f"Рисунок к заданию {num}", "source_keys": []}
            used[figure["file"]] = entry
            attach.append(entry)
        if row["source_key"] not in entry["source_keys"]:
            entry["source_keys"].append(row["source_key"])
    return {"attach": attach, "to_make": to_make}


LETTER_SET = set("АБВГД")
LETTERS_HINT_RE = re.compile(r"(?:варианты?\s+[А-Д]|[А-Д],\s*[А-Д]\s*(?:,|—|\s+ниже)|\|\s*[А-Д]\.)")


def has_letter_variants(gap: dict) -> bool:
    """Блок ссылается на варианты А–Д (в тексте, таблице или картинкой)."""
    if gap.get("letters"):
        return True
    raw = " ".join([gap.get("text") or ""] + list(gap.get("table") or []))
    return bool(LETTERS_HINT_RE.search(raw))


def ready_for_site(gap: dict) -> dict:
    """Можно ли перенести пробел без кафедры: ключ однозначно ложится в варианты."""
    key = (gap.get("key_answer") or "").strip()
    if not key or key.upper() in {"—", "-", "–"}:
        return {"ready": False, "why": "в ключе прочерк"}
    options = gap.get("options") or []
    upper = key.upper().replace(" ", "")
    letters = has_letter_variants(gap)
    if letters:
        if len(upper) == 1 and upper in LETTER_SET:
            if not gap.get("figures_site"):
                return {"ready": False, "why": "варианты А–Д на рисунке, рисунка на сайте нет"}
            return {"ready": True, "kind": "mcq-letters", "answer": upper,
                    "labels": ["А", "Б", "В", "Г", "Д"],
                    "correct": ["АБВГД".index(upper)]}
        return {"ready": False, "why": f"в блоке варианты А–Д, а ключ «{key}»"}
    if options:
        if upper.isdigit() and all(1 <= int(ch) <= max(5, len(options)) for ch in upper):
            return {"ready": True, "kind": "mcq-options", "answer": key,
                    "labels": [str(i + 1) for i in range(max(5, len(options)))],
                    "correct": [int(ch) - 1 for ch in upper]}
        return {"ready": False, "why": f"ключ «{key}» не разбирается в варианты блока"}
    if upper.isdigit() and gap.get("figures_site"):
        return {"ready": True, "kind": "mcq-figures", "answer": key,
                "labels": [str(i + 1) for i in range(max(5, max(int(c) for c in upper)))],
                "correct": [int(ch) - 1 for ch in upper]}
    return {"ready": False, "why": "у блока нет разобранных вариантов"}


TEST_KEY = "local:t-orgchem-{theme}"


def left_parts(gap: dict) -> tuple[list[tuple[int, str]], str]:
    """Левые части задания-соответствия: «1. энантиомеры», «2. конформеры»."""
    parts, header = [], ""
    for row in gap.get("table") or []:
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if not cells:
            continue
        m = re.match(r"^(\d+)\.\s*(.+)$", cells[0])
        if m:
            parts.append((int(m.group(1)), m.group(2).strip()))
        elif cells[0] and not header and not set(cells[0]) <= set("-: "):
            header = cells[0]
    return parts, header


def build_import(gaps: list[dict], attach: list[dict], figures: dict) -> list[dict]:
    """Готовые вопросы для вставки в public.questions."""
    figures_by_block = {}
    for entry in attach:
        figures_by_block[(entry["theme"], tuple(entry["nums"]))] = entry["figure"]
    plan = []
    for gap in gaps:
        if not gap.get("ready"):
            continue
        theme, num = gap["theme"], gap["num"]
        block_nums = [n for n in range(gap["num"], (gap.get("num2") or gap["num"]) + 1)]
        figure = None
        cand = [(tuple(e["nums"]), e["figure"]) for e in attach if e["theme"] == theme and num in e["nums"]]
        if cand:
            figure = sorted(cand, key=lambda kv: len(kv[0]))[0][1]
        if figure is None:
            own = [(tuple(f["nums"]), f) for f in figures.get((theme, num), [])]
            if own:
                figure = sorted(own, key=lambda kv: len(kv[0]))[0][1]
        media = []
        if figure:
            path = os.path.join(FIG_DIR, figure["file"])
            width = height = 0
            try:
                from PIL import Image
                with Image.open(path) as im:
                    width, height = im.size
            except Exception:  # картинки может ещё не быть — её режет make_methodichki_figures.py
                width = height = 0
            label = (f"Варианты А–Д к заданию {gap.get('block_start', num)}"
                     f"–{gap.get('block_end', num)}" if gap.get("kind") == "mcq-letters"
                     else f"Варианты к заданию {num}")
            if gap.get("page"):
                label += f" (стр. {gap['page']})"
            media = [{"url": figure["url"], "kind": "figure",
                      "label": label,
                      "width": width, "height": height, "sheet_page": figure.get("page") or 0}]
        kind = gap.get("kind")
        labels = gap.get("labels") or []
        correct = gap.get("correct") or []
        text, answer, options = gap["title"], gap.get("answer", ""), []
        if kind == "mcq-letters":
            parts, header = left_parts(gap)
            offset = num - gap.get("block_start", num) + 1
            left = next((p[1] for p in parts if p[0] == offset), "")
            text = (f"{gap['title']} {header}: {left} — ?" if header else
                    f"{gap['title']} {left} — ?").strip()
            options = [{"id": "abcde"[i], "label": letter,
                        "correct": i in correct} for i, letter in enumerate(labels)]
            answer = labels[correct[0]] if correct else ""
        elif kind == "mcq-options":
            opts = gap.get("options") or []
            for i, label in enumerate(labels):
                body = opts[i] if i < len(opts) else f"вариант {label} (на рисунке)"
                options.append({"id": "abcde"[i], "label": body, "correct": i in correct})
            texts = [opts[i] for i in correct if i < len(opts)]
            if len(texts) == len(correct) and len(correct) == 1:
                answer = texts[0]
            else:
                answer = ", ".join(str(i + 1) for i in correct)
        elif kind == "mcq-figures":
            options = [{"id": "abcde"[i], "label": label, "correct": i in correct}
                       for i, label in enumerate(labels)]
            answer = gap.get("answer", "")
        explanation = (f"Ключ сборника: {gap.get('key_answer')}. Перенесено из оцифрованной "
                       f"методички (docs/methodichki), стр. {gap.get('page')}.")
        if gap.get("options"):
            explanation += " Варианты: " + "; ".join(
                f"{i + 1}) {o}" for i, o in enumerate(gap["options"]))
        plan.append({
            "source_key": f"dvgmu-2016-p1-{theme}:{num}",
            "theme": theme,
            "num": num,
            "test_source_key": TEST_KEY.format(theme=theme),
            "type": "mcq",
            "text": text,
            "answer": answer,
            "options": options,
            "media": media,
            "explanation": explanation,
            "block": block_nums,
        })
    return plan


def build_canon_gaps(manual: list[dict]) -> dict:
    """Рабочий лист для кафедры: задания, чей ключ не ложится в варианты."""
    gaps = []
    for gap in manual:
        text = gap["title"]
        if gap.get("table"):
            lefts, header = left_parts(gap)
            if lefts:
                text = f"{header or gap['title']}: " + "; ".join(f"{n}. {t}" for n, t in lefts)
        proposed = gap.get("key_answer") or None
        if proposed in {"—", "-", "–"}:
            proposed = None
        rights = []
        for row in gap.get("table") or []:
            cells = [c.strip() for c in row.strip().strip("|").split("|")]
            for cell in cells[1:]:
                m = re.match(r"^([А-ЯA-Z])\.\s*(.+)$", cell)
                if m:
                    rights.append(f"{m.group(1)}. {m.group(2).strip()}")
        options = gap.get("options") or rights
        if not options and has_letter_variants(gap):
            options = ["А", "Б", "В", "Г", "Д"]
        gaps.append({
            "question_key": f"dvgmu-2016-p1-{gap['theme']}:{gap['num']}",
            "theme": gap["theme"],
            "page": gap.get("page"),
            "text": text[:160],
            "options": options,
            "proposed_answer": proposed,
            "needs_curator": True,
            "reason": gap.get("why") or "",
        })
    return {"schema": "chem-canon-gaps/v1",
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "db_touched": False,
            "source": "docs/methodichki (оцифровка) против public.questions",
            "counts": {"total": len(gaps)},
            "gaps": gaps}


def book2(db_rows: list[dict], blocks: list[dict], figures: dict) -> dict:
    ids = {}
    for row in db_rows:
        m = re.match(r"chem-archive:[^:]+:(I{1,2}|I+)-(?P<n>\d+)$", row.get("source_key") or "")
        if m:
            ids.setdefault(m.group("n"), row)
    portal = defaultdict(int)
    for path in glob.glob(os.path.join(PORTALS, "mc-chem-archive-*.json")):
        bank = json.load(open(path, encoding="utf-8"))
        for question in bank.get("questions") or []:
            m = re.match(r"(I{1,2})-(\d+)$", str(question.get("id")))
            if m:
                portal[int(m.group(2))] += 1
    tasks = [b for b in blocks if b["section"] == "tasks"]
    tests = [b for b in blocks if b["section"] == "tests"]
    task_nums = {n for b in tasks for n in b["nums"]}
    test_first = {b["num"] for b in tests}
    test_nums = {n for b in tests for n in b["nums"]}
    return {
        "tasks_in_md": len(task_nums),
        "tasks_on_site": sum(1 for n in task_nums if n in portal),
        "tasks_missing": sorted(n for n in task_nums if n not in portal),
        "test_blocks_in_md": len(tests),
        "test_numbers_in_md": len(test_nums),
        "test_blocks_on_site": sum(1 for n in test_first if n in portal),
        "test_first_numbers_missing": sorted(n for n in test_first if n not in portal),
        "site_positions": sum(portal.values()),
        "site_positions_extra": sorted(n for n in portal if n not in task_nums | test_nums),
        "with_figure": sum(1 for b in blocks if b["images"]),
    }


def duplicates(rows: list[dict]) -> list[dict]:
    seen: dict[str, dict] = {}
    found = []
    for row in rows:
        key = norm(row["text"])
        if len(key) < 25:
            continue
        label = row.get("source_key") or f"{row.get('file')}#{row.get('num')}"
        other = seen.get(key)
        if other and other.get("answer", "") == row.get("answer", ""):
            found.append({"text": row["text"][:140],
                          "keys": [other.get("source_key") or f"{other.get('file')}#{other.get('num')}",
                                   label],
                          "published": [bool(other.get("is_published", True)),
                                        bool(row.get("is_published", True))]})
        else:
            seen.setdefault(key, row)
    return found


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=DEFAULT_OUT)
    args = parser.parse_args()

    if not os.path.isdir(MD_DIR):
        print("нет каталога", MD_DIR)
        return 2

    db_rows, db_source = load_db()
    keys = parse_keys(os.path.join(MD_DIR, LIB, "otvety.md"))
    figures = parse_figures()

    m1_blocks = []
    for name in M1_ORDER:
        path = os.path.join(MD_DIR, LIB, name)
        if not os.path.exists(path):
            continue
        for block in parse_blocks(path):
            block["file"] = name
            m1_blocks.append(block)
    assign_themes(m1_blocks)

    m2_blocks = []
    for name, section in (("razdel-1-teoreticheskie-osnovy.md", "tasks"),
                          ("razdel-2-uglevodorody.md", "tasks"),
                          ("razdel-3-geterocikly-i-priroda.md", "tasks"),
                          ("testovye-zadaniya.md", "tests")):
        path = os.path.join(MD_DIR, WORK, name)
        if not os.path.exists(path):
            continue
        for block in parse_blocks(path):
            block["file"], block["section"], block["theme"] = name, section, "—"
            m2_blocks.append(block)

    result1 = book1(db_rows, m1_blocks, keys, figures)
    result2 = book2(db_rows, m2_blocks, figures)
    attach = build_attach(m1_blocks, result1["by_key"], figures)
    with open(os.path.join(args.out, "attach.json"), "w", encoding="utf-8") as fh:
        json.dump({"schema": "chem-methodichki-attach/v1", "generated_at":
                   datetime.now(timezone.utc).isoformat(timespec="seconds"),
                   "figures_dir": "/content/portals/figures/chem-p1", **attach},
                  fh, ensure_ascii=False, indent=1)

    # дубли: внутри сайта и между методичками
    site_dups = duplicates(db_rows)
    md_dups = duplicates(m1_blocks + m2_blocks)

    os.makedirs(args.out, exist_ok=True)
    generated = datetime.now(timezone.utc).isoformat(timespec="seconds")
    inventory = {
        "schema": "chem-methodichki/v1",
        "generated_at": generated,
        "db_touched": False,
        "source": db_source,
        "book1": {"source": "docs/methodichki/metodichka-1-zadaniya (ДВГМУ, 18 тем)",
                  **{k: v for k, v in result1.items() if k != "by_key"},
                  "blocks_detail": [{k: b.get(k) for k in
                                     ("file", "theme", "num", "num2", "page", "title",
                                      "tail", "site", "images_md", "options", "letters")}
                                    for b in m1_blocks]},
        "book2": {"source": "docs/methodichki/metodichka-2-uprazhneniya (задачи 1–260, тесты 1–512)",
                  **result2},
        "duplicates": {"site": site_dups, "methodichki": md_dups},
        "keys_parsed": len(keys),
    }
    with open(os.path.join(args.out, "inventory.json"), "w", encoding="utf-8") as fh:
        json.dump(inventory, fh, ensure_ascii=False, indent=1)

    gaps = result1["gaps"]
    for gap in gaps:
        gap.update(ready_for_site(gap))
    ready = [g for g in gaps if g.get("ready")]
    manual = [g for g in gaps if not g.get("ready")]
    import_plan = build_import(ready, attach["attach"], figures)
    with open(os.path.join(args.out, "import.json"), "w", encoding="utf-8") as fh:
        json.dump({"schema": "chem-methodichki-import/v1", "generated_at": generated,
                   "db_touched": False, "questions": import_plan}, fh,
                  ensure_ascii=False, indent=1)
    canon = build_canon_gaps(manual)
    with open(os.path.join(args.out, "canon-gaps.json"), "w", encoding="utf-8") as fh:
        json.dump(canon, fh, ensure_ascii=False, indent=1)
    with open(os.path.join(args.out, "gaps.json"), "w", encoding="utf-8") as fh:
        json.dump({"schema": "chem-methodichki-gaps/v1", "generated_at": generated,
                   "db_touched": False, "total": len(gaps), "ready": len(ready),
                   "manual": len(manual), "gaps": gaps}, fh, ensure_ascii=False, indent=1)

    lines = [
        "# Методички против сайта — сверка",
        "",
        f"Собрано: {generated}. БД не менялась. Источник: `{db_source}`.",
        "",
        "## Методичка 1 — ДВГМУ, «Теоретические основы органической химии»",
        "",
        f"Блоков в markdown: {result1['blocks']}, номеров: {result1['numbers']}.",
        "",
        "| Тема | Номеров | На сайте | Пробелов | Без рисунка на сайте |",
        "| --- | --- | --- | --- | --- |",
    ]
    for theme, state in result1["themes"].items():
        lines.append(f"| {theme} | {state['numbers']} | {state['on_site']} | "
                     f"{state['gaps']} | {state['without_figure']} |")
    lines += ["", f"Всего пробелов: {len(gaps)}.", ""]
    if gaps:
        lines += ["| Тема:№ | стр. | задание | ключ | рисунок сайта | ближайший на сайте |",
                  "| --- | --- | --- | --- | --- | --- |"]
        for gap in gaps:
            figs = ", ".join(gap["figures_site"]) or "—"
            lines.append(f"| {gap['theme']}:{gap['num']} | {gap['page']} | {gap['title'][:60]} | "
                         f"{gap['key_answer'] or '—'} | {figs} | {gap['nearest']} "
                         f"({gap['nearest_score']}) |")
    lines += [
        "",
        "## Методичка 2 — «Задачи и упражнения» (архивные банки)",
        "",
        f"Задач в markdown: {result2['tasks_in_md']}, на сайте: {result2['tasks_on_site']}, "
        f"пробелов: {len(result2['tasks_missing'])}.",
        f"Тестовых блоков: {result2['test_blocks_in_md']}, на сайте: "
        f"{result2['test_blocks_on_site']}, пробелов: "
        f"{len(result2['test_first_numbers_missing'])} (позиций в банках: {result2['site_positions']}).",
        f"Блоков с рисунками: {result2['with_figure']}.",
        "",
        f"Пробелы по задачам: {result2['tasks_missing'] or 'нет'}.",
        f"Пробелы по тестам: {result2['test_first_numbers_missing'] or 'нет'}.",
        "",
        "## Дубли",
        "",
        f"Повторов текста+эталона на сайте: {len(site_dups)} "
        f"(оба опубликованы: {sum(1 for d in site_dups if all(d.get('published', [])))}, "
        f"из них в черновике chem-part1: {sum(1 for d in site_dups if not all(d.get('published', [])))}).",
        f"Повторов текста внутри методичек: {len(md_dups)} "
        "(книга повторяет одно задание в разных темах — так в оригинале).",
    ]
    for dup in (site_dups + md_dups)[:20]:
        lines.append(f"- {dup['text'][:80]} … ({', '.join(dup['keys'])})")
    with open(os.path.join(args.out, "report.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")

    print(f"методичка 1: блоков {result1['blocks']}, номеров {result1['numbers']}, "
          f"пробелов {len(gaps)} (готовы к переносу: {len(ready)}, к кафедре: {len(manual)})")
    print(f"картинок к вопросам: {len(attach['attach'])}, нарезать из md: {len(attach['to_make'])}")
    print(f"к вставке в БД: {len(import_plan)} вопросов, к кафедре: {len(canon['gaps'])} "
          f"(canon-gaps.json)")
    print(f"методичка 2: задач {result2['tasks_in_md']} / на сайте {result2['tasks_on_site']}, "
          f"тестовых блоков {result2['test_blocks_in_md']} / на сайте {result2['test_blocks_on_site']}")
    print(f"дубли: сайт {len(site_dups)}, методички {len(md_dups)}; ключей разобрано: {len(keys)}")
    print("файлы:", args.out)
    for gap in gaps:
        mark = "→ сайт" if gap.get("ready") else f"→ кафедра ({gap['why']})"
        print(f"  пробел {gap['theme']}:{gap['num']} стр.{gap['page']} "
              f"ключ={gap['key_answer'] or '—'} {mark}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
