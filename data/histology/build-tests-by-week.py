#!/usr/bin/env python3
"""
Сборка банка «тесты гистологии по занятиям плана» (tests-by-week.json).

Берёт вопросы ТОЛЬКО из существующих банков public/content/histology/*.json
(вопросы с эталоном — непустой answer) и раскладывает их по 18 занятиям
плана plan-semester3-2026-2027.json. Новые вопросы не создаются.

Правило раскладки: вопрос попадает в тест того занятия, чья тема лекции
недели раскрывает его содержание (занятие 1 — введение/цитология, 2 —
цитоплазма, ядро, деление, 3 — эмбриология, 4 — эпителии, 5 — кровь,
6 — соединительные ткани, 7 — хрящ/кость, 8 — мышечные, 9 — нервная ткань,
10 — спинной мозг/ганглий/нерв, 11 — кора/мозжечок/ВНС/синапсы, 12 — глаз/
сетчатка, 13 — слух/равновесие, 14 — ССС, 15 — эндокринная система,
16 — кроветворение, 17 — лимфоидные органы, 18 — пищеварительный канал).
Темы лабораторных занятий отстают от лекций на неделю, поэтому повторяют
тему предыдущей лекции и покрываются тестом предыдущего занятия; в
метаданных недели сохранены и лекция, и лабораторное занятие, и контроль.

Каждый вопрос входит ровно в один тест. Вопросы, чьи темы в 18-недельный
план не входят (дыхательная система, мочевыделительная и половая системы,
пародонт), перечислены в summary.unassigned и в недели не попадают.

Запуск:
  python data/histology/build-tests-by-week.py          # --dry (по умолчанию)
  python data/histology/build-tests-by-week.py --write  # записать JSON
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "public" / "content" / "histology"
OUT_FILE = CONTENT / "tests-by-week.json"
PLAN_FILE = CONTENT / "plan-semester3-2026-2027.json"
MANUALS = [
    "citologiya-embriologiya.json",
    "obschaya-gistologiya.json",
    "chastnaya-gistologiya.json",
]

# Темы, которых нет среди 18 недель плана (план семестра обрывается на
# пищеварительном канале). Используется только для пояснения в summary.
OUT_OF_PLAN_REASONS = {
    ("chastnaya-gistologiya.json", "Экзаменационные задачи. Органы пищеварения и дыхания"): (
        "дыхательная система — не входит в 18 недель плана (вопросы 6–9)"
    ),
    ("chastnaya-gistologiya.json", "Экзаменационные задачи. Мочевыделительная и половая системы"): (
        "мочевыделительная и половая системы — не входят в 18 недель плана"
    ),
    ("chastnaya-gistologiya.json", "Федеральные типовые тестовые задания (стоматология): болезни пародонта"): (
        "болезни пародонта (стоматология) — не входят в план МБХ"
    ),
    ("citologiya-embriologiya.json", "Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)"): (
        "итоговая аттестация: нефрон/мочевыводящая, аэро-гематический барьер, сурфактант — не в плане"
    ),
}

# Правила «занятие → вопросы». Диапазоны — номера вопросов в банке-источнике
# (нумерация сохраняется как в источнике).
# week, manual, bank, from..to или numbers.
RULES = [
    # 1. Введение в предмет. Цитология. Гистологическая техника. Клеточная теория.
    dict(week=1, manual="citologiya-embriologiya.json", bank="Цитология: тесты закрытого типа", frm=1, to=13),
    # 2. Клетка. Структуры цитоплазмы. Ядро. Деление клетки. Жизненный цикл.
    dict(week=2, manual="citologiya-embriologiya.json", bank="Цитология: тесты закрытого типа", frm=14, to=100),
    dict(week=2, manual="citologiya-embriologiya.json", bank="Цитология: тесты открытого типа", frm=1, to=45),
    dict(week=2, manual="citologiya-embriologiya.json", bank="Экзаменационные задачи. Цитология", frm=1, to=5),
    # 3. Основы общей эмбриологии. Половые клетки. Эмбриогенез. Зародышевые листки.
    dict(week=3, manual="citologiya-embriologiya.json", bank="Эмбриология: тесты закрытого типа", frm=1, to=80),
    dict(week=3, manual="citologiya-embriologiya.json", bank="Эмбриология: тесты открытого типа", frm=1, to=41),
    dict(week=3, manual="citologiya-embriologiya.json", bank="Экзаменационные задачи. Эмбриогенез", frm=1, to=3),
    # 4. Учение о тканях. Эпителии покровные и железистые.
    dict(week=4, manual="obschaya-gistologiya.json", bank="Эпителиальные ткани", frm=1, to=81),
    # 5. Кровь и лимфа. (+ лейкоцитарная формула — задача №12)
    dict(week=5, manual="obschaya-gistologiya.json", bank="Кровь", frm=1, to=98),
    dict(week=5, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Кроветворение и иммунная система", numbers=[12]),
    # 6. Соединительные ткани. РВСТ. ПВСТ. Ткани со специальными свойствами.
    dict(week=6, manual="obschaya-gistologiya.json", bank="Соединительные ткани", frm=1, to=33),
    dict(week=6, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Кроветворение и иммунная система", numbers=[13]),
    # 7. Скелетные ткани. Хрящевые. Костные. (+ задачи по кости)
    dict(week=7, manual="obschaya-gistologiya.json", bank="Соединительные ткани", frm=34, to=73),
    dict(week=7, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Ткани", numbers=[2, 3]),
    # 8. Мышечные ткани. Поперечно-полосатые. Гладкие.
    dict(week=8, manual="obschaya-gistologiya.json", bank="Мышечные ткани", frm=1, to=47),
    dict(week=8, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Ткани", numbers=[1]),
    dict(week=8, manual="citologiya-embriologiya.json", bank="Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)", numbers=[7]),
    # 9. Нервная ткань. Нейроглия, нейроциты, нервные волокна и окончания.
    dict(week=9, manual="obschaya-gistologiya.json", bank="Нервная ткань", frm=1, to=46),
    dict(week=9, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Нервная система и органы чувств", numbers=[2]),
    # 10. Нервная система. Спинной мозг. Спинальный ганглий. Периферический нерв.
    dict(week=10, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Нервная система и органы чувств", numbers=[3, 4, 5]),
    # 11. Кора больших полушарий и мозжечок. ВНС. Синапсы.
    dict(week=11, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Нервная система и органы чувств", numbers=[1, 6]),
    # 12. Сенсорные системы. Зрительный и обонятельный анализаторы. Строение глаза.
    dict(week=12, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Нервная система и органы чувств", numbers=[7, 8, 9, 10]),
    # 13. Сенсорные системы. Органы слуха, равновесия, вкуса.
    dict(week=13, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Нервная система и органы чувств", numbers=[11]),
    # 14. Сердечно-сосудистая система.
    dict(week=14, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Сосудистая и эндокринная системы", numbers=[1, 2]),
    # 15. Центральные и периферические звенья эндокринной системы.
    dict(week=15, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Сосудистая и эндокринная системы", numbers=[3, 4, 5, 6, 7, 8]),
    dict(week=15, manual="citologiya-embriologiya.json", bank="Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)", numbers=[3, 4, 14, 15, 16]),
    # 16. Учение о кроветворении. Красный костный мозг. Миелопоэз.
    dict(week=16, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Кроветворение и иммунная система", numbers=[1, 2, 3, 10]),
    dict(week=16, manual="citologiya-embriologiya.json", bank="Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)", numbers=[5, 11]),
    # 17. Органы лимфоидного кроветворения и иммунологической защиты.
    dict(week=17, manual="obschaya-gistologiya.json", bank="Экзаменационные задачи. Кроветворение и иммунная система", numbers=[4, 5, 6, 7, 8, 9, 11]),
    dict(week=17, manual="citologiya-embriologiya.json", bank="Федеральные тесты итоговой аттестации (лечебное дело, педиатрия)", numbers=[17]),
    # 18. Пищеварительный канал. Органы ротовой полости.
    dict(week=18, manual="chastnaya-gistologiya.json", bank="Экзаменационные задачи. Органы пищеварения и дыхания", numbers=[1, 2, 3, 4, 5]),
]

RULE_TEXT = (
    "Вопрос относится к занятию, тема лекции которого раскрывает его содержание; "
    "вопрос с эталоном входит ровно в один тест; номера вопросов и тексты сохранены "
    "как в банке-источнике; поле source указывает на банк-источник."
)


def load_manuals():
    """[(manual, bank, kind, question)] только с непустым эталоном."""
    out = []
    for fn in MANUALS:
        data = json.loads((CONTENT / fn).read_text(encoding="utf-8"))
        for bank in data["banks"]:
            kind = bank.get("kind") or "choice"
            for q in bank["questions"]:
                if q.get("answer") in (None, ""):
                    continue
                out.append(
                    dict(
                        manual=fn,
                        bank=bank["title"],
                        kind="open" if kind == "open" else "choice",
                        number=q["number"],
                        text=q["text"],
                        options=q.get("options") or [],
                        answer=q["answer"],
                    )
                )
    return out


def rule_matches(rule, q):
    if rule["manual"] != q["manual"] or rule["bank"] != q["bank"]:
        return False
    if "numbers" in rule:
        return q["number"] in rule["numbers"]
    return rule["frm"] <= q["number"] <= rule["to"]


def rule_label(rule):
    if "numbers" in rule:
        return "№" + ",".join(str(n) for n in rule["numbers"])
    return f"№{rule['frm']}–{rule['to']}"


def main():
    ap = argparse.ArgumentParser(description="Сборка tests-by-week.json (dry по умолчанию)")
    ap.add_argument("--write", action="store_true", help="записать public/content/histology/tests-by-week.json")
    args = ap.parse_args()

    plan = json.loads(PLAN_FILE.read_text(encoding="utf-8"))
    weeks_plan = plan["weeks"]
    assert len(weeks_plan) == 18, f"в плане {len(weeks_plan)} недель, ожидалось 18"

    corpus = load_manuals()
    by_key = {(q["manual"], q["bank"], q["number"]): q for q in corpus}
    assert len(by_key) == len(corpus), "дубликаты (manual, bank, number) в источниках"

    assigned = {}  # key -> week
    for rule in RULES:
        hits = [q for q in corpus if rule_matches(rule, q)]
        if not hits:
            raise SystemExit(f"правило без попаданий: {rule}")
        for q in hits:
            key = (q["manual"], q["bank"], q["number"])
            if key in assigned:
                raise SystemExit(f"вопрос {key} назначен двум занятиям: {assigned[key]} и {rule['week']}")
            assigned[key] = rule["week"]

    unassigned = [q for q in corpus if (q["manual"], q["bank"], q["number"]) not in assigned]
    unknown_unassigned = [
        q for q in unassigned
        if (q["manual"], q["bank"]) not in OUT_OF_PLAN_REASONS
    ]
    if unknown_unassigned:
        raise SystemExit(
            "не назначены вопросы без объяснения: "
            + "; ".join(f"{q['manual']} / {q['bank']} №{q['number']}" for q in unknown_unassigned[:20])
        )

    order_bank = {(q["manual"], q["bank"]): i for i, q in enumerate(corpus)}
    weeks_out = []
    for wp in weeks_plan:
        num = wp["num"]
        lec = wp.get("lecture") or {}
        lab = wp.get("lab") or {}
        qs = [q for q in corpus if assigned.get((q["manual"], q["bank"], q["number"])) == num]
        qs.sort(key=lambda q: (order_bank[(q["manual"], q["bank"])], q["number"]))
        questions = []
        for i, q in enumerate(qs, 1):
            item = OrderedDict()
            item["id"] = f"w{num:02d}-{i:03d}"
            item["kind"] = q["kind"]
            item["number"] = q["number"]
            item["text"] = q["text"]
            item["options"] = q["options"]
            item["answer"] = q["answer"]
            item["source"] = OrderedDict(
                [("manual", q["manual"]), ("bank", q["bank"]), ("number", q["number"])]
            )
            questions.append(item)

        src_counter = Counter((q["manual"], q["bank"]) for q in qs)
        sources = [
            OrderedDict([("manual", m), ("bank", b), ("questions", n)])
            for (m, b), n in sorted(src_counter.items(), key=lambda kv: order_bank[kv[0]])
        ]
        week = OrderedDict()
        week["num"] = num
        week["date"] = wp.get("date")
        week["date_label"] = wp.get("date_label")
        week["lecture_id"] = lec.get("lecture_id")
        week["lecture_title"] = lec.get("title")
        week["lab_title"] = lab.get("title")
        week["topics"] = list(lec.get("topics") or []) + list(lab.get("topics") or [])
        week["control"] = wp.get("control")
        week["count"] = len(questions)
        week["choice_count"] = sum(1 for q in questions if q["kind"] == "choice")
        week["open_count"] = sum(1 for q in questions if q["kind"] == "open")
        week["sources"] = sources
        week["questions"] = questions
        weeks_out.append(week)

    # проверки целостности
    ids = [q["id"] for w in weeks_out for q in w["questions"]]
    assert len(ids) == len(set(ids)), "дублирующиеся id вопросов"
    for w in weeks_out:
        for q in w["questions"]:
            assert str(q["answer"]).strip(), f"{q['id']}: пустой эталон"
            if q["kind"] == "choice":
                assert len(q["options"]) >= 2, f"{q['id']}: меньше двух вариантов"
                for part in str(q["answer"]).split(","):
                    v = int(part.strip())
                    assert 1 <= v <= len(q["options"]), f"{q['id']}: эталон {q['answer']} вне вариантов"
            else:
                assert q["options"] == [], f"{q['id']}: у открытого вопроса есть варианты"
    total_assigned = sum(w["count"] for w in weeks_out)
    assert total_assigned + len(unassigned) == len(corpus), "потеряны вопросы при раскладке"

    un_by_bank = Counter((q["manual"], q["bank"]) for q in unassigned)
    summary = OrderedDict()
    summary["questions_in_banks_with_answer"] = len(corpus)
    summary["questions_in_weeks"] = total_assigned
    summary["questions_unassigned"] = len(unassigned)
    summary["weeks_total"] = len(weeks_out)
    summary["weeks_covered"] = sum(1 for w in weeks_out if w["count"] > 0)
    summary["weeks_empty"] = [w["num"] for w in weeks_out if w["count"] == 0]
    summary["weeks_with_closed_questions"] = [w["num"] for w in weeks_out if w["choice_count"] > 0]
    summary["weeks_with_lt_5_questions"] = [w["num"] for w in weeks_out if 0 < w["count"] < 5]
    summary["by_week"] = OrderedDict((str(w["num"]), w["count"]) for w in weeks_out)
    summary["by_week_choice_open"] = OrderedDict(
        (str(w["num"]), OrderedDict([("choice", w["choice_count"]), ("open", w["open_count"])]))
        for w in weeks_out
    )
    summary["unassigned"] = OrderedDict(
        [
            ("total", len(unassigned)),
            (
                "by_bank",
                [
                    OrderedDict(
                        [
                            ("manual", m),
                            ("bank", b),
                            ("questions", n),
                            ("reason", OUT_OF_PLAN_REASONS[(m, b)]),
                        ]
                    )
                    for (m, b), n in sorted(un_by_bank.items(), key=lambda kv: order_bank[kv[0]])
                ],
            ),
        ]
    )

    out = OrderedDict()
    out["subject"] = "histology"
    out["kind"] = "tests-by-week"
    out["title"] = "Гистология — тесты по занятиям плана (18 недель, семестр 3)"
    out["semester"] = plan["meta"].get("semester")
    out["academic_year"] = plan["meta"].get("academic_year")
    out["specialty"] = plan["meta"].get("specialty")
    out["specialty_code"] = plan["meta"].get("specialty_code")
    out["plan"] = PLAN_FILE.name
    out["generated_by"] = "data/histology/build-tests-by-week.py"
    out["sources"] = MANUALS
    out["rules"] = OrderedDict(
        [
            ("selection", "только вопросы с эталоном (непустой answer) из существующих банков гистологии; новые вопросы не создаются"),
            ("assignment", RULE_TEXT),
            ("answer_format", "choice: answer — номера вариантов (с 1), через запятую; open: answer — текст эталона"),
            ("week_scope", "тест занятия = тема лекции недели; лабораторная тема недели повторяет предыдущую лекцию и покрыта тестом предыдущей недели"),
        ]
    )
    out["assignment_rules"] = [
        OrderedDict(
            [
                ("week", r["week"]),
                ("manual", r["manual"]),
                ("bank", r["bank"]),
                ("questions", rule_label(r)),
            ]
        )
        for r in RULES
    ]
    out["summary"] = summary
    out["weeks"] = weeks_out

    # --dry: сводка в stdout; --write: сохранить JSON
    print(f"источников: {len(MANUALS)}; вопросов с эталоном: {len(corpus)}")
    print(f"план: {PLAN_FILE.name}; недель: {len(weeks_out)}")
    print("занятие | вопросов | choice | open | тема лекции")
    for w in weeks_out:
        print(f"{w['num']:>7} | {w['count']:>8} | {w['choice_count']:>6} | {w['open_count']:>4} | {(w['lecture_title'] or '')[:70]}")
    print(f"всего в неделях: {total_assigned}; вне плана: {len(unassigned)}")
    for (m, b), n in sorted(un_by_bank.items(), key=lambda kv: order_bank[kv[0]]):
        print(f"  вне плана: {m} / {b}: {n} — {OUT_OF_PLAN_REASONS[(m, b)]}")
    if args.write:
        OUT_FILE.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"записано: {OUT_FILE.relative_to(ROOT)} ({OUT_FILE.stat().st_size} байт)")
    else:
        print("dry-run: файл не записан (добавьте --write)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
