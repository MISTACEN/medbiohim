"""Чинит названия материалов, взятые из служебной шапки документа.

Заголовок брался из первой строки файла, и у методичек это оказывается
«МИНЗДРАВ РОССИИ», «Государственное бюджетное образовательное учреждение» или
просто «1.Ядро анализатора…» — вопрос из банка вместо названия банка. Так в
списке материалов появлялись по пять одинаковых «МИНЗДРАВ РОССИИ».

Правим только явный мусор: имя берём из `source_key`, отбрасываем папки
предмета и расширение. Содержательные заголовки не трогаем.
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]

JUNK = re.compile(
    r"^(МИНЗДРАВ|Министерство|федеральное государственное|Государственное бюджетное|"
    r"Дальневосточный|Кафедра|1\.\s*Ядро|theoryQuestions|А\. в\.|к\. в\.|А\. К\.|Н\.А\.|"
    r"МИНИСТЕР|Под редакцией|Государственное образовательное|--- лист|^\()",
    re.I,
)

FOLDER_TOKENS = {
    "Гистология", "Анатомия", "Биология", "паразитология", "Химия", "Физика",
    "математика", "Физиология", "Латинский", "английский", "История", "Информатика",
    "Проекты", "доклады", "Прочее", "Тесты", "Конспекты", "Учебники", "атласы",
    "документы", "учебники", "Методички", "и",
}

# Названия, которые в папке выглядят как шифр
PRETTY = {
    "Физ.крови-эндМБХ": "Физиология крови и эндокринной системы (МБХ-22)",
    "физиология дых. - выделения МБХ": "Физиология дыхания и выделения (МБХ-23)",
    "Физиология ЦНС МБХ для практических работ самостоятельной работы": "Физиология ЦНС: практические работы и самостоятельная работа (МБХ)",
    "Вводное занятие Физиология возбудимых систем Для практических занятий": "Вводное занятие: физиология возбудимых систем",
    "Физиол.сенс.сист.ВНД23МБХWord 4": "Физиология сенсорных систем и ВНД (МБХ-23)",
    "математ анализ для МБХ руководство для студ ауд": "Математический анализ для МБХ: руководство для аудиторных занятий",
    "цнс": "Банк вопросов по физиологии ЦНС (скан)",
    "ЦНС скан": "Банк вопросов по анатомии ЦНС (скан)",
    "доделано": "Паразитология: конспект (доработка)",
    "доделано ПДФ": "Паразитология: конспект (PDF)",
    "Онтогенез скан": "Онтогенез (скан)",
    "Цитол эмбр. для самоподготовки 2024 г": "Цитология и эмбриология для самоподготовки, 2024",
    "Пособие АНАТОМИЯ": "Пособие по анатомии",
    "Сборник тест зад по общ. частн. гист. 2008": "Сборник тестовых заданий по общей и частной гистологии, 2008",
    "Сборник тестовых заданий по общей гистологии": "Сборник тестовых заданий по общей гистологии",
    "до заполнить": "Химия: черновик для заполнения",
    "Сборник тест зад по общ. частн. гист": "Сборник тестовых заданий по общей и частной гистологии, 2008",
    "Цитол эмбр. для самоподготовки г": "Цитология и эмбриология для самоподготовки, 2024",
    "Вводное занятие возбудимых систем Для практических занятий": "Вводное занятие: физиология возбудимых систем",
    "ЦНС МБХ для практических работ самостоятельной работы": "Физиология ЦНС: практические работы и самостоятельная работа (МБХ)",
    "Plx язык": "Латинский язык: программа 2024–2025",
    "Bekish VIa Meditsinskaia biologiia i obshchaia genetika Praktikum": "Бекиш Л. С. и др. — Медицинская биология и общая генетика: практикум",
    "Biologia chast 1- Yarygin": "Ярыгин В. Н. — Биология, часть 1",
    "Biologia chast 2 - Yarygin": "Ярыгин В. Н. — Биология, часть 2",
    "NamDU-ARM-736-Биология 1": "Биология: конспект, часть 1",
    "Физикасеминар": "Физика: семинар",
    "Химия ответы": "Химия: ответы на экзаменационные вопросы",
    "Химия ответы 2": "Химия: ответы на экзаменационные вопросы (часть 2)",
    "Бекиш Медицинская биология общая генетика Практикум": "Бекиш Л. С. и др. — Медицинская биология и общая генетика: практикум",
    "Бекиш Медицинская биология общая генетика Практикум 2": "Бекиш Л. С. и др. — Медицинская биология и общая генетика: практикум",
    "Методичка по миологии": "Методичка по миологии",
    "Экспрессия генов": "Экспрессия генов",
    "BiologyIIsem": "Биология, II семестр (PDF)",
    "2024-2025 300501-1-2024 plx Латинский язык": "Латинский язык: программа 2024–2025",
    "Agadzhanyan N A Osnovy fiziologii cheloveka Tom 1 1": "Агаджанян Н. А. и др. — Основы физиологии человека, том 1",
}

AUTHORS = {
    "Atlas_po_normalnoy_fiziologii_Chesnokov": "Коробков А. В., Чеснокова С. А. — Атлас по нормальной физиологии",
    "Sudakov_K_V_Normalnaya_fiziologia": "Судаков К. В. — Нормальная физиология",
    "Дондува_Биология_развития_т.1": "Дондуа А. К. — Биология развития, том 1",
    "Дондува_Биология_развития_т.2": "Дондуа А. К. — Биология развития, том 2",
    "Dondua_A_K_Biologia_razvitia_t_1": "Дондуа А. К. — Биология развития, том 1",
    "Dondua_A_K_Biologia_razvitia_t_2": "Дондуа А. К. — Биология развития, том 2",
}


def title_from_key(source_key: str) -> str:
    raw = source_key.split(":", 1)[-1]
    for needle, pretty in AUTHORS.items():
        if needle in raw:
            return pretty
    raw = re.sub(r"\.(pdf|docx?|pptx?|xlsx?|md|txt)$", "", raw, flags=re.I)
    parts = [part for part in re.split(r"[/_\\]", raw) if part]
    parts = [part for part in parts if part not in FOLDER_TOKENS and not re.fullmatch(r"\d{2,}", part)]
    name = " ".join(parts)
    name = re.sub(r"^[\d\s_.-]+", "", name)
    name = re.sub(r"\s*\(\d+\)\s*$", "", name)
    name = re.sub(r"\s+", " ", name).strip(" .-_")
    if name in PRETTY:
        return PRETTY[name]
    if name and name[0].islower():
        name = name[0].upper() + name[1:]
    return name[:160]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip().strip('"')

    plan: list[tuple[str, str, str, str]] = []
    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(
            """select m.id, m.title, m.source_key, coalesce(s.slug,'') from public.materials m
               left join public.subjects s on s.id=m.subject_id
               where m.source_key like 'vuz:%'"""
        )
        for material_id, title, source_key, subject in cursor.fetchall():
            if not JUNK.search(title or ""):
                continue
            new_title = title_from_key(source_key)
            if not new_title or new_title.lower() == (title or "").lower():
                continue
            plan.append((material_id, title, new_title, subject))

    print(f"к переименованию: {len(plan)}")
    for _, old, new, subject in plan:
        print(f"  [{subject[:22]:22}] {old[:44]!r} → {new[:74]!r}")

    if not args.apply:
        print("сухой прогон: запустите с --apply")
        return

    with psycopg.connect(env["DB_URL"]) as connection, connection.cursor() as cursor:
        for material_id, _, new_title, _ in plan:
            cursor.execute(
                "update public.materials set title=%s, updated_at=now() where id=%s",
                (new_title, material_id),
            )
        connection.commit()
    print(f"обновлено: {len(plan)}")


if __name__ == "__main__":
    main()
