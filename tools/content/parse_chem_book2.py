"""Разбор сборника ДВГМУ по органической химии (Часть I), построчно.

Пункт в Word занимает несколько строк: первая — стем, дальше варианты и
«Ответ: N». Нумерация вариантов начинается с «2)», первый идёт без номера.
"""
import re, json, zipfile, pathlib, sys

SRC = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз\04_Химия\Тесты\Органическая и физическая химия. Сборник тестовых заданий. Часть I.docx")
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data/chemistry/book-part1.json")

with zipfile.ZipFile(SRC) as z:
    xml = z.read("word/document.xml").decode("utf-8", "ignore")
xml = re.sub(r"</w:p>", "\n", xml)
text = re.sub(r"<[^>]+>", "", xml).replace("\u00a0", " ").replace("&apos;", "'")
lines = [re.sub(r"\s+", " ", line).strip() for line in text.split("\n") if line.strip()]

def split_options(rest: str):
    markers = list(re.finditer(r"(?:^|[\s;])(\d+)\)\s*", rest))
    options = []
    if markers and int(markers[0].group(1)) == 2:
        head = rest[: markers[0].start()].strip(" ;")
        if head:
            options.append(head)
    for index, marker in enumerate(markers):
        start = marker.end()
        end = markers[index + 1].start() if index + 1 < len(markers) else len(rest)
        label = re.sub(r"\s*Ответ:.*$", "", rest[start:end]).strip(" ;.,")
        if label:
            options.append(re.sub(r"\s+", " ", label))
    return options

topic, block, items = "", [], []
for line in lines:
    m_topic = re.match(r"^Тема\s+(\d+\.\d+)\.?\s*(.*)$", line)
    if m_topic:
        if block:
            items.append((topic, block))
        topic, block = f"{m_topic.group(1)} {m_topic.group(2)}".strip(), []
        continue
    if re.match(r"^\d+(?:[–-]\d+)?\.\s", line):
        if block:
            items.append((topic, block))
        block = [line]
    elif block:
        block.append(line)
if block:
    items.append((topic, block))

parsed = []
for topic_name, chunk in items:
    joined = " ".join(chunk)
    answer_match = re.search(r"Ответ:\s*(.+)$", joined)
    m = re.match(r"^(\d+)(?:[–-](\d+))?\.\s*(.*)$", chunk[0])
    if not (answer_match and m):
        continue
    number = int(m.group(1))
    stem = m.group(3).strip()
    body = re.sub(r"\s*Ответ:.*$", "", " ".join(chunk[1:])).strip()
    answer_raw = answer_match.group(1).strip(" .;")
    options = split_options(body)
    entry = {"topic": topic_name, "number": number, "stem": stem, "options": options,
             "answer_raw": answer_raw, "answer_options": []}
    if options and re.fullmatch(r"\d+", answer_raw):
        index = int(answer_raw) - 1
        if 0 <= index < len(options):
            entry["answer_options"] = [options[index]]
    elif options and answer_raw in "АБВГД":
        index = "АБВГД".index(answer_raw)
        if index < len(options):
            entry["answer_options"] = [options[index]]
    if not entry["answer_options"]:
        entry["answer_options"] = [answer_raw]
    parsed.append(entry)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(parsed, ensure_ascii=False, indent=1), encoding="utf-8")
good = [p for p in parsed if p["options"] and re.fullmatch(r"\d+", p["answer_raw"] or "") and p["answer_options"][0] in p["options"]]
print(f"пунктов: {len(parsed)}, с вариантами: {sum(1 for p in parsed if p['options'])}, ответ сходится с вариантом: {len(good)}")
print("тем:", len({p['topic'] for p in parsed}))
print("пример:", json.dumps(parsed[3], ensure_ascii=False)[:400])
