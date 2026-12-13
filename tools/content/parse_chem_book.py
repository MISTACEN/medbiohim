"""Разбор сборника ДВГМУ по органической химии (Часть I): вопрос → варианты → ответ.

Сборник — Word с текстом, где каждый пункт идёт одной строкой:
«4. Название родоначальной структуры… 1) бензол; 2) этан; … Ответ: 3».
Соответствия («6-7. Установите соответствие… Ответ: 6 — В; 7 — Д») разбираем
отдельно: там на один пункт два ответа.
"""
import re, json, zipfile, pathlib, sys

SRC = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз\04_Химия\Тесты\Органическая и физическая химия. Сборник тестовых заданий. Часть I.docx")
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "data/chemistry/book-part1.json")

with zipfile.ZipFile(SRC) as z:
    xml = z.read("word/document.xml").decode("utf-8", "ignore")
xml = re.sub(r"</w:p>", "\n", xml)
text = re.sub(r"<[^>]+>", "", xml).replace("\u00a0", " ").replace("&apos;", "'")
lines = [re.sub(r"\s+", " ", line).strip() for line in text.split("\n")]

topic = ""
items = []
buffer = ""
for line in lines:
    if not line:
        continue
    m_topic = re.match(r"^Тема\s+(\d+\.\d+)\.?\s*(.*)$", line)
    if m_topic:
        topic = f"{m_topic.group(1)} {m_topic.group(2)}".strip()
        buffer = ""
        continue
    if re.match(r"^\d+([–-]\d+)?\.\s", line):
        if buffer:
            items.append((topic, buffer))
        buffer = line
    elif buffer:
        buffer += " " + line
    if "Ответ" in buffer and buffer.count("Ответ") >= 1 and not re.search(r"Ответ:\s*$", buffer):
        items.append((topic, buffer))
        buffer = ""
if buffer:
    items.append((topic, buffer))

def split_options(body: str):
    """«1) а; 2) б; 3) в» → список вариантов без номеров."""
    markers = list(re.finditer(r"(?:^|[\s;])(\d)\)\s", body))
    if len(markers) < 2:
        return []
    options = []
    for index, marker in enumerate(markers):
        start = marker.end()
        end = markers[index + 1].start() if index + 1 < len(markers) else len(body)
        label = body[start:end].strip(" ;.,")
        options.append(re.sub(r"\s+", " ", label))
    return options

parsed = []
for topic_name, raw in items:
    answer_match = re.search(r"Ответ:\s*(.+)$", raw)
    if not answer_match:
        continue
    answer_raw = answer_match.group(1).strip(" .;")
    question_part = raw[:answer_match.start()].strip()
    number_match = re.match(r"^(\d+)(?:[–-](\d+))?\.\s*(.*)$", question_part)
    if not number_match:
        continue
    number = int(number_match.group(1))
    body = number_match.group(3)
    options = split_options(body)
    stem = re.sub(r"\s*\d\)\s.*$", "", body).strip(" ;.")
    entry = {
        "topic": topic_name,
        "number": number,
        "stem": stem,
        "options": options,
        "answer_raw": answer_raw,
        "answer_options": [],
    }
    # Ответ: 3 → третий вариант; Ответ: 6 — В; 7 — Д → соответствия
    if options and re.fullmatch(r"\d+", answer_raw):
        index = int(answer_raw) - 1
        if 0 <= index < len(options):
            entry["answer_options"] = [options[index]]
    elif options and re.fullmatch(r"[А-ДA-D]", answer_raw):
        letter_index = "АБВГД".find(answer_raw) if answer_raw in "АБВГД" else "ABCD".find(answer_raw)
        if 0 <= letter_index < len(options):
            entry["answer_options"] = [options[letter_index]]
    elif re.search(r"[А-ДA-D]", answer_raw):
        letters = re.findall(r"(\d+)\s*[—-]\s*([А-ДA-D])", answer_raw)
        if letters and options:
            entry["answer_options"] = [f"{pair[0]} — {pair[1]}" for pair in letters]
        else:
            entry["answer_options"] = [answer_raw]
    else:
        entry["answer_options"] = [answer_raw]
    parsed.append(entry)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(parsed, ensure_ascii=False, indent=1), encoding="utf-8")

topics = sorted({p["topic"] for p in parsed})
print(f"пунктов: {len(parsed)}, тем: {len(topics)}")
print("с разобранным вариантом ответа:", sum(1 for p in parsed if p["answer_options"] and p["options"]))
for name in topics[:6]:
    print(" •", name)
print("\nпример:", json.dumps(parsed[3], ensure_ascii=False)[:400])
