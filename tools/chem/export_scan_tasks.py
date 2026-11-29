# -*- coding: utf-8 -*-
"""Собирает сид chemistry_master_documents из каталога сканов задачника.

Вход:  data/chemistry/organic-scans-2026-11/catalog.json
Выход: docs/20261127_chemistry_scan_tasks_seed.sql  (аддитивный upsert новой версии)

Правила:
  * текст OCR чистится только механически (формулы и смысл не додумываются);
  * позиции короче MIN_LEN в сид не попадают — они перечислены в отчёте;
  * ответов нет: kind open, answer_status "unprepared".
"""
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(REPO, "data", "chemistry", "organic-scans-2026-11", "catalog.json")
OUT = os.path.join(REPO, "docs", "20261127_chemistry_scan_tasks_seed.sql")
REPORT = os.path.join(REPO, "docs", "20261127_chemistry_scan_tasks_excluded.md")
OVERRIDES = os.path.join(REPO, "data", "chemistry", "organic-scans-2026-11",
                         "overrides-2026-11-27.json")

VERSION = "2026-11-27-v4-scan-tasks"
TITLE = ("Органическая химия. Сборник задач (сканы 2026-11), задачи 41–512 — "
         "распознано OCR, ответы не готовы")
SOURCE = "Сборник задач по органической химии (фотоархив 2026-11)"
MIN_LEN = 90
MAX_LATIN_RATIO = 0.08
MAX_SHORT_RATIO = 0.35

HEADER_NOISE = re.compile(
    r"^(?:тестовые задания|библиотека.*|.*двгму.*)$", re.I)
DOTTED = re.compile(r"[.·]{4,}")


def cleanup(text: str) -> str:
    s = " ".join(text.split())
    s = DOTTED.sub(" ", s)
    s = s.replace("\u00ad", "")
    # типичные артефакты распознавания формул
    s = re.sub(r"\bСНз\b", "СН3", s)
    s = re.sub(r"\bСН>\b", "СН2", s)
    s = re.sub(r"\bСНг\b", "СН2", s)
    s = re.sub(r"\bN0\b", "NO", s)
    s = re.sub(r"\bНг\b", "Н2", s)
    s = re.sub(r"(\d)\s*[—–]\s*(\d)", r"\1-\2", s)
    s = re.sub(r"\s+([,.;:!?])", r"\1", s)
    s = re.sub(r"^[\s.,;:—–-]+", "", s)
    s = re.sub(r"\s{2,}", " ", s)
    return s.strip()


THEME_RULES = [
    ("2.1", r"ик-спектр|спектр|хроматограф|масс-спектр|ядерно-магнитн|пмр\b|резонанс"),
    ("1.3", r"энантиомер|стереоизомер|стереохим|хиральн|конфигурац|проекц|фишер|аномер|диастерео"),
    ("1.2", r"гибридизац|электронн|сопряжен|индукцион|мезомерн|полярн|водородн\w* связ"),
    ("1.4", r"кислотност|основност|\bph\b|констант\w* кислот"),
    ("3.13", r"алкалоид|нуклеинов|холестерин|стероид|терпен|камфор|ментол|пинен|эстрон|тестостерон|гидрокортизон|изопрен"),
    ("3.12", r"пиридин|пиперидин|хинон|урацил|тимин|цитозин|барбитур|пурин|пиримидин"),
    ("3.11", r"пиррол|фуран|тиофен|индол|имидазол|тиазол|оксазол"),
    ("3.10", r"аминокислот|оксикислот|гидроксикислот|кетокислот|белк|пептид"),
    ("3.6", r"\bамин|анилин|аминогрупп"),
    ("3.7", r"диазо|азосочета|азотист"),
    ("3.8", r"альдегид|кетон|формалин|ацетон|бензальдегид"),
    ("3.9", r"карбонов|\bкислот|сложн\w* эфир|ангидрид|амид|нитрил|салицилов"),
    ("3.5", r"спирт|фенол|прост\w* эфир|глицерин|этанол|гликол"),
    ("3.4", r"галоген|хлор|бром|иод|йод"),
    ("3.3", r"арен|бензол|толуол|фенил|ароматич"),
    ("3.2", r"алкен|алкин|диен|этилен|ацетилен|бутадиен|непредельн"),
    ("3.1", r"алкан|циклоалкан|метан|пропан|бутан|крекинг"),
]
THEME_RE = [(tid, re.compile(rx, re.I)) for tid, rx in THEME_RULES]


def theme_of(text: str, fallback: str) -> str:
    for tid, rx in THEME_RE:
        if rx.search(text):
            return tid
    return fallback or "1.1"


def short_ratio(s: str) -> float:
    toks = s.split()
    if not toks:
        return 1.0
    return sum(1 for t in toks if len(t) <= 2) / len(toks)


def latin_ratio(s: str) -> float:
    """Доля «латиницы внутри русских слов» — признак мусорного OCR."""
    words = re.findall(r"[А-Яа-яЁё][А-Яа-яЁёA-Za-z]{2,}", s)
    if not words:
        return 0.0
    bad = sum(1 for w in words if re.search(r"[A-Za-z]", w))
    return bad / len(words)


def main() -> int:
    cat = json.load(io.open(SRC, encoding="utf-8"))
    themes = {t["id"]: t["title"] for t in cat["themes"]}
    tasks = cat["tasks"]

    # тема: если у позиции нет своей — берём ближайшую по номеру (в задачнике темы идут блоками)
    known = [(t["number"], t["theme"]) for t in tasks if t["theme"]]
    for t in tasks:
        if t["theme"]:
            continue
        if not known:
            continue
        n = t["number"]
        t["theme"] = min(known, key=lambda kv: abs(kv[0] - n))[1]

    items, excluded = [], []
    overrides = {}
    if os.path.exists(OVERRIDES):
        with io.open(OVERRIDES, encoding="utf-8") as f:
            overrides = json.load(f)
    for t in tasks:
        q = cleanup(t["text"])
        fixed = overrides.get(str(t["number"]))
        if fixed:
            q = fixed
        elif (len(q) < MIN_LEN or latin_ratio(q) > MAX_LATIN_RATIO
                or short_ratio(q) > MAX_SHORT_RATIO):
            excluded.append({"number": t["number"], "page": t["page_pdf"],
                             "reason": "короткий/мусорный OCR", "text": q})
            continue
        theme = theme_of(q, t["theme"] or "")
        items.append({
            "item_key": f"orgscan-2026-11-{t['number']}",
            # ответов нет, поэтому даже задания-пары идут как open_task:
            # клиентский контракт (tests/shared.ts) разворачивает match в test_question с вариантами.
            "kind": "open",
            "question": q,
            "options": None,
            "answer": None,
            "answer_status": "unprepared",
            "theme": theme,
            "topic": themes.get(theme, ""),
            "source": SOURCE,
            "source_number": (f"{t['number']}-{t['number_end']}" if t["number_end"]
                              else str(t["number"])),
            # Сканы в PDF идут вразнобой, поэтому указываем номер скана (page_pdf),
            # а не печатную страницу: только он однозначно ведёт к оригиналу.
            "source_page": f"скан {t['page_pdf']}",
            "formula_preserved": bool(t["flags"].get("formula")),
            "media": [],
            **({"chemistry_note": "текст восстановлен вручную по OCR"} if fixed else {}),
        })

    with io.open(os.path.join(REPO, "data", "chemistry", "organic-scans-2026-11",
                              f"items-{VERSION}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(items, f, ensure_ascii=False, indent=1)
    payload = json.dumps(items, ensure_ascii=False)
    json.loads(payload)  # контроль: в SQL уходит только валидный JSON
    payload = payload.replace("'", "''")
    docs = json.dumps([{
        "source_key": "orgchem_tasks_scans_2026_11",
        "title": TITLE,
        "note": "OCR по фотоархиву; формулы не сверены с оригиналом построчно",
    }], ensure_ascii=False).replace("'", "''")

    sql = f"""-- Органическая химия: новая версия мастер-каталога из сканов задачника
-- Версия {VERSION} · позиций: {len(items)} · ответов: 0 (answer_status=unprepared)
-- Источник: фотоархив «химия» (108 сканов), задачи 41–512.
-- Прод-банки tests/questions не изменяются: это только каталог.
begin;

insert into public.chemistry_master_documents
  (subject_slug, title, version, source_archive, source_documents, item_count, content, formula_policy)
values
  ('organic_chemistry', '{TITLE.replace("'", "''")}', '{VERSION}', 'химия (фотоархив 2026-11)',
   '{docs}'::jsonb, {len(items)},
   '{payload}'::jsonb,
   'text_preserved_ocr_not_image_verified')
on conflict (subject_slug, version) do update set
  title = excluded.title,
  source_archive = excluded.source_archive,
  source_documents = excluded.source_documents,
  item_count = excluded.item_count,
  content = excluded.content,
  formula_policy = excluded.formula_policy,
  updated_at = now();

commit;
"""
    io.open(OUT, "w", encoding="utf-8", newline="\n").write(sql)

    rep = io.StringIO()
    rep.write("# Позиции сканов, не попавшие в сид\n\n")
    rep.write(f"Всего в каталоге: {len(tasks)}; в сид: {len(items)}; исключено: {len(excluded)}.\n")
    rep.write("Причина — короткий или мусорный OCR: такие задания нужно перепечатать по фото вручную.\n\n")
    rep.write("| № | скан | текст OCR |\n| --- | --- | --- |\n")
    for e in excluded:
        t = e["text"].replace("|", "/")[:300]
        rep.write(f"| {e['number']} | {e['page']} | {t} |\n")
    io.open(REPORT, "w", encoding="utf-8", newline="\n").write(rep.getvalue())

    print("items:", len(items), "excluded:", len(excluded), "sql bytes:", len(sql))
    print("themes used:", len({i["theme"] for i in items}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
