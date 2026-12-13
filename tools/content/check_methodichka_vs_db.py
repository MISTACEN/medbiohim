"""Сверка базы химии с оцифрованной методичкой: покрытие и ответы.

Для темы 3.4 и 3.10–3.13 (B-277) считает:
* сколько пунктов методички нашлось в базе по тексту;
* где ответ в базе расходится с официальным ключом (номер варианта или буква);
* какие пункты методички в базу не попали вовсе.

Ничего не пишет в БД — только отчёт, чтобы решение было по числам.
"""
import json, re, sys, pathlib

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "data/chemistry/methodichka-2026-12-14.json")
TOPICS = {"3.4", "3.10", "3.11", "3.12", "3.13"}
SLUG = "chemistry_organic_physical"


def load_env() -> dict[str, str]:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip('"').strip("'")
    return env


SUBSCRIPTS = str.maketrans("₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹", "01234567890123456789")


def norm(text: str) -> str:
    """Нормализация для сравнения: убираем HTML-разметку и индексы.

    В книге то же соединение записано и как `S<sub>N</sub>`, и как `S_N`,
    и как `CHJ₃`, и как `CHJ3` — сравнение должно это переживать.
    """
    text = str(text or "").lower().replace("ё", "е")
    text = re.sub(r"</?su[bp]>", "", text)
    text = text.translate(SUBSCRIPTS).replace("_", "")
    text = re.sub(r"[^a-zа-я0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def main() -> None:
    items = json.loads(SRC.read_text(encoding="utf-8"))
    env = load_env()
    conn = (env["DB_URL"]).replace("sslmode=require", "sslmode=disable")
    with psycopg.connect(conn, sslmode="require") as db:
        rows = db.execute(
            """select t.title, q.id, q.text, q.answer, q.options, q.type
               from public.questions q
               join public.topics t on t.id = q.topic_id
               join public.subjects s on s.id = q.subject_id
               where s.slug = %s and q.archived_at is null and t.title ~ '3\\.(4|10|11|12|13)'""",
            (SLUG,),
        ).fetchall()

    by_topic: dict[str, list] = {}
    for title, qid, text, answer, options, qtype in rows:
        key = re.search(r"3\.(4|10|11|12|13)", title)
        if key:
            by_topic.setdefault(key.group(0), []).append({
                "id": qid, "text": text, "answer": answer, "options": options or [], "type": qtype,
            })

    def tokens(value: str) -> set[str]:
        return {word for word in norm(value).split() if len(word) > 3}

    def similarity(left: str, right: str) -> float:
        a, b = tokens(left), tokens(right)
        if not a or not b:
            return 0.0
        return len(a & b) / len(a | b)

    for topic in sorted(TOPICS, key=lambda value: [int(p) for p in value.split(".")]):
        items_topic = [item for item in items if item["topic"].strip().lower().startswith(f"тема {topic}")]
        db_rows = by_topic.get(topic, [])
        matched, missing_db, mismatched = 0, [], []
        for item in items_topic:
            official = item["answer"].strip()
            expected = official
            if official.isdigit() and item["options"]:
                position = int(official) - 1
                expected = item["options"][position] if 0 <= position < len(item["options"]) else official
            elif official in "АБВГД" and item["options"]:
                position = "АБВГД".index(official)
                expected = item["options"][position] if position < len(item["options"]) else official

            # Стемы у заданий с картинками и перестановками совпадают дословно,
            # различает их только ответ. Поэтому ищем пару «похожий стем +
            # совпавший ответ», и лишь если такой нет — считаем пропуском.
            candidates = [row for row in rows if similarity(item["text"], row[2]) >= 0.72]
            if not candidates:
                missing_db.append(item)
                continue
            matched += 1
            candidate = next(
                (row for row in candidates if norm(row[3]) == norm(expected)),
                candidates[0],
            )
            if expected and item["options"] and norm(candidate[3]) != norm(expected):
                mismatched.append((item["text"][:60], candidate[3], expected))
        print(f"Тема {topic}: в методичке {len(items_topic)}, в базе {len(db_rows)}, совпало {matched}, "
              f"нет в базе {len(missing_db)}, ответ расходится {len(mismatched)}")
        for text, was, should in mismatched[:5]:
            print(f"   · {text} → в базе «{was}», в книге «{should}»")
        for item in missing_db[:5]:
            print(f"   + нет: {item['text'][:70]} = {item['answer']}")


if __name__ == "__main__":
    main()
