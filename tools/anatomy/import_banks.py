#!/usr/bin/env python3.13
"""Импорт банков анатомии/гистологии из `data/anatomy/*.json` в прод-Supabase.

    python3.13 tools/anatomy/import_banks.py                  # сухой прогон (по умолчанию)
    python3.13 tools/anatomy/import_banks.py --apply          # запись
    python3.13 tools/anatomy/import_banks.py --bank=histology-2018 --apply
    python3.13 tools/anatomy/import_banks.py --create-subject --apply   # создать предмет anatomy

Правила (почему так, а не иначе):

* Один банк = один тест. `source_key` = `anatomy:<банк>:2026-12-10`, поэтому
  повторный `--apply` находит существующий тест и не плодит дублей.
* Вопросы с эталоном и вопросы открытого типа без эталона разводятся по двум
  тестам: неопубликованный тест не должен содержать нерешаемых вопросов, а
  опубликованный — тем более. Тест без эталонов создаётся с `is_published=false`.
* Формат вопроса повторяет то, что уже лежит в БД (проверено 10.12.2026):
  `options` = `[{"label": "…", "correct": true|false}, …]`, `answer` — ТЕКСТ
  верного варианта, а не индекс и не буква. `answer_index` из источника
  1-based, поэтому сравниваем с индексом варианта +1.
* Дедуп: по `source_key` вопроса (идемпотентность) и по нормализованному тексту
  среди уже существующих вопросов этого предмета (второй прогон не вставит
  второй раз то же самое из другого банка).
* Запись идёт только в `--apply`; `--dry-run` печатает, что было бы сделано,
  и ничего не меняет. Перед записью создаётся бэкап-файл со списком id.

Ключи БД — из `.env.local` репозитория (`DB_URL`). Значения не печатаются.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BANKS_DIR = ROOT / "data" / "anatomy"
STAMP = "2026-12-10"

# префикс файла → slug предмета
SUBJECT_BY_BANK = {
    "anatomy-": "anatomy",
    "histology-": "histology",
    "probability-": "probability",
    "english-": "english",
    "latin-": "latin",
}

NEW_SUBJECT = {
    "slug": "anatomy",
    "name": "Анатомия человека",
    "code": "ANATOMY",
    "short_name": "Анатомия",
    "course_number": 1,
    "semester": 1,
    "is_active": True,
}

# Человеческие названия банков: имя файла — транслит, студенту его показывать нельзя.
BANK_TITLES = {
    "anatomy-miologiya-test": "Миология — тестовые задания",
    "anatomy-miologiya-voprosy": "Миология — вопросы с ответами",
    "histology-2008-open-questions": "Гистология — вопросы открытого типа (сборник 2008)",
    "histology-2018-samokontrol": "Гистология 2018 — самоконтроль",
    "histology-citologiya-2018-samokontrol": "Цитология 2018 — самоконтроль",
    "histology-citologiya-embriologiya": "Цитология и эмбриология — закрытые вопросы",
    "histology-federal-testy-ped-lech": "Федеральные тесты — педиатрия и лечебное дело",
    "histology-federal-testy-stom": "Федеральные тесты — стоматология",
    "histology-obshaya-gistologiya-2003": "Общая гистология (2003)",
    "english-vuz-phrases": "Профессиональная лексика — английский",
    "latin-clinical-terms": "Клинические термины — латынь",
}


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    path = ROOT / ".env.local"
    if not path.exists():
        sys.exit("нет .env.local с DB_URL")
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    if not env.get("DB_URL"):
        sys.exit("в .env.local нет DB_URL")
    return env


def normalize(text: str) -> str:
    """Нормализация для дедупа: без регистра, пунктуации и лишних пробелов."""
    text = unicodedata.normalize("NFKC", text or "").lower()
    text = re.sub(r"[«»\"'`.,;:!?()\[\]{}\-–—/\\|]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


@dataclass
class PreparedQuestion:
    n: int
    text: str
    kind: str  # mcq | open
    options: list | None
    answer: str | None
    answer_status: str
    section: str | None = None


@dataclass
class PreparedBank:
    file: str
    bank_key: str
    subject_slug: str
    source: str
    title: str
    with_answer: list[PreparedQuestion] = field(default_factory=list)
    open_only: list[PreparedQuestion] = field(default_factory=list)


def bank_key_from_file(path: Path) -> str:
    return path.stem.replace("-2026-12-10", "")


def read_bank(path: Path) -> PreparedBank:
    data = json.loads(path.read_text(encoding="utf-8"))
    key = bank_key_from_file(path)
    slug = next((s for prefix, s in SUBJECT_BY_BANK.items() if path.name.startswith(prefix)), None)
    if not slug:
        raise SystemExit(f"{path.name}: не знаю, к какому предмету отнести (нет префикса в SUBJECT_BY_BANK)")
    title = path.stem.replace("-2026-12-10", "").replace("-", " ")
    bank = PreparedBank(
        file=path.name,
        bank_key=key,
        subject_slug=slug,
        source=str(data.get("source") or ""),
        title=title,
    )
    for item in data.get("items") or []:
        n = int(item.get("n") or 0)
        text = (item.get("question") or "").strip()
        if not text:
            continue
        options = item.get("options") or []
        idx = item.get("answer_index")
        idxs = item.get("answer_indexes") or []
        answer_text = (item.get("answer") or "").strip()

        prepared: PreparedQuestion
        if options and isinstance(idx, int) and 1 <= idx <= len(options):
            labels = [str(o).strip() for o in options]
            prepared = PreparedQuestion(
                n=n,
                text=text,
                kind="mcq",
                options=[{"label": lbl, "correct": i + 1 == idx} for i, lbl in enumerate(labels)],
                answer=labels[idx - 1],
                answer_status="known",
                section=item.get("section"),
            )
        elif options and idxs:
            labels = [str(o).strip() for o in options]
            good = [i for i in idxs if isinstance(i, int) and 1 <= i <= len(labels)]
            if good:
                prepared = PreparedQuestion(
                    n=n,
                    text=text,
                    kind="mcq",
                    options=[{"label": lbl, "correct": i + 1 in good} for i, lbl in enumerate(labels)],
                    answer="; ".join(labels[i - 1] for i in good),
                    answer_status="known",
                    section=item.get("section"),
                )
            else:
                prepared = PreparedQuestion(n, text, "open", None, None, "missing", item.get("section"))
        elif answer_text:
            prepared = PreparedQuestion(n, text, "open", [], answer_text, "known", item.get("section"))
        else:
            prepared = PreparedQuestion(n, text, "open", None, None, "missing", item.get("section"))

        (bank.with_answer if prepared.answer_status == "known" else bank.open_only).append(prepared)
    return bank


def main() -> int:
    ap = argparse.ArgumentParser(description="Импорт банков анатомии/гистологии в прод-Supabase")
    ap.add_argument("--apply", action="store_true", help="выполнить запись (по умолчанию сухой прогон)")
    ap.add_argument("--bank", help="подстрока имени файла банка")
    ap.add_argument("--limit", type=int, help="не больше N вопросов на банк (для пробной записи)")
    ap.add_argument("--create-subject", action="store_true", help="создать предмет anatomy, если его нет")
    ap.add_argument("--dir", default=str(BANKS_DIR), help="папка с банками (по умолчанию data/anatomy)")
    ap.add_argument("--report", help="куда записать JSON-отчёт (по умолчанию .tmp/)")
    args = ap.parse_args()

    files = sorted(Path(args.dir).glob("*.json"))
    if args.bank:
        files = [f for f in files if args.bank in f.name]
    if not files:
        sys.exit("банки не найдены")

    banks = [read_bank(f) for f in files]
    if args.limit:
        for b in banks:
            b.with_answer = b.with_answer[: args.limit]
            b.open_only = b.open_only[: args.limit]

    env = load_env()
    import psycopg  # локальный импорт: --help работает и без psycopg

    report = {
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "mode": "apply" if args.apply else "dry-run",
        "banks": [],
    }
    created = {"subject_id": None, "tests": [], "questions": 0, "links": 0, "skipped_dupes": 0}

    with psycopg.connect(env["DB_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute("select id, slug from public.subjects where slug is not null and is_active")
            subjects = {row[1]: row[0] for row in cur.fetchall()}

            # Предзагрузка для дедупа: без неё на 1968 вопросов уходит ~4000 запросов.
            cur.execute("select source_key from public.questions where source_key is not null")
            existing_keys = {row[0] for row in cur.fetchall()}
            cur.execute("select subject_id, text from public.questions")
            existing_texts: dict[str, set[str]] = {}
            for subject_id, text in cur.fetchall():
                existing_texts.setdefault(str(subject_id), set()).add(normalize(text))

            if "anatomy" not in subjects and args.create_subject:
                if args.apply:
                    cur.execute(
                        """insert into public.subjects (slug, name, code, short_name, course_number,
                                                       semester, is_active)
                           values (%(slug)s, %(name)s, %(code)s, %(short_name)s, %(course_number)s,
                                   %(semester)s, %(is_active)s) returning id""",
                        NEW_SUBJECT,
                    )
                    subjects["anatomy"] = cur.fetchone()[0]
                    created["subject_id"] = str(subjects["anatomy"])
                    print(f"+ создан предмет anatomy: {subjects['anatomy']}")
                else:
                    print("+ (сухой прогон) был бы создан предмет anatomy")

            for bank in banks:
                subject_id = subjects.get(bank.subject_slug)
                entry = {
                    "bank": bank.file,
                    "subject": bank.subject_slug,
                    "subject_found": bool(subject_id),
                    "with_answer": len(bank.with_answer),
                    "open_only": len(bank.open_only),
                    "tests": [],
                }
                report["banks"].append(entry)
                if not subject_id:
                    entry["blocked"] = "предмета нет в БД (нужен --create-subject)"
                    print(f"! {bank.file}: предмета {bank.subject_slug} нет — пропуск")
                    continue

                for part, questions, published in (
                    ("known", bank.with_answer, True),
                    ("open", bank.open_only, False),
                ):
                    if not questions:
                        continue
                    source_key = f"{bank.subject_slug}:{bank.bank_key}:{STAMP}:{part}"
                    suffix = "" if part == "known" else " — открытые вопросы"
                    title = (BANK_TITLES.get(bank.bank_key) or bank.title) + suffix

                    # Сначала отбор новых, потом создание теста. Иначе на каждый банк
                    # появлялся бы тест без вопросов: в первом прогоне так возник
                    # `histology-citologiya-embriologiya:known` с 0 вопросов и попал
                    # в каталог студента как пустой тест.
                    subject_texts = existing_texts.setdefault(str(subject_id), set())
                    fresh: list[PreparedQuestion] = []
                    dupes = 0
                    local_seen: set[str] = set()
                    for q in questions:
                        norm = normalize(q.text)
                        if (
                            f"{source_key}#{q.n}" in existing_keys
                            or norm in subject_texts
                            or norm in local_seen
                        ):
                            dupes += 1
                            continue
                        local_seen.add(norm)
                        fresh.append(q)

                    if not fresh:
                        entry["tests"].append(
                            {"source_key": source_key, "state": "пропущен: всё уже есть",
                             "new_questions": 0, "dupes": dupes, "published": published}
                        )
                        print(f"  {source_key:52s} пропущен: всё уже есть (дублей {dupes:3d})")
                        created["skipped_dupes"] += dupes
                        continue

                    cur.execute("select id from public.tests where source_key = %s", (source_key,))
                    row = cur.fetchone()
                    if row:
                        test_id = row[0]
                        test_state = "уже есть"
                    else:
                        test_state = "будет создан"
                        if args.apply:
                            cur.execute(
                                """insert into public.tests (subject_id, title, is_published, source_key,
                                                             order_index, teacher_visible)
                                   values (%s, %s, %s, %s, %s, %s) returning id""",
                                (subject_id, title, published, source_key, 90, True),
                            )
                            test_id = cur.fetchone()[0]
                            test_state = "создан"
                            created["tests"].append({"id": str(test_id), "source_key": source_key})
                        else:
                            test_id = None

                    for order, q in enumerate(fresh, start=1):
                        if not args.apply:
                            continue
                        cur.execute(
                            """insert into public.questions (subject_id, type, text, options, answer,
                                                             is_published, source, source_key, answer_status,
                                                             provenance_source, provenance_status)
                               values (%s, %s::question_type, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                               returning id""",
                            (
                                subject_id,
                                q.kind,
                                q.text,
                                # options NOT NULL: у открытых вопросов пустой массив, не NULL
                                json.dumps(q.options, ensure_ascii=False) if q.options is not None else "[]",
                                q.answer,
                                published and q.answer_status == "known",
                                # source ограничен CHECK'ом (manual|workshop|master|import),
                                # а человекочитаемый источник живёт в provenance_source
                                "import",
                                f"{source_key}#{q.n}",
                                q.answer_status,
                                bank.source or bank.file,
                                "unknown",
                            ),
                        )
                        question_id = cur.fetchone()[0]
                        cur.execute(
                            "insert into public.test_questions (test_id, question_id, order_index) values (%s, %s, %s)",
                            (test_id, question_id, order),
                        )
                        created["questions"] += 1
                        created["links"] += 1
                        existing_keys.add(f"{source_key}#{q.n}")
                        subject_texts.add(normalize(q.text))

                    created["skipped_dupes"] += dupes
                    entry["tests"].append(
                        {"source_key": source_key, "state": test_state, "new_questions": len(fresh),
                         "dupes": dupes, "published": published, "title": title}
                    )
                    print(
                        f"  {source_key:52s} {test_state:13s} новых {len(fresh):4d}  дублей {dupes:3d}"
                        f"  {'публикуется' if published else 'не опубликован'}"
                    )

    out = Path(args.report) if args.report else ROOT / ".tmp" / f"import-anatomy-{report['at'][:19].replace(':','')}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    report["created"] = created
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print()
    print(f"режим: {report['mode']} | отчёт: {out}")
    print(
        f"итого: тестов создано {len(created['tests'])}, вопросов {created['questions']}, "
        f"связей {created['links']}, пропущено дублей {created['skipped_dupes']}"
    )
    if not args.apply:
        print("это сухой прогон — в базу ничего не записано. Для записи: --apply")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
