#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Извлечение эталонов для пустых вопросов гистологии из локальных источников.

Задача: для каждого вопроса без ответа в public/content/histology/*.json найти
ДОСЛОВНЫЙ ответ в методичках/сборниках кафедры. Ответ засчитывается только если
он стоит в источнике сразу после текста вопроса за маркером «Ответ:» /
«Эталон:» / «Решение:». Пересказ, догадка и «по смыслу» не принимаются —
вопрос остаётся пустым и попадает в отчёт как `without_source`.

Источники (.doc/.docx) читаются без python-docx и без Word: docx — это zip с
word/document.xml, doc — через antiword. Файлы только читаются.

Запуск:
  python tools/histology/extract_missing_answers.py            # отчёт + JSON
  python tools/histology/extract_missing_answers.py --out PATH

Выход (по умолчанию .tmp/histology-answers/candidates.json):
  {
    "summary": {...},
    "candidates": [{id, text, answer, source_file, source_quote, confidence}],
    "without_source": [{id, text, bank, reason}]
  }
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

REPO = Path(__file__).resolve().parents[2]
CONTENT = REPO / "public" / "content" / "histology"
DEFAULT_OUT = REPO / ".tmp" / "histology-answers" / "candidates.json"
SRC = Path(os.environ.get("HISTOLOGY_SOURCES") or r"C:\\Users\\MISTACEN\\Desktop\\вуз\\01_Гистология")

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
ANSWER_MARK = re.compile(r"^\s*(?:Ответ|Эталон|Решение|Ключ)\s*[:.\-–—]", re.I)

# Источники, которые нельзя считать кафедральными. «Ответы-к-экзамену» —
# производная выгрузка из БД (шапка «подготовлено 14 ноября 2026 г.»), в ней
# ответы сдвинуты относительно вопросов (аудит P-55) и много генераций
# «Учебный конспект MEDBIOHIM». Дословным источником она не является.
REJECTED_SOURCES = {"Ответы-к-экзамену-histology.docx"}
REJECTED_PREFIXES = ("учебный конспект medbiohim",)


def norm(text: str) -> str:
    return re.sub(r"[^a-zа-яё0-9]+", " ", text.lower()).strip()


def fix_mojibake(text: str) -> str:
    if any(0x2500 <= ord(ch) <= 0x259F for ch in text):
        try:
            return text.encode("cp866").decode("cp1251")
        except (UnicodeEncodeError, UnicodeDecodeError):
            return text
    return text


def docx_units(path: Path) -> list[str]:
    with zipfile.ZipFile(path) as archive:
        document = ET.fromstring(archive.read("word/document.xml"))
    units = []
    for paragraph in document.iter(W + "p"):
        text = fix_mojibake("".join(node.text or "" for node in paragraph.iter(W + "t")).strip())
        if text:
            units.append(text)
    return units


def doc_units(path: Path) -> list[str]:
    for args in (["antiword", "-m", "UTF-8.txt", str(path)], ["antiword", str(path)]):
        try:
            raw = subprocess.run(args, capture_output=True, timeout=120).stdout
        except (OSError, subprocess.TimeoutExpired):
            continue
        if not raw:
            continue
        for encoding in ("utf-8", "cp1251"):
            try:
                text = raw.decode(encoding)
            except UnicodeDecodeError:
                continue
            if text.count("\ufffd") == 0:
                return [line.strip() for line in text.splitlines() if line.strip()]
    return []


def load_sources(src: Path) -> dict[str, list[str]]:
    corpus: dict[str, list[str]] = {}
    if not src.is_dir():
        raise SystemExit(f"нет папки источников: {src}")
    for path in sorted(src.rglob("*")):
        if not path.is_file():
            continue
        if path.name in REJECTED_SOURCES:
            continue
        suffix = path.suffix.lower()
        rel = str(path.relative_to(src)).replace("\\", "/")
        if suffix == ".docx" and "$" not in path.name:
            try:
                units = docx_units(path)
            except (zipfile.BadZipFile, KeyError, ET.ParseError):
                continue
            if units:
                corpus[rel] = units
        elif suffix == ".doc" and "$" not in path.name:
            units = doc_units(path)
            if units:
                corpus[rel] = units
    return corpus


def content_gaps() -> list[dict]:
    gaps = []
    for path in sorted(CONTENT.glob("*.json")):
        if path.name == "index.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for bank_index, bank in enumerate(data.get("banks") or []):
            for question in bank.get("questions") or []:
                if str(question.get("answer") or "").strip():
                    continue
                gaps.append(
                    {
                        "id": f"{path.name}:{bank_index}:{question.get('number')}",
                        "file": path.name,
                        "bank": bank.get("title") or "",
                        "kind": bank.get("kind") or ("mcq" if question.get("options") else "open"),
                        "number": question.get("number"),
                        "text": question.get("text") or "",
                        "options": question.get("options") or [],
                    }
                )
    return gaps


class Document:
    """Текст источника + нормализованный поток слов с картой обратно в оригинал.

    Ищем по нормализованному тексту (пунктуация и регистр не мешают), но
    возвращаем цитату в исходном написании: для каждой позиции нормализованного
    потока хранится номер слова, а для слова — его смещения в оригинале.
    """

    WORD = re.compile(r"[a-zа-яё0-9]+")

    def __init__(self, name: str, units: list[str]) -> None:
        self.name = name
        self.units = units
        self.unit_starts: list[int] = []
        position = 0
        for unit in units:
            self.unit_starts.append(position)
            position += len(unit) + 1
        self.raw = "\n".join(units)
        self.starts: list[int] = []
        self.ends: list[int] = []
        parts: list[str] = []
        for match in self.WORD.finditer(self.raw.lower()):
            self.starts.append(match.start())
            self.ends.append(match.end())
            parts.append(match.group())
        self.flat = " ".join(parts)
        # начало каждого слова в нормализованном потоке
        self.flat_starts: list[int] = []
        position = 0
        for part in parts:
            self.flat_starts.append(position)
            position += len(part) + 1

    def unit_index_at(self, raw_pos: int) -> int:
        import bisect

        return max(0, bisect.bisect_right(self.unit_starts, raw_pos) - 1)

    def slice(self, start: int, end: int) -> str:
        """Оригинальный текст между позициями нормализованного потока."""
        import bisect

        if not self.flat_starts:
            return ""
        first = max(0, bisect.bisect_right(self.flat_starts, start) - 1)
        last = bisect.bisect_left(self.flat_starts, end) - 1
        if last < first:
            return ""
        return self.raw[self.starts[first] : self.ends[last]]


def source_index(corpus: dict[str, list[str]]) -> list[Document]:
    return [Document(name, units) for name, units in corpus.items()]


def find_verbatim(gap: dict, index: list[Document]) -> dict | None:
    """Дословный ответ: строка-маркер «Ответ:» сразу после строки вопроса.

    Маркер ищется в исходных строках источника, а не в нормализованном
    потоке: иначе «решение» ловится внутри «решением», а «ответ» — внутри
    «ответственность». Это важнее полноты: лучше оставить вопрос пустым,
    чем записать чужой текст.
    """
    key = norm(gap["text"])[:120]
    if len(key) < 25:
        return None
    for doc in index:
        pos = doc.flat.find(key)
        if pos < 0:
            continue
        import bisect

        first_word = max(0, bisect.bisect_right(doc.flat_starts, pos) - 1)
        unit = doc.unit_index_at(doc.starts[first_word])
        for step in (1, 2):
            next_unit = unit + step
            if next_unit >= len(doc.units):
                break
            marker = ANSWER_MARK.match(doc.units[next_unit])
            if not marker:
                continue
            parts = [doc.units[next_unit][marker.end() :].strip(" .;:—-")]
            for follow in doc.units[next_unit + 1 : next_unit + 8]:
                if ANSWER_MARK.match(follow) or re.match(r"^\s*Вопрос\s*\d+", follow, re.I):
                    break
                if re.match(r"^\s*Тема\s*[:.]", follow, re.I):
                    break
                if follow.strip():
                    parts.append(follow.strip())
            answer = " ".join(part for part in parts if part).strip()
            if len(norm(answer)) >= 3:
                return {
                    "answer": answer[:1200],
                    "source_file": doc.name,
                    "source_locator": f"{doc.name}#абзац-{next_unit + 1}",
                    "source_quote": (doc.units[unit] + "\n" + doc.units[next_unit])[:600],
                    "confidence": "verbatim",
                }
    return None


def answered_duplicate(gap: dict, answered: dict[str, dict]) -> dict | None:
    twin = answered.get(norm(gap["text"]))
    if not twin:
        return None
    return {
        "answer": twin["answer"],
        "source_file": twin["id"],
        "source_locator": f"content:{twin['id']}",
        "source_quote": twin["text"][:300],
        "confidence": "duplicate",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, default=SRC)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    gaps = content_gaps()
    answered = {}
    for path in sorted(CONTENT.glob("*.json")):
        if path.name == "index.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for bank_index, bank in enumerate(data.get("banks") or []):
            for question in bank.get("questions") or []:
                answer = str(question.get("answer") or "").strip()
                if not answer:
                    continue
                answered.setdefault(
                    norm(question.get("text") or ""),
                    {
                        "id": f"{path.name}:{bank_index}:{question.get('number')}",
                        "text": question.get("text") or "",
                        "answer": answer,
                    },
                )

    corpus = load_sources(args.sources)
    index = source_index(corpus)
    candidates, without_source, rejected = [], [], []
    for gap in gaps:
        found = answered_duplicate(gap, answered) or find_verbatim(gap, index)
        if found and norm(found["answer"]).startswith(REJECTED_PREFIXES):
            rejected.append({**gap, **found, "reject_reason": "сгенерированный текст, не источник"})
            found = None
        if found:
            candidates.append({**gap, **found})
        else:
            without_source.append(
                {
                    "id": gap["id"],
                    "file": gap["file"],
                    "bank": gap["bank"],
                    "kind": gap["kind"],
                    "number": gap["number"],
                    "text": gap["text"],
                    "reason": "в локальных источниках вопрос есть без эталона"
                    if len(norm(gap["text"])) >= 25
                    else "текст вопроса короче 25 знаков — сверка невозможна",
                }
            )

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sources_dir": str(args.sources),
        "source_files": len(corpus),
        "skipped_sources": sorted(REJECTED_SOURCES),
        "source_units": sum(len(units) for units in corpus.values()),
        "summary": {
            "gaps": len(gaps),
            "candidates": len(candidates),
            "without_source": len(without_source),
            "rejected_answer_text": len(rejected),
            "by_kind": {
                kind: sum(1 for gap in gaps if gap["kind"] == kind) for kind in ("mcq", "open")
            },
        },
        "candidates": candidates,
        "without_source": without_source,
        "rejected": rejected,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"источников: {len(corpus)} файлов, {report['source_units']} абзацев")
    print(f"пустых эталонов: {len(gaps)} (mcq {report['summary']['by_kind']['mcq']}, open {report['summary']['by_kind']['open']})")
    print(f"дословных кандидатов: {len(candidates)}")
    print(f"без источника: {len(without_source)}")
    if rejected:
        print(f"отклонено (не источник): {len(rejected)}")
    print(f"отчёт: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
