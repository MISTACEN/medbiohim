"""Экстракт вопросов/задач биологии из xlsx в JSON репозитория.

Источник (только чтение): C:\\Users\\MISTACEN\\Desktop\\вуз\\03_Биология и паразитология\\Тесты
  Вопросы биология.xlsx      — 129 экзаменационных вопросов (колонки: №, вопрос)
  Вопросы биология (1).xlsx  — те же 129 вопросов с эталонным ответом (№, вопрос, ответ)
  Вопросы биология (2).xlsx  — 129 ситуационных задач (название, анамнез, анализы, вопросы, решение)
"""
from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path

BASE = Path(r"C:\Users\MISTACEN\Desktop\вуз\03_Биология и паразитология\Тесты")
OUT = Path("data/biology")


def read_xlsx(path: Path):
    z = zipfile.ZipFile(path)
    shared = z.read("xl/sharedStrings.xml").decode("utf-8")
    strings = ["".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S))
               for si in re.findall(r"<si>(.*?)</si>", shared, re.S)]
    sheet = z.read("xl/worksheets/sheet1.xml").decode("utf-8")
    rows = []
    for row_xml in re.findall(r"<row[^>]*>(.*?)</row>", sheet, re.S):
        cells = {}
        for attrs, body in re.findall(r"<c ([^>]*)>(.*?)</c>", row_xml, re.S):
            ref = re.search(r'r="([A-Z]+)\d+"', attrs)
            col = ref.group(1) if ref else "?"
            value = re.search(r"<v>(.*?)</v>", body, re.S)
            if 't="s"' in attrs and value:
                cells[col] = strings[int(value.group(1))]
            else:
                inline = re.search(r"<is>(.*?)</is>", body, re.S)
                cells[col] = ("".join(re.findall(r"<t[^>]*>(.*?)</t>", inline.group(1), re.S))
                              if inline else (value.group(1) if value else ""))
        rows.append(cells)
    return rows


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)

    plain = read_xlsx(BASE / "Вопросы биология.xlsx")
    with_answers = read_xlsx(BASE / "Вопросы биология (1).xlsx")
    cases_rows = read_xlsx(BASE / "Вопросы биология (2).xlsx")

    questions = []
    for cells in with_answers:
        num = clean(cells.get("A", ""))
        question = clean(cells.get("B", ""))
        answer = clean(cells.get("C", ""))
        if not num.replace(".0", "").isdigit() or not question:
            continue
        questions.append({"number": int(float(num)), "question": question, "answer": answer})

    plain_questions = []
    for cells in plain:
        num = clean(cells.get("A", ""))
        if not num.replace(".0", "").isdigit():
            continue
        plain_questions.append({"number": int(float(num)), "question": clean(cells.get("B", ""))})

    cases = []
    for cells in cases_rows[1:]:
        name = clean(cells.get("A", ""))
        if not name:
            continue
        cases.append({
            "name": name,
            "anamnesis": clean(cells.get("B", "")),
            "analyses": clean(cells.get("C", "")),
            "questions": clean(cells.get("D", "")),
            "solution": clean(cells.get("E", "")),
        })

    (OUT / "exam-questions-2026-12-09.json").write_text(json.dumps({
        "schema": "biology-exam-questions/v1",
        "source": "Вопросы биология (1).xlsx — 129 вопросов с эталонными ответами",
        "count": len(questions),
        "items": questions,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    (OUT / "cases-2026-12-09.json").write_text(json.dumps({
        "schema": "biology-cases/v1",
        "source": "Вопросы биология (2).xlsx — ситуационные задачи с решениями",
        "count": len(cases),
        "items": cases,
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    with_answers_count = sum(1 for q in questions if q["answer"])
    print(f"вопросов: {len(questions)} (с ответом {with_answers_count}); "
          f"без ответа: {len(questions) - with_answers_count}")
    print(f"«плоский» файл: {len(plain_questions)} вопросов")
    print(f"задач: {len(cases)} (с решением {sum(1 for c in cases if c['solution'])})")
    print("пример вопроса:", json.dumps(questions[0], ensure_ascii=False)[:220])
    print("пример задачи:", json.dumps({k: v[:80] for k, v in cases[0].items()}, ensure_ascii=False)[:260])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())