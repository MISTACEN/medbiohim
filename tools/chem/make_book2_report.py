#!/usr/bin/env python3
"""Собирает Word-документ по книге 2: что разобрано, что с ключом, что с парой.

Документ — для сверки глазами: в таблице по каждому вопросу с ключом-цифрой стоит
картинка самого вопроса (включая строку ОТВЕТ), текст вопроса, варианты банка и имя файла.
"""
from __future__ import annotations

import glob
import json
import os
import re

from docx import Document
from docx.shared import Cm, Pt

REPO = r"C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main"
CROPS = r"C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/qfull"


def norm(value: str) -> str:
    value = str(value or "").replace("ё", "е").lower()
    return re.sub(r"[^a-zа-я0-9]+", " ", value).strip()


def tokens(text: str) -> set[str]:
    return {word for word in norm(text).split() if len(word) >= 5}


def load() -> dict:
    book = json.load(open(os.path.join(REPO, "data/chemistry/book/book2-typed.json"), encoding="utf-8"))
    banks = {}
    for path in glob.glob(os.path.join(REPO, "public/content/portals/mc-organic-part1-*.json")):
        data = json.load(open(path, encoding="utf-8"))
        match = re.search(r"(\d+\.\d+)", str(data.get("topic") or ""))
        if match:
            banks[match.group(1)] = data
    crops = {}
    for item in json.load(open(os.path.join(CROPS, "manifest.json"), encoding="utf-8")):
        if item.get("kind") == "full":
            crops[(item["question"], item["page"])] = item["file"]
    return {"book": book, "banks": banks, "crops": crops}


def digits(book: dict) -> list[tuple[dict, str]]:
    return [(question, theme["code"]) for theme in book["themes"] for question in theme["questions"]
            if question["answer"].strip().isdigit()]


def pair_for(question: dict, theme: str, banks: dict) -> tuple[dict | None, str]:
    bank = banks.get(theme)
    if bank and theme != "без темы":
        for candidate in bank.get("questions") or []:
            if str(candidate.get("id")) == str(question["number"]):
                score = len(tokens(question["text"]) & tokens(candidate.get("text", ""))) / max(1, len(tokens(question["text"])))
                if score >= 0.6:
                    return candidate, "номер+текст"
                break
    best, best_score = None, 0.0
    for data in banks.values():
        for candidate in data.get("questions") or []:
            other = tokens(candidate.get("text", ""))
            mine = tokens(question["text"])
            if not other or not mine:
                continue
            score = len(mine & other) / len(mine)
            if score > best_score:
                best, best_score = candidate, score
    if best is not None and best_score >= 0.7:
        return best, f"по тексту ({best_score:.2f})"
    return None, ""


def main() -> int:
    data = load()
    entries = digits(data["book"])
    rows, missing = [], []
    for question, theme in entries:
        candidate, how = pair_for(question, theme, data["banks"])
        if candidate is None:
            missing.append((theme, question))
        else:
            rows.append((theme, question, candidate, how))

    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(9)

    title = doc.add_paragraph()
    run = title.add_run("Химия, книга 2: разбор с первой страницы, ключи и пары с банком")
    run.bold = True
    run.font.size = Pt(16)

    doc.add_paragraph(
        "Источник: «Органическая и физическая химия. Сборник тестовых заданий. Часть I» "
        "(ДВГМУ, Хабаровск, 2016), 176 страниц. На титуле книги: 18 тем, 178 вопросов; "
        "часть тем набрана текстом, часть — сканы. Ключи: строка «ОТВЕТ: …» в самом задании "
        "и сводные таблицы ответов на страницах 160–168."
    )

    doc.add_paragraph()
    stats = doc.add_paragraph()
    stats.add_run("Сводка\n").bold = True
    filled_total = 0
    filled_vision = 0
    for _, bank in data["banks"].items():
        for question in bank.get("questions") or []:
            source = str(question.get("answer_source") or "")
            if source:
                filled_total += 1
                if source == "book2-vision":
                    filled_vision += 1
    summary = [
        f"Разобрано блоков набранных страниц: {sum(len(t['questions']) for t in data['book']['themes'])}",
        f"Из них с ключом-цифрой (ОТВЕТ: 1…5): {len(entries)}",
        f"Сопоставлено с банками на сайте: {len(rows)}",
        f"Без пары: {len(missing)} (подписи к фрагментам сканов и вопросы с переписанным текстом)",
        f"Ответов проставлено в банки: {filled_total} (из них прочитано с картинок через зрение: {filled_vision})",
    ]
    for line in summary:
        doc.add_paragraph(line, style="List Bullet")

    doc.add_paragraph(
        "Пары ставятся по номеру задания внутри темы: id вопроса в банке совпадает с книжным номером. "
        "Текст служит проверкой; если текст расходится, пара не ставится — лучше пусто, чем чужой ключ."
    )

    heading = doc.add_paragraph()
    heading.add_run(f"Вопросы с ключом и парой в банке ({len(rows)})").bold = True
    heading.runs[0].font.size = Pt(12)

    for index, (theme, question, candidate, how) in enumerate(rows, start=1):
        block = doc.add_paragraph()
        block.add_run(f"{index}. Тема {theme}, № {question['number']} — ключ книги: {question['answer']} ({how})").bold = True
        doc.add_paragraph(f"Вопрос в книге: {question['text'][:220]}")
        options = candidate.get("options") or []
        if options:
            doc.add_paragraph("Варианты банка: " + " · ".join(str(option)[:48] for option in options[:6]))
        doc.add_paragraph(f"В банке: id {candidate.get('id')}, вопрос «{str(candidate.get('text'))[:150]}»")

        crop = None
        for (number, page), name in data["crops"].items():
            if number == question["number"]:
                crop = os.path.join(CROPS, name)
                break
        if crop and os.path.exists(crop):
            doc.add_paragraph(f"Картинка вопроса со строкой ответа: {os.path.basename(crop)}")
            doc.add_picture(crop, width=Cm(11))

    if missing:
        heading = doc.add_paragraph()
        heading.add_run(f"Без пары: {len(missing)}").bold = True
        heading.runs[0].font.size = Pt(12)
        doc.add_paragraph(
            "Здесь либо подпись к вставленному фрагменту скана («…(фрагмент скана)»), либо вопрос, "
            "чей текст в банке переписан настолько иначе, что не совпали ни номер, ни слова."
        )
        for theme, question in missing:
            doc.add_paragraph(f"Тема {theme}, № {question['number']}: {question['text'][:160]}", style="List Bullet")

    doc.add_paragraph()
    doc.add_paragraph(
        "Что осталось: прочитать картинки вариантов и проставить ключи в банки — "
        "49 вопросов ждут этой сверки. Ключи в книге есть, поэтому работа не творческая, а механическая."
    )

    out_dir = os.path.join(REPO, "docs")
    target = os.path.join(out_dir, "CHEM-BOOK2-REPORT-2026-12-08.docx")
    try:
        doc.save(target)
    except PermissionError:
        target = target.replace(".docx", "-v2.docx")
        doc.save(target)
    print("сохранено:", target, os.path.getsize(target), "байт")
    print("пар:", len(rows), "| без пары:", len(missing))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
