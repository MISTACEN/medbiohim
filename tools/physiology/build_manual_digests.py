# -*- coding: utf-8 -*-
"""Оцифровка методичек физиологии в формат «Сборника тестовых заданий» (образец — химия, часть I).

На каждую методичку строится документ docs/physiology-digests/<slug>-2026-11-28.md:
титул, «Как читать», оглавление по занятиям, по занятиям — контрольные вопросы,
учебные задачи, практические работы, ситуационные задачи (включая «повышенной
трудности с ответами»), вопросы коллоквиумов; в конце — банки тестовых заданий
с вариантами и строкой «Ответ:» после каждого вопроса.

Источники:
  * public/content/physiology/<slug>.json — занятия и банки; тексты дословно
    сверены с методичками (журналы в data/physiology/manuals-2026-11-28/),
    поэтому это «методичка после чистки вёрстки», а не отдельный пересказ.
  * data/physiology/manuals-2026-11-28/structure.json — дословный текст секций
    методичек; используется для сверки и добора пунктов, которых на сайте нет.

Сводный рассортированный документ: docs/PHYSIOLOGY-DIGEST-INDEX-2026-11-28.md
(таблица методичек, счётчики, результаты сверки «методичка ↔ сайт», незакрытое).

Колонка «из методички» — пункты, которые есть в методичке, но на сайт не переносились
(после фильтров литературы, оснащения, практикумов и информационных блоков); в дигесте
они добавлены к соответствующему занятию с пометкой.
"""
import io
import json
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parse_manuals import MANUALS  # noqa: E402  (список методичек и файлов)

STRUCT = os.path.join(REPO, "data", "physiology", "manuals-2026-11-28", "structure.json")
CONTENT = os.path.join(REPO, "public", "content", "physiology")
OUTDIR = os.path.join(REPO, "docs", "physiology-digests")
INDEX_PATH = os.path.join(REPO, "docs", "PHYSIOLOGY-DIGEST-INDEX-2026-11-28.md")
DATE = "2026-11-28"

MANUAL_FILE = {slug: fname for slug, fname, *_ in MANUALS}
MANUAL_TITLE = {slug: title for slug, _f, title, *_ in MANUALS}

# Особенности банка/методички, известные из сверки (docs/PHYSIOLOGY-MANUALS-PREP-2026-11-28.md).
MANUAL_NOTES = {
    "vozbudimye-sistemy": "Расхождений ответов с эталоном нет (289/289). Два задания на порядок проверяются как последовательности.",
    "cns": "Расхождений нет (294/294); 17 ответов сайта ранее приведены к эталону методички.",
    "krov-endokrin": "Расхождений нет (384/384 + эндокринный итог 131/131). Задания №101, 209, 261 восстановлены при импорте; №122–131 — на соответствие.",
    "serdce-sosudistaya": "Расхождений нет, но №13 и №14 — в эталоне методички пустые ячейки (ответы сайта 3 и 4 не подтверждены), №199 — в электронном тексте потерян вариант 2, №311 — дословный дубль №60. Четыре задания на порядок.",
    "dyhanie-vydelenie": "Эталонной таблицы в методичке нет — ключи звёздочками у верных вариантов; 367 заданий сверены. №200 сверён глазами (колонтитул рвёт строку).",
    "pishchevarenie-obmen": "Ключи — звёздочками; 383/383 сверены, нумерация пересчитана сквозняком. Пять заданий методички без ключа в банк не попали: «Чувство изжоги…», «Латентный период 1 фазы…», «В регуляции поджелудочной секреции выделяют…», «Под влиянием соматотропного гормона мобилизация жира…», «Процессы образования тепла…».",
    "sensornye-vnd": "234/234 сверены; четыре ответа приведены к эталону (№15, 18, 29, 30), восемь потерянных заданий возвращены. Задачи повышенной трудности в методичке идут с ответами.",
}

# Пометки прямо у вопросов (спорные места из сверки с методичкой).
QUESTION_NOTES = {
    ("serdce-sosudistaya", 13): "в эталонной таблице методички ячейка ответа пуста — ответ сайта (3) не подтверждён, нужен бумажный оригинал",
    ("serdce-sosudistaya", 14): "в эталонной таблице методички ячейка ответа пуста — ответ сайта (4) не подтверждён, нужен бумажный оригинал",
    ("serdce-sosudistaya", 199): "в электронном тексте методички потерян вариант 2; на сайте задания с этим номером нет",
}

MULTI_HINT = re.compile(r"расположи|распредел|установи\s+последовательность|последовательност", re.I)

# Перераскладка тестовых блоков по темам (по устройству методички):
# "banks" — индекс банка сайта -> номер занятия; "lesson_tests" — перенос блока,
# прикреплённого к занятию на сайте, к итоговому занятию методички.
# note — пометка в заголовке блока.
TEST_MOVE = {
    "cns": {
        "banks": {0: 1, 1: 2, 2: 3},
        "bank_notes": {0: "тема занятия 1 — физиология нейрона, синапса, рефлекса, центра",
                       1: "тема занятия 2 — частная физиология спинного и головного мозга",
                       2: "тема занятия 3 — физиология вегетативной нервной системы"},
    },
    "krov-endokrin": {
        "banks": {1: 5},
        "bank_notes": {1: "итоговое тестирование раздела «Физиология эндокринной системы»"},
        "lesson_tests": [],
    },
    "serdce-sosudistaya": {
        "lesson_tests": [{"from": 4, "to": 5,
                          "note": "общий банк по всем темам раздела; в методичке он размещён в итоговом занятии (коллоквиум)"}],
    },
    "dyhanie-vydelenie": {
        "lesson_tests": [{"from": 1, "to": 4,
                          "note": "общий банк по разделу (дыхание + выделение); в методичке баны разбиты по занятиям 1–3, на сайте объединены в один"}],
    },
    "sensornye-vnd": {
        "banks": {0: 1, 2: 5},
        "bank_notes": {0: "тема занятия 1 — общая физиология сенсорных систем",
                       2: "итоговое тестирование раздела"},
    },
}

COMMON_BANK_NOTE = "общий банк методички — в методичке тесты не разбиты по темам"

# На сайте названия итоговых занятий (коллоквиумов) оборваны вёрсткой («по разделу: …»).
# Подставляем полные названия.
LESSON_TITLE_FIX = {
    "cns": {4: "Итоговое занятие (коллоквиум). Общая и частная физиология ЦНС"},
    "krov-endokrin": {4: "Коллоквиум по разделу: физиология системы крови"},
    "serdce-sosudistaya": {5: "Коллоквиум по разделу. Физиология и регуляция регионарного кровотока"},
    "dyhanie-vydelenie": {4: "Итоговое занятие (коллоквиум). Физиология дыхания и выделения"},
    "pishchevarenie-obmen": {6: "Итоговое занятие (коллоквиум). Физиология пищеварения, обмена веществ и терморегуляции"},
}


def norm(s):
    """Нормализация для сверки: без пробелов, тире/дефисы и «­» не мешают."""
    s = s.lower().replace("­", "").replace("\u00ad", "")
    s = re.sub(r"[\u2010-\u2015\u2212\uFE58\uFF0D-]", "", s)
    return re.sub(r"\s+", "", s)


# Служебные строки методички, которые не задания: литература, оснащение, планы, практикум.
NOISE_RE = re.compile(
    r"учебник|учебное\s+пособие|атлас|эбс|видеоматериал|банк\s+тестовых|"
    r"вопросы,?\s+изученные\s+ранее|вопросы\s+для\s+повторения|литература|"
    r"самостоятельная\s+работа|домашнее\s+задание|продолжительность\s+занятия|"
    r"оснащени|мотивационн|место\s+проведения|формы\s+контрол|тема\s+занятия|"
    r"методические\s+указани|студент\s+должен\s+знать|студент\s+должен\s+уметь|"
    r"методика\s*:|рекомендации\s+к\s+оформлению|оформлению\s+протокола|"
    r"для\s+работы\s+необходим|информационный\s+блок|практические\s+работы|"
    r"решение\s+тестовых\s+заданий|в\s+тетради|в\s+тетрадь|"
    r"^анатомия\s*:|^гистология|^биохимия\s*:|^нормальная\s+физиология|"
    r"^(оценивают|результаты\s+наблюдений|подсчитывают|взвешивают|испытуем\w+)",
    re.I,
)

# Хвосты пунктов после номеров страниц вёрстки PDF.
TAIL_MARKS = re.compile(r"\s*\d{1,3}\s*(Схема|Рисунок|Работа)\s*\.?$|\s*(Схема|Рисунок)\s*$", re.I)
ADDL_MAX_LEN = 600

# Пункты-задания обычно императивные или вопросительные; шаги методик — нет.
IMPERATIVE = re.compile(
    r"^(указать|перечисл|решите|решить|объяснит|назов|нарисов|оцени|оцените|дайте|"
    r"изобраз|опиш|докаж|представ|вычисл|определ|какие|как изменится|какова|почему|"
    r"что произойд|чем объясняется|докажите|переведите|составьте|рассмотрите|"
    r"обоснуйте|найдите|укажите|изложите|ответьте)",
    re.I,
)


def split_glued(item):
    """Разрезать пункт, в который вёрстка склеила несколько («1. … 2. … 3. …» внутри).

    Требуем >=4 внутренних вхождений «N.» — иначе риск порезать вопрос,
    внутри которого есть законная нумерация. Номера могут идти с пропусками
    (вёрстка теряет пункты), монотонность не обязательна.
    """
    matches = list(re.finditer(r"(?:^|\s)(\d{1,2})\.\s", item))
    if len(matches) < 4:
        return [item]
    pieces = []
    first = item[: matches[0].start(1)].rstrip(" .")
    if first.strip():
        pieces.append(first.strip())
    for i, m in enumerate(matches):
        end = matches[i + 1].start(1) if i + 1 < len(matches) else len(item)
        pieces.append(item[m.start(1):end].strip())
    return pieces


def split_items(lines):
    """Пункты «N. текст…» из строк секции: пунктом считаем строки с монотонной нумерацией."""
    items, cur, expected = [], None, 1
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        m = re.match(r"^(\d{1,3})[.)]\s*\t?\s*(\S.*)$", line)
        if m and int(m.group(1)) == expected:
            if cur:
                items.append(cur)
            cur = f"{line}"
            expected += 1
            continue
        if cur is not None:
            cur += " " + line
    if cur:
        items.append(cur)
    out = []
    for it in items:
        out.extend(split_glued(it))
    return out


def strip_leading_num(item):
    return re.sub(r"^\d{1,3}[.)]\s*", "", item)


def load_json(path):
    with io.open(path, encoding="utf-8") as f:
        return json.load(f)


def struct_corpus(st):
    """Нормализованный текст всех секций методички (вопросы/задачи/коллоквиум/тесты)."""
    parts = []
    for s in st.get("sections", []):
        if s.get("kind") in ("control_questions", "situational", "colloquium", "tests"):
            parts.extend(s.get("text", []))
    return norm("\n".join(parts))


def lesson_number(lesson_title):
    m = re.search(r"заняти\w*\s*(\d+)|т[её]ма\s*(\d+)", lesson_title or "", re.I)
    if m:
        return int(m.group(1) or m.group(2))
    return None


def collect_struct_by_lesson(st):
    """Секции методички, распределённые по номеру занятия из заголовка."""
    by_lesson = {}
    for s in st.get("sections", []):
        n = lesson_number(s.get("lesson", ""))
        by_lesson.setdefault(n, []).append(s)
    return by_lesson


def struct_items_for(by_lesson, n, kinds):
    items = []
    for s in by_lesson.get(n, []):
        if s.get("kind") in kinds:
            items.extend(split_items(s.get("text", [])))
    return items


def present_in_methodichka(corpus, text, min_prefix=50):
    t = norm(text)
    probe = t[:max(20, min_prefix)]
    return probe and probe in corpus


def fmt_options(q):
    """Варианты + ответ одной строкой по образцу химического сборника."""
    out = []
    match = q.get("match")
    if match:
        left = "; ".join(f"{ltr}) {t.rstrip('.;!?')}" for ltr, t in zip("АБВГДЕЖЗИ", match.get("left", [])))
        right = "; ".join(f"{i}) {t.rstrip('.;!?')}" for i, t in enumerate(match.get("right", []), 1))
        out.append(f"   {left} — варианты: {right}")
    else:
        opts = q.get("options") or []
        if opts:
            parts = []
            for i, t in enumerate(opts, 1):
                sep = "" if t.rstrip().endswith((".", "!", "?", "»", ";")) else ";"
                parts.append(f"{i}) {t}{sep}")
            out.append("   " + " ".join(parts))
    ans = str(q.get("answer", "")).strip()
    if ans and MULTI_HINT.search(q.get("text", "")) and "," in ans:
        ans += " (точный порядок)"
    out.append(f"   **Ответ:** {ans or '— в методичке ключа нет'}")
    return "\n".join(out)


def fmt_plain_item(item):
    line = strip_leading_num(item)
    return f"   {line}"


def collect_test_blocks(site, slug=None):
    """Тестовые блоки с раскладкой по темам.

    Урок определяется ПОЗИЦИЕЙ в списке lessons (1-based), не полем number:
    в vozbudimye на сайте у «Предмет и методы» и «Физиология клетки» продублирован
    number=1, и привязка по number сдвигала тематические баны на одно занятие.
    """
    blocks = [{"title": b.get("title", ""), "questions": b.get("questions") or [],
               "lesson": None, "note": None}
              for b in site.get("banks") or []]
    for pos, l in enumerate(site.get("lessons") or [], 1):
        for t in l.get("tests") or []:
            blocks.append({"title": t.get("title", ""), "questions": t.get("questions") or [],
                           "lesson": pos, "note": None})
    mv = TEST_MOVE.get(slug or "", {})
    for idx_s, les in (mv.get("banks") or {}).items():
        i = int(idx_s)
        if i < len(blocks):
            blocks[i]["lesson"] = les
            blocks[i]["note"] = mv.get("bank_notes", {}).get(idx_s)
    for m in mv.get("lesson_tests") or []:
        for blk in blocks:
            if blk["lesson"] == m["from"]:
                blk["lesson"] = m["to"]
                blk["note"] = m.get("note")
    return blocks


def lesson_title(slug, lesson):
    num = lesson.get("number")
    fixed = LESSON_TITLE_FIX.get(slug, {}).get(num)
    return fixed or lesson.get("title", "")


def fmt_question_block(header, qs, lines, slug=None):
    lines.append(f"### {header} ({len(qs)})")
    lines.append("")
    for q in qs:
        note = QUESTION_NOTES.get((slug, q.get("number")))
        lines.append(f"**{q.get('number')}.** {q.get('text','')}")
        lines.append(fmt_options(q))
        if note:
            lines.append(f"   _Примечание: {note}._")
        lines.append("")


def build_manual_doc(st, site, slug, stats=None):
    corpus = struct_corpus(st)
    by_lesson = collect_struct_by_lesson(st)
    lessons = site.get("lessons") or []
    test_blocks = collect_test_blocks(site, slug)
    lines = []
    title = MANUAL_TITLE.get(slug, site.get("title", slug))
    lines.append(f"# {title}. Методичка: вопросы, задачи, тесты (эталон)")
    lines.append("")
    lines.append(
        f"ДВГМУ, Хабаровск. Источник — методичка кафедры из `C:/Users/MISTACEN/Desktop/вуз/06_Физиология` "
        f"(файл: `{MANUAL_FILE.get(slug, '?')}`, семестр {site.get('semester', st.get('semester'))}, "
        f"{site.get('hours', st.get('hours'))} ч). Оцифровано {DATE}."
    )
    lines.append("")
    lines.append(
        "**Как читать.** После каждого тестового задания стоит строка «Ответ:» — номер верного варианта. "
        "Запись «1, 3, 4» — верны несколько вариантов (отмечайте все); запись «А-1; Б-4» — задание "
        "на соответствие; при формулировке «расположите…» числа — это точный порядок, иное расположение "
        "не зачитывается. Контрольные вопросы, учебные задачи и вопросы коллоквиумов вариантов не имеют — "
        "это открытые вопросы для устного ответа и тетради. Задачи «повышенной трудности» в методичке "
        "снабжены ответами — ответ приведён в конце задачи."
    )
    lines.append("")
    lines.append(f"**Особенности банка.** {MANUAL_NOTES.get(slug, '—')}")
    lines.append("")

    # --- Оглавление ---
    lines.append("## Оглавление")
    bank_stats = []
    for blk in test_blocks:
        qs = blk["questions"]
        kinds = {"single": 0, "multi": 0, "match": 0}
        for q in qs:
            if q.get("match"):
                kinds["match"] += 1
            elif "," in str(q.get("answer", "")):
                kinds["multi"] += 1
            else:
                kinds["single"] += 1
        bank_stats.append((blk["title"], len(qs), kinds, blk["lesson"]))
    for i, l in enumerate(lessons, 1):
        parts = []
        for key, word in (("questions", "вопросов"), ("tasks", "учебных задач"),
                          ("situational", "ситуационных"), ("essays", "эссе")):
            v = len(l.get(key) or [])
            if v:
                parts.append(f"{word} {v}")
        tqs = sum(b[1] for b in bank_stats if b[3] == i)
        if tqs:
            parts.append(f"тестов {tqs}")
        ttl = lesson_title(slug, l).strip()
        label = ttl if l.get("number") in LESSON_TITLE_FIX.get(slug, {}) else f"Занятие {i}. {ttl}"
        lines.append(f"{i}. **{label}** — " + ", ".join(parts))
    for bt, cnt, kinds, les in bank_stats:
        if les is not None:
            continue  # тесты занятий уже показаны в занятии
        kk = ", ".join(f"{k} {v}" for k, v in kinds.items() if v)
        lines.append(f"   - банк «{bt.strip()}» — {cnt} заданий ({kk}) — {COMMON_BANK_NOTE}")
    lines.append("")

    # Пункты сайта глобально (для добора только действительно отсутствующего)
    site_all = []
    for l in lessons:
        for key in ("questions", "tasks", "situational", "essays"):
            site_all.extend(l.get(key) or [])
    site_keys = {norm(t)[:60] for t in site_all}

    # --- Занятия ---
    for i, l in enumerate(lessons, 1):
        ttl = lesson_title(slug, l).strip()
        label = ttl if l.get("number") in LESSON_TITLE_FIX.get(slug, {}) else f"Занятие {i}. {ttl}"
        lines.append(f"## {label}")
        lines.append("")
        n = l.get("number") or lesson_number(l.get("title")) or i
        missing = 0

        def emit_section(header, site_key, struct_kinds):
            nonlocal missing
            site_items = list(l.get(site_key) or [])
            struct_items = struct_items_for(by_lesson, n, struct_kinds)
            addl = []
            for it in struct_items:
                body = strip_leading_num(it)
                body = TAIL_MARKS.sub("", body).rstrip()
                key = norm(body)[:60]
                if not key or key in site_keys:
                    continue
                if NOISE_RE.search(body[:220]):
                    continue
                if len(body) > ADDL_MAX_LEN:
                    continue  # информационные блоки и методики практикума — не задания
                if len(body) < 35 and not body.rstrip().endswith(("?", ".", "!", "»")):
                    continue  # обрывок страницы
                if "?" not in body and not IMPERATIVE.match(body):
                    continue  # шаги методик практикума («Испытуемый тщательно…»)
                addl.append(body)
                site_keys.add(key)
            if not site_items and not addl:
                return
            lines.append(f"### {header}")
            lines.append("")
            for j, t in enumerate(site_items, 1):
                lines.append(f"{j}. {t}")
            base = len(site_items)
            for j, it in enumerate(addl, base + 1):
                lines.append(f"{j}. {it} _(в методичке; на сайт ещё не перенесено)_")
            if stats is not None:
                stats[0] += len(addl)
            lines.append("")

        emit_section("Контрольные вопросы", "questions", {"control_questions", "colloquium"})
        emit_section("Учебные задачи", "tasks", set())
        # Практические работы: номер + название + тело
        practical = l.get("practical") or []
        if practical:
            lines.append(f"### Практические работы ({len(practical)})")
            lines.append("")
            for p in practical:
                lines.append(f"**{p.get('number', '')}. {p.get('title', '')}**")
                for par in p.get("body", []):
                    lines.append(f"   {par}")
                lines.append("")
        emit_section("Ситуационные задачи", "situational", {"situational"})
        emit_section("Эссе / задания в тетрадь", "essays", set())
        for blk in test_blocks:
            if blk["lesson"] == i and blk["questions"]:
                head = f"Тестовые задания: «{blk['title'].strip()}»"
                if blk.get("note"):
                    head += f" — {blk['note']}"
                fmt_question_block(head, blk["questions"], lines, slug)

        if missing:
            lines.append(f"_Не распределено по занятиям: {missing} пунктов._")
            lines.append("")

    # --- Банки тестовых заданий (не привязанные к занятию) ---
    standalone = [b for b in test_blocks if b["lesson"] is None]
    if standalone:
        lines.append("## Тестовые задания (общие банки методички)")
        lines.append("")
        lines.append("_Эти банки в методичке не разбиты по темам; тематические тестовые блоки приведены внутри занятий._")
        lines.append("")
        for blk in standalone:
            fmt_question_block(f"«{blk['title'].strip()}»", blk["questions"], lines, slug)
    return "\n".join(lines)


def verify_lesson_items(st, site):
    """Сверка пунктов сайта с текстом методички; возвращает счётчики по занятиям."""
    corpus = struct_corpus(st)
    report = []
    for i, l in enumerate(site.get("lessons") or [], 1):
        ok = total = 0
        for key in ("questions", "tasks", "situational", "essays"):
            for t in l.get(key) or []:
                total += 1
                if present_in_methodichka(corpus, t):
                    ok += 1
        report.append((i, ok, total))
    return report


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    st_data = load_json(STRUCT)
    st_by_slug = {m["slug"]: m for m in st_data["manuals"]}
    index = []
    rep_lines = [f"# Физиология: оцифровка методичек — сводный документ ({DATE})", ""]
    rep_lines.append(
        "Один файл на методичку в `docs/physiology-digests/`: контрольные вопросы, учебные задачи, "
        "практические работы, ситуационные задачи (включая «повышенной трудности с ответами»), вопросы "
        "коллоквиумов и полные банки тестовых заданий с эталонами после каждого вопроса. Источник — только "
        "методички кафедры из `C:/Users/MISTACEN/Desktop/вуз/06_Физиология`; тестовые задания взяты из банка, "
        "дословно сверенного с методичками (журналы сверки — `data/physiology/manuals-2026-11-28/`, "
        "техническая часть — `PHYSIOLOGY-MANUALS-PREP-2026-11-28.md`)."
    )
    rep_lines.append("")
    rep_lines.append("| Методичка | Файл оцифровки | Занятий | Контр. вопросов | Учеб. задач | Практикумов | Ситуац. задач | Эссе | Тестов | соответствий | множеств. выбор | последовательностей | Сверка пунктов | из методички |")
    rep_lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for slug, _fname, title, _sem, _hours in MANUALS:
        st = st_by_slug.get(slug)
        site = load_json(os.path.join(CONTENT, f"{slug}.json"))
        if not st or st.get("error"):
            print("нет структуры:", slug)
            continue
        stats = [0]
        doc = build_manual_doc(st, site, slug, stats)
        out_path = os.path.join(OUTDIR, f"{slug}-{DATE}.md")
        with io.open(out_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(doc)
        verify = verify_lesson_items(st, site)
        ok = sum(x[1] for x in verify)
        total = sum(x[2] for x in verify)
        # счётчики
        lessons = site.get("lessons") or []
        cq = sum(len(l.get("questions") or []) for l in lessons)
        tk = sum(len(l.get("tasks") or []) for l in lessons)
        pr = sum(len(l.get("practical") or []) for l in lessons)
        si = sum(len(l.get("situational") or []) for l in lessons)
        es = sum(len(l.get("essays") or []) for l in lessons)
        tqs = [q for blk in collect_test_blocks(site, slug) for q in blk["questions"]]
        mt = sum(1 for q in tqs if q.get("match"))
        mu = sum(1 for q in tqs if not q.get("match") and "," in str(q.get("answer", "")))
        od = sum(1 for q in tqs if MULTI_HINT.search(q.get("text", "")) and "," in str(q.get("answer", "")))
        fname = f"physiology-digests/{slug}-{DATE}.md"
        rep_lines.append(
            f"| {title} | [`{fname}`]({fname}) | {len(lessons)} | {cq} | {tk} | {pr} | {si} | {es} | "
            f"{len(tqs)} | {mt} | {mu} | {od} | {ok}/{total} | {stats[0]} |"
        )
        index.append((slug, title, out_path, len(tqs)))
        print(f"{slug}: {len(lessons)} занятий, {cq} вопросов, {si} задач, {len(tqs)} тестов; "
              f"сверка пунктов {ok}/{total}; файл {out_path}")
    rep_lines.append("")
    rep_lines.append("## Сверка пунктов по занятиям")
    rep_lines.append("")
    rep_lines.append(
        "Каждый контрольный вопрос, учебная и ситуационная задача сайта искались дословно "
        "(нормализация пробелов и тире) в тексте методички. Не найденное — либо переформулировка "
        "первой строки, либо пункт, добавленный составителями сайта."
    )
    rep_lines.append("")
    for slug, _f, title, _s, _h in MANUALS:
        st = st_by_slug.get(slug)
        site = load_json(os.path.join(CONTENT, f"{slug}.json"))
        if not st or st.get("error"):
            continue
        verify = verify_lesson_items(st, site)
        misses = []
        corpus = struct_corpus(st)
        for i, l in enumerate(site.get("lessons") or [], 1):
            for key, word in (("questions", "вопрос"), ("tasks", "задача"), ("situational", "ситуационная"), ("essays", "эссе")):
                for t in l.get(key) or []:
                    if not present_in_methodichka(corpus, t):
                        misses.append(f"занятие {i}, {word}: {t[:80]}…")
        rep_lines.append(f"### {title}")
        rep_lines.append("")
        rep_lines.append(", ".join(f"зан. {i}: {ok}/{total}" for i, ok, total in verify))
        rep_lines.append("")
        if misses:
            for m in misses:
                rep_lines.append(f"- {m}")
        else:
            rep_lines.append("Все пункты найдены в методичке дословно.")
        rep_lines.append("")
    rep_lines.append("## Незакрытое")
    rep_lines.append("")
    rep_lines.append(
        "- Сердце и сосуды: №13, №14 (пустые ячейки эталона), №199 (потерян вариант) — нужен бумажный оригинал.\n"
        "- Пищеварение и обмен: пять заданий без ключа в текстовом слое PDF — ответ только из бумажного оригинала.\n"
        "- Множественный выбор: ответы «1, 2, 3» проверяются как множество, но интерфейс не подсказывает, что выборов несколько.\n"
        "- Открытые ответы: контрольные вопросы и задачи занятий без автопроверки.\n"
        "- Живой банк Supabase: 193 вопроса содержания не привязаны к тестам базы (итоговый эндокринный 124, занятие 4 сердца 63) — требуется решение о составе тестов.\n"
    )
    with io.open(INDEX_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(rep_lines))
    print("index:", INDEX_PATH)


if __name__ == "__main__":
    sys.exit(main())
