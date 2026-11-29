# -*- coding: utf-8 -*-
"""Пересборка формулировок вариантов ответов по методичкам.

Часть заданий собрана с ошибкой: в варианты попал текст следующего вопроса
(«... каналов обратной связи 49.Уровень замыкания подошвенного рефлекса ...»),
часть содержит переносы вёрстки («альфа- адренорецепторы»).

Скрипт заново разбирает варианты из методички: берёт текст вопроса, затем
подряд идущие маркеры «1) 2) 3) …» ровно до ожидаемого числа вариантов,
убирая страницы и снимая переносы внутри слов (только если слитное слово есть
в методичке). Новые варианты печатаются для просмотра; с ключом --write они
записываются в JSON.

Журнал: data/physiology/manuals-2026-11-28/bank-option-fixes.txt.
"""
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import verify_lessons as V  # noqa: E402
import verify_lessons_exact as E  # noqa: E402
import verify_bank_options as O  # noqa: E402

JOURNAL = os.path.join(V.OUTDIR, "bank-option-fixes.txt")
PAGE = re.compile(r"\n\s*\d{1,3}\s*\n")
WORD_BREAK = re.compile(r"([а-яё]{2,})-[ \t]+([а-яё]{2,})", re.IGNORECASE)


def dehyphenate(text, manual):
    def replace(match):
        head, tail = match.group(1), match.group(2)
        return head + tail if (head + tail).lower() in manual else head + "-" + tail

    return WORD_BREAK.sub(replace, text)


JUNK = re.compile(r"\d\)|\d{1,3}\.\s*[А-ЯЁA-Z«(]")


def plausible(site, parsed):
    """Новый вариант должен быть уточнением прежнего, а не чертёжом другого вопроса."""
    if len(parsed) != len(site):
        return False
    hits = 0
    for old, new in zip(site, parsed):
        a, b = E.stream(old)[0], E.stream(new)[0]
        if a == b or a.startswith(b) or b.startswith(a):
            hits += 1
    if hits * 2 < len(site):
        return False
    return not any(JUNK.search(option) for option in parsed)


def parse(question, count, man_stream, man_map, man_text, manual, cursor=None):
    stream, _ = E.stream(question.get("text") or "")
    start = man_stream.find(stream, cursor or 0)
    if start < 0:
        start = man_stream.find(stream) if stream else -1
    if start < 0:
        return None, "вопрос не найден"
    raw_end = man_map[start + len(stream)] if start + len(stream) < len(man_map) else man_map[start]
    chunk = man_text[raw_end:man_map[start] + 3000]
    chunk = PAGE.sub("\n", chunk)
    chunk = " ".join(chunk.split())
    chunk = dehyphenate(chunk, manual)
    bounds = []
    position = 0
    for expected in range(1, count + 1):
        match = re.compile(r"(?<!\d)%d\)\s*" % expected).search(chunk, position)
        if not match:
            return None, "нет маркера %d)" % expected
        bounds.append((match.start(), match.end()))
        position = match.end()
    tail = chunk[position:]
    stop = re.search(r"\s\d{1,3}\.\s*[А-ЯЁA-Z«(]|\s\d+\)\s*", tail)
    tail = tail[:stop.start()] if stop else tail
    options = [chunk[bounds[i][1]:bounds[i + 1][0]] for i in range(len(bounds) - 1)]
    options.append(tail)
    cleaned = [" ".join(o.split()).strip(" ;,*") for o in options]
    if any(not option for option in cleaned):
        return None, "пустой вариант после чистки"
    return cleaned, None


def main():
    write = "--write" in sys.argv
    log, fixed, skipped = [], 0, 0
    for bank_name, files in V.MANUALS:
        man_text, (man_stream, man_map) = O.manual_pages(files)
        manual = man_text.lower()
        path = os.path.join(V.SITE, bank_name)
        doc = json.loads(io.open(path, encoding="utf-8").read())
        changed = False
        for question in [q for _, qs in O.test_blocks(doc) for q in qs]:
            options = [o for o in question.get("options") or [] if isinstance(o, str)]
            result = O.check(question, man_stream, man_map, man_text)
            if result is None or not options:
                continue
            parsed, problem = parse(question, len(options), man_stream, man_map, man_text, manual)
            if parsed is None:
                log.append("пропуск: {0} №{1} — {2}".format(bank_name, question.get("number"), problem))
                skipped += 1
                continue
            if [E.stream(x)[0] for x in parsed] == [E.stream(x)[0] for x in options]:
                continue
            if not plausible(options, parsed):
                log.append("пропуск: {0} №{1} — не сходится с сайтом".format(
                    bank_name, question.get("number")))
                skipped += 1
                continue
            log.append("№{0} {1}: {2} → {3}".format(
                question.get("number"), bank_name, " | ".join(options), " | ".join(parsed)))
            fixed += 1
            if write:
                question["options"] = parsed
                changed = True
        if write and changed:
            raw = io.open(path, "rb").read()
            eol = "\r\n" if b"\r\n" in raw else "\n"
            io.open(path, "w", encoding="utf-8", newline="").write(
                json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", eol) + eol)

    print("к правке: {0}, пропущено: {1}{2}".format(
        fixed, skipped, "" if write else " (пробный прогон, запись не велась)"))
    for line in log:
        print("  " + line)
    if write and log:
        os.makedirs(V.OUTDIR, exist_ok=True)
        with io.open(JOURNAL, "a", encoding="utf-8", newline="\n") as handle:
            for line in log:
                handle.write(line + "\n")


if __name__ == "__main__":
    main()
