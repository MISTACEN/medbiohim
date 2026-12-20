"""Разбор оцифрованных методичек по органике (markdown) в JSON.

Формат markdown (папка `Desktop/вуз/Химия/metodichka-1-zadaniya`):
  **12.** Текст задания          ← жирный номер, дальше 1) 2) 3) варианты
  **12-13.** Установите соответствие  ← таблица: формула | название

Ответы — `otvety.md`, таблицы «№ п/п | ответы» тройками колонок.
Скрипт собирает пункты и ключи и пишет `data/chemistry/methodichka-<дата>.json`.
"""
import argparse, json, re, pathlib, sys

SRC = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз\Химия\metodichka-1-zadaniya")
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "data/chemistry/methodichka-2026-12-14.json")

# Заголовок пункта:
#   **44.** Текст                         — жирный только номер
#   **44. Текст**                         — жирный весь заголовок
#   **50-51. Установите соответствие.**   — диапазон номеров, жирный весь заголовок
# После точки допускается произвольный пробел; тире — дефис или en/em dash.
HEADER_RE = re.compile(
    r"^\*\*\s*(?P<first>\d+)(?:\s*[-–—]\s*(?P<last>\d+))?\.\s*(?P<body>.*)$"
)


def match_header(line: str) -> dict | None:
    """Разобрать строку-заголовок пункта; вернуть {'nums', 'text'} или None."""
    match = HEADER_RE.match(line)
    if not match:
        return None
    body = match.group("body").strip()
    if body.startswith("**"):
        body = body[2:].strip()
    if body.endswith("**"):
        body = body[:-2].strip()
    numbers: list[int] = [int(match.group("first"))]
    if match.group("last"):
        numbers.append(int(match.group("last")))
    return {
        "nums": numbers,
        "text": re.sub(r"\s+", " ", body).strip(),
    }


def parse_topic(path: pathlib.Path, topic: str) -> list[dict]:
    """Пункты одного файла. Тема берётся из имени файла: в части файлов
    заголовок темы стоит как `# Тема`, в части — сразу `## Стр. N`."""
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.lstrip("# ").startswith("Тема") and "Стр." not in line:
            topic = line.lstrip("# ").strip()
            break
    items, current = [], None

    def flush():
        nonlocal current
        if current:
            items.append(current)
            current = None

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        head = match_header(line)
        if head:
            flush()
            current = {
                "nums": head["nums"],
                "text": head["text"],
                "options": [],
                "table": [],
            }
            continue
        if current is None:
            continue
        option = re.match(r"^(\d)\)\s+(.*)$", line)
        if option:
            current["options"].append(option.group(2).strip())
            continue
        if line.startswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if all(set(c) <= set("-: ") for c in cells):
                continue
            if cells and cells[0] in ("Структурная формула", "Формула", "Класс соединений", "Окончание", "Название соединения", "Заместитель", "Обозначение"):
                continue
            current["table"].append(cells)
            continue
        if line.startswith("**") and "Установите соответствие" in line:
            continue
        if line and not line.startswith(">") and not line.startswith("###") and not line.startswith("##"):
            current["text"] = re.sub(r"\s+", " ", f"{current['text']} {line}").strip()
    flush()
    return [dict(item, topic=topic) for item in items]


def parse_answers(path: pathlib.Path) -> dict[str, dict[int, str]]:
    topic, answers = "", {}
    current_topic = ""
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        head = re.match(r"^### Тема (\d+\.\d+)\.", line)
        if head:
            current_topic = head.group(1)
            answers.setdefault(current_topic, {})
            continue
        if not line.startswith("|") or not current_topic:
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if all(set(c) <= set("-: ") for c in cells):
            continue
        for index in range(0, len(cells) - 1, 2):
            number, answer = cells[index], cells[index + 1]
            if number.isdigit() and answer and answer not in ("ответы", "№ п/п"):
                answers[current_topic].setdefault(int(number), answer)
    return answers


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Разбор методичек (markdown) в JSON.")
    parser.add_argument("out_pos", nargs="?", type=pathlib.Path, help="куда писать JSON (старый способ)")
    parser.add_argument("--src", type=pathlib.Path, default=SRC, help="папка с tema-*.md и otvety.md")
    parser.add_argument("--out", type=pathlib.Path, default=None, help="куда писать JSON")
    parser.add_argument("--dry", action="store_true", help="только разобрать и напечатать статистику, не писать файл")
    args = parser.parse_args(argv)
    src = args.src
    out = args.out or args.out_pos or OUT

    files = sorted(src.glob("tema-*.md"))
    result, total = [], 0
    answers = parse_answers(src / "otvety.md")
    for file in files:
        topic_number = re.match(r"tema-(\d+)-(\d+)", file.stem)
        key = f"{topic_number.group(1)}.{topic_number.group(2)}" if topic_number else ""
        for item in parse_topic(file, key):
            item["answer"] = answers.get(key, {}).get(item["nums"][0], "")
            result.append(item)
            total += 1

    if not args.dry:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")

    with_options = sum(1 for item in result if item["options"])
    with_table = sum(1 for item in result if item["table"])
    with_answer = sum(1 for item in result if item["answer"])
    suffix = " (dry)" if args.dry else ""
    print(f"пунктов: {total} | с вариантами: {with_options} | таблицей: {with_table} | с ключом: {with_answer}{suffix}")
    by_topic = {}
    for item in result:
        by_topic.setdefault(item["topic"], [0, 0])
        by_topic[item["topic"]][0] += 1
        by_topic[item["topic"]][1] += 1 if item["answer"] else 0
    for topic, (count, answered) in list(by_topic.items()):
        print(f"  {topic[:60]:60} {count:3} пунктов, ключей {answered}")


if __name__ == "__main__":
    main()
