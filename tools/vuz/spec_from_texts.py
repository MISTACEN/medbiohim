"""Собирает материалы из уже снятых текстов, определяя предмет по содержимому.

Папки в «вуз» врут: «99_НЕРАЗОБРАННОЕ» держит и гистологию, и химию, а в
«04_Химия» лежат доклады по политологии. Поэтому предмет определяется по словам
в самом тексте, а имя папки используется только как слабая подсказка.

Скрипт ничего не пишет в базу — он готовит `.tmp/spec3.json` для
`tools/vuz/import_materials.py`.

Запуск: python3.13 tools/vuz/spec_from_texts.py
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
TEXT_DIR = ROOT / ".tmp/vuz-text"

SUBJECTS = {
    "histology": ("эпители", "ткани", "микроскоп", "препарат", "клетк", "ядро", "цитолог", "эмбриолог", "гистолог"),
    "anatomy": ("мышц", "кость", "артери", "вена", "нерв", "череп", "позвонок", "орган", "анатом", "сустав"),
    "physiology": ("рефлекс", "кров", "давлен", "гормон", "дыхан", "пищевар", "физиолог", "нервная система", "обмен"),
    "chemistry_organic_physical": ("реакц", "кислот", "соединен", "атом", "молекул", "химическ", "раствор", "органик"),
    "biology": ("генетик", "паразит", "эволюц", "популяц", "днк", "биолог", "клетка", "организм"),
    "physics": ("ускорен", "колебан", "маятник", "электр", "оптик", "физик", "скорост", "масс"),
    "history": ("росси", "истори", "век", "князь", "революц", "государств"),
    "english": ("english", "latin", "латин", "термин", "язык", "граммат"),
    "informatics": ("информат", "excel", "алгоритм", "программ", "компьютер", "файл", "таблиц"),
}

FOLDER_HINTS = {
    "01_Гистология": "histology",
    "02_Анатомия": "anatomy",
    "03_Биология": "biology",
    "04_Химия": "chemistry_organic_physical",
    "05_Физика": "physics",
    "06_Физиология": "physiology",
    "07_Латинский": "english",
    "08_История": "history",
    "09_Информатика": "informatics",
}

BAD_TITLE = re.compile(
    r"(Ректору|Заявлени|План презентации|Сопроводительн|резюме|Оглавлени|Титульн|"
    r"Приказ|Распоряжени|name:|permalink|MEDBIOHIM|Supabase|manifest|карта контента|"
    r"задача для|CONTENT MAP|GPT-|DESIGN|CHATGPT|HOTFIX|README|"
    r"Подготовил|федеральное государственное|Государственное образовательное|"
    r"МИНИСТЕР|УДК |НЕРАЗОБРАННОЕ|роспись|Подпись|Дальневосточный|"
    r"документы под орг|огрЛек)",
    re.I,
)
CODE = ("public.", "jsonb", "uuid", "rpc(", "supabase", "vercel", "next.js", "worker", "commit", "sql", "curl", "npm ")


def cyr_ratio(text: str) -> float:
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return 0.0
    return sum(1 for ch in letters if "а" <= ch.lower() <= "я") / len(letters)


def guess_subject(text: str, path: str) -> tuple[str, int]:
    """Предмет по содержимому; имя папки — только подсказка.

    Требуем минимум два разных слова темы: одно совпадение слишком часто ловит
    чужой текст (в физике оказывалась «электронная формула» из химии).
    """
    low = text[:6000].lower()
    scores: Counter[str] = Counter()
    hits: Counter[str] = Counter()
    for subject, words in SUBJECTS.items():
        for word in words:
            count = low.count(word)
            if count:
                hits[subject] += 1
                scores[subject] += count
    for folder, subject in FOLDER_HINTS.items():
        if folder.lower() in path.lower():
            scores[subject] += 3
    if not scores:
        return "", 0
    subject, score = scores.most_common(1)[0]
    if hits.get(subject, 0) < 2:
        return "", 0
    return subject, score


GIBBERISH = re.compile(r"(png2pdf|jpg2pdf|сканы|снимок|scan|img\d|фото)", re.I)


def title_for(text: str, path: str) -> str:
    """Заголовок из первой осмысленной строки, но без обрывков OCR.

    Скан рвётся на страницы, и первой строкой часто идёт продолжение фразы
    («Транспортная: - дыхательная»). Такой обрывок хуже имени файла.
    """
    for line in [item.strip().lstrip("#").strip() for item in text.split("\n")][:60]:
        if not (12 <= len(line) <= 130) or len(line.split()) < 3:
            continue
        if BAD_TITLE.search(line) or cyr_ratio(line) < 0.5:
            continue
        if line.endswith((":", "-", ",", ";", "…", "(", "?")):
            continue
        if re.match(r"^\d{1,2}\.\s", line) and len(line) < 30:
            continue
        # Заголовок — короткая строка без «середины предложения»: в OCR первая
        # строка часто обрывок абзаца («где na и nb — коэффициенты…»).
        words = line.split()
        if len(words) > 11 or re.search(r"\b(где|который|которая|это|является)\b", line, re.I):
            continue
        return re.sub(r"\s+", " ", line)
    stem = re.sub(r"\s+", " ", Path(path).stem.replace("_", " ").replace("-", " ")).strip()
    stem = re.sub(r"\s*\(\d+\)$", "", stem)
    return "" if GIBBERISH.search(stem) else stem[:120]


def main() -> None:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    with psycopg.connect(env["DB_URL"], options="-c statement_timeout=600000") as connection:
        with connection.cursor() as cursor:
            cursor.execute("select source_key from public.materials where source_key like 'vuz:%'")
            done = {row[0] for row in cursor.fetchall()}
            cursor.execute("""select lower(title), coalesce(s.slug,'') from public.materials m
                              left join public.subjects s on s.id=m.subject_id""")
            titles = {(row[0], row[1]) for row in cursor.fetchall()}

    spec: list[dict] = []
    stats: Counter[str] = Counter()
    skipped_meta = skipped_short = skipped_subject = 0

    for text_path in sorted(TEXT_DIR.glob("*.txt")):
        key = f"vuz:{text_path.stem}"
        if key in done:
            continue
        text = text_path.read_text(encoding="utf-8", errors="ignore")
        if len(text) < 2000:
            skipped_short += 1
            continue
        head = text[:2500]
        if BAD_TITLE.search(head) or sum(1 for word in CODE if word in head.lower()) >= 2:
            skipped_meta += 1
            continue
        subject, score = guess_subject(text, text_path.stem)
        if not subject or score < 6:
            skipped_subject += 1
            continue
        title = title_for(text, text_path.stem)
        if not title or len(title) < 12 or BAD_TITLE.search(title):
            skipped_meta += 1
            continue
        if (title.lower(), subject) in titles:
            continue
        titles.add((title.lower(), subject))
        spec.append({"subject": subject, "title": title[:150], "path": text_path.stem, "kind": "docx"})
        stats[subject] += 1

    Path(ROOT / ".tmp/spec3.json").write_text(json.dumps(spec, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"кандидатов: {len(spec)}; пропущено: коротких {skipped_short}, служебных {skipped_meta}, без предмета {skipped_subject}")
    for subject, count in stats.most_common():
        print(f"  {subject:26} {count}")


if __name__ == "__main__":
    main()
