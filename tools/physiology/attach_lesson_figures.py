"""Схемы из методички возбудимых систем → картинки на сайте.

В `vozbudimye-sistemy-2026-11-28-v2.docx` 22 рисунка; в остальных сборниках
картинок нет, поэтому раньше весь раздел был без схем. Скрипт вынимает их,
сжимает, кладёт в `public/content/physiology/images/` и прикрепляет к той
позиции, к которой рисунок относится в документе.

Привязка: рисунок стоит сразу после блока «Ответ/Разбор/Протокол и вывод»,
поэтому владелец — предшествующий вопрос (нумерованный абзац), а для
практических работ — «Протокол и вывод». Три случая задаются явно
(OVERRIDES): в документе ответ и рисунок стоят у чужого задания.

Запуск: python tools/physiology/attach_lesson_figures.py [--apply]
"""

from __future__ import annotations

import argparse
import difflib
import json
import pathlib
import re
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
DOCX = ROOT / "docs" / "physiology-explanations" / "vozbudimye-sistemy-2026-11-28-v2.docx"
CONTENT = ROOT / "public" / "content" / "physiology"
IMAGES = CONTENT / "images"

# Имя файла по содержанию схемы (порядок — как в документе).
NAMES = {
    "image1.png": ("vozb-predmet-fiziologii", "Схема к вопросу о предмете физиологии"),
    "image2.png": ("vozb-sistemnyj-podhod", "Схема системного подхода и функциональной системы"),
    "image3.png": ("vozb-pd-toki-fazy", "Сопряжённые графики: ПД, ионные токи и фазы возбудимости"),
    "image4.png": ("vozb-membrana", "Строение биологической мембраны"),
    "image5.png": ("vozb-transport", "Пассивный и активный транспорт ионов"),
    "image6.png": ("vozb-potencial-pokoya", "Формирование потенциала покоя"),
    "image7.png": ("vozb-pd-grafik", "График потенциала действия"),
    "image8.png": ("vozb-galvani", "Опыт Гальвани без металлов"),
    "image9.png": ("vozb-depolyarizaciya", "Деполяризация мембраны"),
    "image10.png": ("vozb-repolyarizaciya", "Реполяризация и следовая гиперполяризация"),
    "image11.png": ("vozb-sila-dlitelnost", "Кривая силы-длительности"),
    "image12.png": ("vozb-akkomodaciya", "Аккомодация: закон градиента раздражения"),
    "image13.png": ("vozb-optimum-pessimum", "Оптимум и пессимум частоты раздражения"),
    "image14.png": ("vozb-polyarnyj-zakon", "Полярный закон раздражения"),
    "image15.png": ("vozb-hronaksiya", "Реобаза и хронаксия на кривых силы-длительности"),
    "image16.png": ("vozb-sinapsy", "Виды межнейрональных синапсов"),
    "image17.png": ("vozb-sinaps-shema", "Схема химического синапса"),
    "image18.png": ("vozb-neironografiya", "Установка для нейронографии"),
    "image19.png": ("vozb-erlangera-gassera", "Опыт Эрлангера и Гассера"),
    "image20.png": ("vozb-elektromehanicheskoe-sopryazhenie", "Электромеханическое сопряжение"),
    "image21.png": ("vozb-emg", "Электромиограмма сгибателей пальцев"),
    "image22.png": ("vozb-tetanus", "Тетаническое сокращение мышцы"),
}

# Рисунки, которые в документе стоят не под своим заданием.
OVERRIDES = {
    "image3.png": ("vozbudimye-sistemy-2-1", "tasks", "сопряженные графики"),
    "image8.png": ("vozbudimye-sistemy-2-1", "practical", "гальвани"),
    "image18.png": ("vozbudimye-sistemy-2-3", "practical", "нейронограф"),
    "image19.png": ("vozbudimye-sistemy-2-3", "practical", "эрлангер"),
    "image21.png": ("vozbudimye-sistemy-2-4", "practical", "электромиограф"),
}

LATIN = str.maketrans("aecopxykmtHBKOPCTAMXE", "аесорхукмтНВКОРСТАМХЕ")


def canon(value: str) -> str:
    text = (value or "").lower().replace("ё", "е").translate(LATIN)
    return re.sub(r"\s+", " ", re.sub(r"[^0-9а-яa-z]+", " ", text)).strip()


def paragraphs() -> list[tuple[str, list[str]]]:
    with zipfile.ZipFile(DOCX) as archive:
        rels = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="([^"]+)"', archive.read("word/_rels/document.xml.rels").decode()))
        body = archive.read("word/document.xml").decode()
    rows = []
    for block in re.findall(r"<w:p[ >].*?</w:p>", body, re.S):
        text = "".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", block, re.S)).strip()
        images = [rels[rid] for rid in re.findall(r'r:embed="(rId\d+)"', block) if rid in rels]
        rows.append((text, images))
    return rows


def anchors(rows) -> dict[str, str]:
    """Рисунок → текст вопроса (или протокола), после которого он стоит."""
    result: dict[str, str] = {}
    question = ""
    answer = ""
    for text, images in rows:
        if re.match(r"^\d+\.\s*\S", text):
            question = text
        if re.match(r"^(Протокол и вывод|Ответ|Разбор)\.", text):
            answer = text
        for image in images:
            if image in result:
                continue
            # у практических работ якорь — сам протокол, у остальных — вопрос
            result[image] = answer if "Протокол и вывод" in answer else question
    return result


def find_item(manual: dict, image: str, anchor: str):
    lesson_id, field, needle = OVERRIDES.get(image, (None, None, None))
    if lesson_id:
        for lesson in manual["lessons"]:
            if lesson["id"] != lesson_id:
                continue
            for pos, item in enumerate(lesson.get(field, [])):
                haystack = canon(item.get("text", "" ) if isinstance(item, dict) else str(item))
                if field == "practical" and isinstance(item, dict):
                    haystack = canon(item.get("title", "") + " " + " ".join(item.get("body", [])[:2]))
                if needle in haystack:
                    return lesson_id, field, pos, item
        return None
    key = canon(re.sub(r"^\d+\.\s*", "", anchor))
    if not key:
        return None
    candidates = []
    for lesson in manual["lessons"]:
        for field in ("questions", "tasks", "situational"):
            for pos, item in enumerate(lesson.get(field, [])):
                if isinstance(item, dict):
                    candidates.append((lesson["id"], field, pos, item))
        for group in lesson["tests"]:
            for question in group["questions"]:
                candidates.append((lesson["id"], "test", question["number"], question))
    for bank in manual["banks"]:
        for question in bank["questions"]:
            candidates.append(("bank", "test", question["number"], question))
    for lesson_id, field, pos, item in candidates:
        if canon(item.get("text", "")) == key:
            return lesson_id, field, pos, item
    # В документе формулировка может быть длиннее/короче, чем в контенте:
    # сначала сравниваем начало, затем — по схожести.
    for lesson_id, field, pos, item in candidates:
        other = canon(item.get("text", ""))
        if other and (other.startswith(key[:60]) or key.startswith(other[:60])):
            return lesson_id, field, pos, item
    best, best_ratio = None, 0.0
    for lesson_id, field, pos, item in candidates:
        ratio = difflib.SequenceMatcher(None, key[:80], canon(item.get("text", ""))[:80]).ratio()
        if ratio > best_ratio:
            best, best_ratio = (lesson_id, field, pos, item), ratio
    return best if best_ratio >= 0.8 else None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    rows = paragraphs()
    anchor_of = anchors(rows)
    manual = json.loads((CONTENT / "vozbudimye-sistemy.json").read_text(encoding="utf-8"))
    IMAGES.mkdir(parents=True, exist_ok=True)

    attached = skipped = 0
    with zipfile.ZipFile(DOCX) as archive:
        for media in sorted(archive.namelist()):
            if not media.startswith("word/media/"):
                continue
            base = pathlib.PurePosixPath(media).name
            slug, alt = NAMES.get(base, (f"vozb-{base.rsplit('.', 1)[0]}", "Схема из методички"))
            target = find_item(manual, base, anchor_of.get(media.removeprefix("word/"), ""))
            if not target:
                print(f"НЕ ПРИВЯЗАН: {base}")
                continue
            lesson_id, field, pos, item = target
            markdown = f"![{alt}](/content/physiology/images/{slug}.png)"
            key = "protocol" if field == "practical" else "explanation" if field == "test" else "answer"
            current = item.get(key, "")
            if slug in current:
                skipped += 1
                continue
            print(f"{base:12} → {lesson_id}/{field}#{pos} [{key}] «{(item.get('text') or item.get('title') or '')[:48]}»")
            if args.apply:
                item[key] = (current + "\n\n" + markdown).strip()
                data = archive.read(media)
                (IMAGES / f"{slug}.png").write_bytes(data)
            attached += 1

    print(f"\nпривязано: {attached}, уже было: {skipped}" + ("" if args.apply else " (сухой прогон, добавьте --apply)"))
    if args.apply:
        (CONTENT / "vozbudimye-sistemy.json").write_text(json.dumps(manual, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
