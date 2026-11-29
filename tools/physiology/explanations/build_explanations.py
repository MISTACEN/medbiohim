# -*- coding: utf-8 -*-
"""Сборка «объясняющего ответа» — разбор каждого теста, контрольного вопроса, задачи."""
import glob, io, json, os, re, sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
EXPL = os.path.join(REPO, "tools", "physiology", "explanations")
DIGESTS = os.path.join(REPO, "docs", "physiology-digests")
OUTDIR = os.path.join(REPO, "docs", "physiology-explanations")
SLUG = sys.argv[1] if len(sys.argv) > 1 else "vozbudimye-sistemy"
DATE = "2026-11-28"
PART_TITLES = {"vozbudimye-sistemy": "Физиология возбудимых систем"}

def load_json(path):
    with io.open(path, encoding="utf-8") as f: return json.load(f)

def load_parts(slug):
    parts = {}
    for path in sorted(glob.glob(os.path.join(EXPL, slug, "part-*.json"))):
        idx = int(os.path.basename(path).split("-")[1].split(".")[0]) - 1
        parts[idx] = load_json(path)
    return parts

def load_lessons(slug):
    lessons = {}
    for path in sorted(glob.glob(os.path.join(EXPL, slug, "lessons-*.json"))):
        nn = int(os.path.basename(path).split("-")[1].split(".")[0])
        lessons[nn] = load_json(path)
    return lessons

def get_item(lessons, lesson_no, section, key, seen):
    """Поиск разбора с обработкой дубликатов номеров (5#2 и т.д.)."""
    cnt = seen.get(key, 0)
    seen[key] = cnt + 1
    lookup = key if cnt == 0 else f"{key}#{cnt + 1}"
    return lessons.get(lesson_no, {}).get(section, {}).get(lookup)

def append_item(out, item, prefix):
    out.append("")
    out.append(f"   **{prefix}** {item['d']}")
    out.append(f"   **Кратко.** {item['s']}")
    if item.get("flag"):
        out.append(f"   _⚠ В методичке другой ответ: {item['flag']}_")
    if item.get("fig"):
        out.append("")
        out.append(f"   ![Схема](figures/{item['fig']})")
    out.append("")

def build_md():
    digest_path = os.path.join(DIGESTS, f"{SLUG}-{DATE}.md")
    lines = io.open(digest_path, encoding="utf-8").read().split("\n")
    parts = load_parts(SLUG)
    lessons = load_lessons(SLUG)
    title = ""
    out = []
    bank_idx = -1; cur_bank_count = 0; missing = []
    lesson_no = 0; section = ""; seen = {}; after_marker = False
    for line in lines:
        sline = line.strip()
        if line.startswith("# ") and not title:
            title = line[2:].strip().replace(". Методичка: вопросы, задачи, тесты (эталон)",
                ". Объясняющий ответ к тестовым заданиям, вопросам и задачам")
            continue
        if line.startswith("## Оглавление"):
            continue
        if re.match(r"^## (Занятие|Итоговое|Коллоквиум)", line):
            lesson_no += 1; section = ""; seen = {}; after_marker = False
            out.append(line); continue
        if line.startswith("### "):
            sec = line[4:].lower()
            if sec.startswith("контрольные вопросы"): section = "cq"
            elif sec.startswith("учебные задачи"): section = "tasks"
            elif sec.startswith("практические работы"): section = "practical"
            elif sec.startswith("ситуационные задачи"): section = "situ"
            elif sec.startswith("эссе"): section = "essay"
            elif "тестов" in sec or (sec.startswith("«") and re.search(r"\(\d{2,4}\)\s*$", sec)):
                section = "tests"; bank_idx += 1; cur_bank_count = 0
            seen = {}; after_marker = False
            out.append(line); continue
        if section == "practical" and re.search(r"решите ситуационн|решить ситуационн|задания для контроля|контроль усвоения", sline, re.I):
            after_marker = True; seen = {}; out.append(line); continue
        if section == "tests" and sline.startswith("**Ответ:**"):
            n = cur_bank_count + 1; cur_bank_count = n
            out.append(line)
            expl = parts.get(bank_idx, {}).get(str(n))
            if expl: append_item(out, expl, "Разбор.")
            else: missing.append((bank_idx, n))
            continue
        if section in ("cq", "tasks", "situ"):
            m = re.match(r"^(\d{1,2})\.\s", sline)
            if m:
                out.append(line)
                item = get_item(lessons, lesson_no, section, m.group(1), seen)
                if item: append_item(out, item, "Ответ.")
                continue
        if section == "practical":
            if not after_marker:
                mw = re.match(r"^\*\*(\d{1,2})\.\s", sline)
                if mw:
                    out.append(line)
                    item = lessons.get(lesson_no, {}).get("practical", {}).get(mw.group(1))
                    if item: append_item(out, item, "Протокол и вывод.")
                    continue
            else:
                m = re.match(r"^(\d{1,2})\.\s", sline)
                if m:
                    out.append(line)
                    # задачи из маркера «Решите ситуационные задачи» внутри практической
                    # работы — отдельный namespace practical_situ (fallback: situ)
                    has_ps = bool(lessons.get(lesson_no, {}).get("practical_situ"))
                    item = get_item(lessons, lesson_no,
                                    "practical_situ" if has_ps else "situ",
                                    m.group(1), seen)
                    if item: append_item(out, item, "Решение.")
                    continue
        out.append(line)
    header = [
        f"# {PART_TITLES.get(SLUG, title)} — объясняющий ответ к тестовым заданиям, вопросам и задачам",
        "",
        f"ДВГМУ, Хабаровск. Составлено {DATE} по методичкам кафедры физиологии "
        "(`C:/Users/MISTACEN/Desktop/вуз/06_Физиология`) и базовым учебникам курса. "
        "К каждому тестовому заданию, контрольному вопросу, учебной и ситуационной задаче "
        "приведены: подробный ответ (формулировки из курса) и краткая суть для повторения.",
        "",
        "**Как пользоваться.** Верный вариант теста указан строкой «Ответ» — соответствует эталону "
        "методички. Там, где ключ расходится с физиологией или задание в электронном тексте дефектно, "
        "стоит пометка «⚠ В методичке другой ответ» с разъяснением. Вопросам, требующим изображения, "
        "сопоставлены схемы (графики ПД, кривая сила-длительность, оптимум/пессимум, аккомодация, "
        "синапс, саркомер, фазы возбудимости, полярный закон).",
        "",
    ]
    if missing:
        header.append(f"_Не хватает разборов тестов: {len(missing)} (банк/номер: {missing[:12]}…)_")
        header.append("")
    os.makedirs(OUTDIR, exist_ok=True)
    out_path = os.path.join(OUTDIR, f"{SLUG}-{DATE}.md")
    with io.open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(header + out))
    n_exp = sum(1 for l in out if re.match(r"^\s+\*\*(Разбор\.|Ответ\.|Решение\.|Протокол и вывод\.)", l))
    print("ok", out_path, "| банков:", bank_idx + 1, "| без разбора тестов:", len(missing), "| разборов всего:", n_exp)

if __name__ == "__main__":
    build_md()
