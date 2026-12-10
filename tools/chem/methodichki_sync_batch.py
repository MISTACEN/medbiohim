"""Синхронизация методички 1 с сайтом: стемы соответствий, близнецы, мультивыбор.

Фазы (можно по одной):
    stems    — пересобрать формулировку вопросов-соответствий и их «вторых номеров»
               из книги (контекст + левые части), чтобы блоки не выглядели дублями;
    twins    — вторые номера блоков привести к одиночному выбору по правым частям
               и опубликовать (в книге это отдельные задания);
    multi    — множественный выбор: флаги по всем цифрам ключа, эталон из подписей;
    notes    — служебные пометки оцифровщика вынести из эталона в explanation;
    inserts  — добавить пропущенные задания (1.3:26, 3.12:16).

    python3.13 tools/chem/methodichki_sync_batch.py            # план всех фаз
    python3.13 tools/chem/methodichki_sync_batch.py --apply stems,twins

Резервная копия затронутых строк — .tmp/methodichki-sync-<ts>.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import methodichki_gaps as mg  # noqa: E402
import psycopg  # noqa: E402

LETTERS = "АБВГДЕ"

# Пометки оцифровщика: чистый эталон + объяснение для студента.
NOTES = {
    "1.4:33": ("водородная связь",
               "В ключе сборника напечатано «Ионная». По смыслу вопроса (слабые кислотный "
               "и основной центры в одной молекуле) речь о водородной связи."),
    "2.1:1": ("ЯМР ¹³C",
              "Ключ в скане нечёткий; восстановлено по смыслу: строение углеродного скелета "
              "устанавливают спектроскопией ЯМР ¹³C."),
    "2.1:2": ("масс-спектрометрия",
              "В ключе напечатано «ЯМР-»; изотопный состав вещества определяет масс-спектрометрия."),
    "2.1:3": ("масс-спектрометрия",
              "Восстановлено по смыслу: молекулярную массу даёт масс-спектрометрия."),
    "2.1:4": ("ПМР",
              "Ключ в скане нечёткий; наличие метокси-группы надёжно показывает ПМР "
              "(синглет OCH₃)."),
    "2.1:5": ("ИК-спектроскопия",
              "Функциональные группы определяют по ИК-спектру."),
    "2.1:6": ("УФ-спектроскопия",
              "Характер сопряжения в молекуле показывает УФ-спектр."),
    "3.3:33": ("3-формилбензолсульфокислота",
               "В ключе напечатано «3-формилбензойная кислота»; при сульфировании "
               "бензальдегида сульфогруппа встаёт в мета-положение к формилу."),
    "3.5:18": ("бутантриол-1,2,3",
               "В ключе сборника напечатана цифра «4»; по заместительной номенклатуре "
               "для CH₂(OH)-CH(OH)-CH(OH)-CH₃ верно бутантриол-1,2,3."),
    "3.5:23": ("2-этокси-2-метилпропан",
               "В ключе напечатано «2-этоксиметилпропан»; по правилам номенклатуры — "
               "2-этокси-2-метилпропан."),
    "3.12:44": ("никотиновая кислота",
                "В ключе скана напечатано «пиридин»; кордиамин — диэтиламид никотиновой "
                "кислоты, значит кислота никотиновая."),
    "3.13:6": ("имидазол и пиримидин",
               "В ключе скана читается только «имидазол»; пурин — конденсированная система "
               "из пиримидинового и имидазольного колец."),
}

# Добавить пропущенные задания: source_key → параметры.
INSERTS = {
    "1.3:26": {
        "lefts": ["D-молочная кислота", "R-молочная кислота"],
        "answer": "Д | Б",
        "prose": "",
        "header": ("Энантиомер", "Проекционная формула Фишера"),
    },
    "3.12:16": {
        "lefts": ["основные", "нуклеофильные"],
        "answer": "серная кислота | амид натрия",
        "prose": "",
        "header": ("Свойства пиридина", "Реагент, характеризующий свойства"),
        "explanation": "В ключе сборника стоит «3»; по химии пиридин как основание "
                       "реагирует с серной кислотой, нуклеофильные свойства проявляет "
                       "с амидом натрия (реакция Чичибабина).",
    },
}


def connect():
    env = {}
    for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return psycopg.connect(env["DB_URL"], connect_timeout=20)


def cells(row: str) -> list[str]:
    return [c.strip() for c in row.strip().strip("|").split("|")]


def parse_matching(block: dict):
    lefts, rights, header = [], {}, None
    for row in block.get("table") or []:
        parts = cells(row)
        if len(parts) < 2 or parts[0] == "---":
            continue
        left, right = parts[0], parts[1]
        if header is None and not re.match(r"^(\d+\.|[А-ЯA-Z]\.)", left) and right \
                and not re.match(r"^(\d+\.|[А-ЯA-Z]\.)", right):
            header = (left, right)
            continue
        m = re.match(r"^(\d+)\.\s*(.+)$", left)
        if m:
            lefts.append(m.group(2).strip())
        m = re.match(r"^([А-ЯA-Z])\.\s*(.+)$", right)
        if m:
            label = m.group(2).strip()
            # «(структура ниже)» — место рисунка в таблице книги: подписываем буквой.
            if re.fullmatch(r"\(?\s*структура\s+ниже\s*\)?", label, re.IGNORECASE):
                label = f"структура {m.group(1)}"
            rights.setdefault(m.group(1), label)
    return lefts, rights, header


def prose_of(block: dict) -> str:
    """Первая содержательная строка условия (не таблица, не вариант, не рисунок).

    Строки-заметки оцифровщика (`*Варианты Б, В, Г, Д — ниже*`, «напечатаны…»)
    условием задания не являются и в формулировку не попадают.
    """
    for line in block.get("body") or []:
        text = line.strip()
        if not text or text == "---" or text.startswith("|") or text.startswith("!["):
            continue
        if text.startswith("*") or text.startswith("_") or text.startswith(">"):
            continue
        if re.search(r"напечатан|вырезан|оцифров|варианты [А-Я]", text, re.IGNORECASE):
            continue
        if re.match(r"^(Варианты|Рисунки|Стр\.)", text):
            continue
        if re.match(r"^(Найдите|Установите|Соотнесите)\s+соответствие", text, re.IGNORECASE):
            continue
        if re.match(r"^\d+\)", text) or re.match(r"^[А-ЯA-Z]\.\s", text):
            continue
        if len(text.split()) >= 3:
            return text
    return ""


def context_of(block: dict, header) -> str:
    """Контекст задания: условие из книги, иначе конкретный заголовок блока."""
    prose = prose_of(block)
    if prose:
        return prose.rstrip(".") + "."
    title = (block.get("title") or "").strip().rstrip(".")
    if title and not re.match(r"^(Установите|Найдите|Соотнесите)\s+соответствие", title, re.IGNORECASE):
        return title + "."
    return ""


def stem_of(block: dict, lefts: list[str], header) -> str:
    """Формулировка задания-соответствия с контекстом из книги."""
    ctx = context_of(block, header)
    h1 = (header[0] if header else "") or ""
    h2 = (header[1] if header else "") or ""
    parts = ["Установите соответствие."]
    if ctx:
        parts.append(ctx)
    if 1 < len(lefts) <= 3:
        tail = f" → {h2}" if h2 else ""
        parts.append(f"Сопоставьте: {', '.join(lefts)}{tail}.")
    else:
        parts.append(f"Сопоставьте {h1 or 'левый столбец'} → {h2 or 'правый столбец'}.")
    return " ".join(parts)


def twin_stem_of(block: dict, left: str, header) -> str:
    ctx = context_of(block, header)
    h2 = (header[1] if header else "") or ""
    tail = f" в задании «{(header[0] if header else '') or 'варианты'} → {h2}»" if h2 else ""
    return f"{ctx} Укажите соответствие для «{left}»{tail}.".strip()


def load_blocks() -> list[dict]:
    blocks = []
    for name in mg.M1_ORDER:
        path = os.path.join(mg.MD_DIR, mg.LIB, name)
        if os.path.exists(path):
            for block in mg.parse_blocks(path):
                block["file"] = name
                blocks.append(block)
    mg.assign_themes(blocks)
    return blocks


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", default="", help="фазы через запятую: stems,twins,multi,notes,inserts")
    parser.add_argument("--only", default="", help="ограничить ключами (через запятую)")
    parser.add_argument("--dry", action="store_true", help="показать план без записи")
    args = parser.parse_args()
    phases = {p.strip() for p in args.apply.split(",") if p.strip()}
    only = {x.strip() for x in args.only.split(",") if x.strip()}

    db, _ = mg.load_db()
    rows = {r["source_key"]: r for r in db if str(r.get("source_key") or "").startswith("dvgmu-2016-p1-")}
    keys = mg.parse_keys(os.path.join(mg.MD_DIR, mg.LIB, "otvety.md"))
    blocks = load_blocks()

    plan = []  # (source_key, changes, reason)

    # --- проход 1: собрать стемы, чтобы найти неоднозначные (одинаковые) ---
    entries = []  # (kind, key, block, lefts, rights, header, letter, twin_left)
    for block in blocks:
        theme, nums = block["theme"], block["nums"]
        lefts, rights, header = parse_matching(block) if block.get("table") else ([], {}, None)
        if not lefts:
            continue
        if not rights:
            # Таблица вида «1. никотин | А–Д (см. рисунок)»: правые части — рисунок,
            # пары в ключе буквами. Формулировку всё равно пересобираем (уникальность),
            # эталон не трогаем — он восстановлен вручную.
            first_key = f"dvgmu-2016-p1-{theme}:{nums[0]}"
            if rows.get(first_key):
                entries.append(("first", first_key, block, lefts, {}, header, "", ""))
            continue
        key_by_num = {n: str(keys.get((theme, n)) or "").strip().upper() for n in nums}
        first_key = f"dvgmu-2016-p1-{theme}:{nums[0]}"
        if rows.get(first_key):
            entries.append(("first", first_key, block, lefts, rights, header, "", ""))
        for n in nums[1:]:
            twin_key = f"dvgmu-2016-p1-{theme}:{n}"
            if not rows.get(twin_key):
                continue
            idx = nums.index(n)
            left_i = lefts[idx] if idx < len(lefts) else lefts[-1]
            entries.append(("twin", twin_key, block, lefts, rights, header, key_by_num.get(n, ""), left_i))

    texts = {}
    for kind, key, block, lefts, rights, header, letter, left_i in entries:
        texts[key] = stem_of(block, lefts, header) if kind == "first" else twin_stem_of(block, left_i, header)
    counter = {}
    for text in texts.values():
        counter[text] = counter.get(text, 0) + 1

    for kind, key, block, lefts, rights, header, letter, left_i in entries:
        nums = block["nums"]
        text = texts[key]
        if counter.get(text, 0) > 1:
            # В книге такие блоки повторяются дословно — различаем номером задания.
            label = f"Задание {nums[0]}–{nums[1]}." if len(nums) > 1 and kind == "first" \
                else f"Задание {key.rsplit(':', 1)[1]}."
            text = f"{label} {text}"
        if kind == "first":
            if "stems" in phases:
                change = {"text": text}
                # Эталон соответствия собираем из ключа, только если все буквы
                # ключа есть в правой колонке книги (иначе — как есть, руками).
                letters = [str(keys.get((block["theme"], n)) or "").strip().upper() for n in nums]
                if letters and all(len(x) == 1 and x in rights for x in letters):
                    change["answer"] = " | ".join(rights[x] for x in letters)
                plan.append((key, change, "стем: " + text[:80]))
            continue
        changes = {"text": text}
        if "twins" in phases:
            ok_text = len(rights) >= 2 and all(not re.fullmatch(r"[А-ЯA-Z]", r) for r in rights.values())
            # Ключ второго номера обязан быть буквой правой колонки: иначе пару
            # восстановить нельзя (опечатка в ключе) — строку не трогаем.
            if ok_text and letter in rights:
                opts = [{"key": li, "label": rights[li], "correct": li == letter} for li in sorted(rights)]
                changes["options"] = opts
                changes["answer"] = rights.get(letter, "")
                changes["type"] = "mcq"
                changes["is_published"] = True
            plan.append((key, changes, f"близнец: {text[:70]}"))
        elif "stems" in phases:
            plan.append((key, {"text": text}, "стем близнеца: " + text[:70]))

    # дубли формулировок: различаем номером задания из книги
    if "dups" in phases:
        groups = {}
        for key, row in rows.items():
            if not row.get("is_published"):
                continue
            scope = str(row.get("tests") or "")
            groups.setdefault((scope, str(row.get("text") or "").strip()), []).append(key)
        for (scope, text), keys_ in groups.items():
            if len(keys_) < 2 or not text or text.startswith("Задание "):
                continue
            for key in keys_:
                num = key.rsplit(":", 1)[1]
                plan.append((key, {"text": f"Задание {num}. {text}"},
                             f"дубль формулировки → Задание {num}"))

    # мультивыбор
    if "multi" in phases:
        for (theme, num), kv in sorted(keys.items()):
            k = str(kv).replace(" ", "")
            if not re.fullmatch(r"[1-9](?:[;,][1-9]){1,}", k):
                continue
            key = f"dvgmu-2016-p1-{theme}:{num}"
            row = rows.get(key)
            if not row or not row.get("options"):
                continue
            digits = [int(c) for c in re.findall(r"[1-9]", k)]
            opts = row["options"]
            if any(d > len(opts) for d in digits):
                continue
            new_opts = []
            for i, opt in enumerate(opts):
                item = dict(opt)
                item["correct"] = (i + 1) in digits
                new_opts.append(item)
            answer = " | ".join(str(opts[d - 1].get("label", "")) for d in digits)
            plan.append((key, {"options": new_opts, "answer": answer},
                         f"мультивыбор {kv}: флаги {digits}"))

    # пометки
    if "notes" in phases:
        for short, (answer, explanation) in NOTES.items():
            key = "dvgmu-2016-p1-" + short
            row = rows.get(key)
            if not row:
                continue
            plan.append((key, {"answer": answer, "explanation": explanation},
                         f"пометка → эталон «{answer}»"))

    # вставки
    inserts = []
    if "inserts" in phases:
        for short, spec in INSERTS.items():
            key = "dvgmu-2016-p1-" + short
            if rows.get(key):
                continue
            theme, num = short.split(":")
            lefts, answer = spec["lefts"], spec["answer"]
            if "header" in spec and spec["header"][0]:
                stem = f"Установите соответствие. {spec['header'][0]}. Сопоставьте: " \
                       f"{', '.join(lefts)} → {spec['header'][1]}."
            else:
                stem = f"Установите соответствие. Сопоставьте: {', '.join(lefts)}."
            donor = rows.get(f"dvgmu-2016-p1-{theme}:{int(num) + 1}") or \
                rows.get(f"dvgmu-2016-p1-{theme}:{int(num) - 1}")
            inserts.append({
                "source_key": key, "theme": theme, "num": int(num), "stem": stem,
                "lefts": lefts, "answer": answer, "media": (donor or {}).get("media") or [],
                "explanation": spec.get("explanation"), "donor": (donor or {}).get("source_key"),
            })

    # ограничение по ключам
    if only:
        plan = [p for p in plan if p[0].replace("dvgmu-2016-p1-", "") in only]

    print(f"план: {len(plan)} строк, вставок: {len(inserts)}")
    dump = os.path.join(mg.ROOT, ".tmp", "sync-plan.json")
    with open(dump, "w", encoding="utf-8") as fh:
        json.dump({"plan": [{"key": k, "changes": c, "reason": r} for k, c, r in plan],
                   "inserts": inserts}, fh, ensure_ascii=False, indent=1)
    seen = {}
    for key, changes, reason in plan:
        seen[key] = seen.get(key, 0) + 1
        fields = ",".join(changes)
        if seen[key] <= 1:
            print(f"  {key:28} [{fields}] {reason[:80]}")
    dup = [k for k, v in seen.items() if v > 1]
    if dup:
        print("  ВНИМАНИЕ, ключ в плане дважды:", dup[:5])
    for item in inserts:
        print(f"  INSERT {item['source_key']}: {item['stem'][:90]} → {item['answer']}")

    if not phases or args.dry:
        print("\nсухой прогон (запись не выполнялась)")
        return 0

    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace(":", "-")
    backup_path = os.path.join(mg.ROOT, ".tmp", f"methodichki-sync-{stamp}.json")
    backup = []
    with connect() as conn, conn.cursor() as cur:
        try:
            for key, changes, _ in plan:
                cur.execute("select id::text, text, answer, options, is_published, type::text, explanation, media "
                            "from public.questions where source_key = %s", (key,))
                row = cur.fetchone()
                if not row:
                    continue
                qid, text, answer, options, published, qtype, explanation, media = row
                backup.append({"id": qid, "source_key": key, "text": text, "answer": answer,
                               "options": options, "is_published": published, "type": qtype,
                               "explanation": explanation, "media": media})
                sets, vals = [], []
                for field, value in changes.items():
                    if field == "options":
                        sets.append("options = %s::jsonb")
                        vals.append(json.dumps(value, ensure_ascii=False))
                    elif field == "media":
                        sets.append("media = %s::jsonb")
                        vals.append(json.dumps(value, ensure_ascii=False))
                    elif field == "type":
                        sets.append("type = %s::question_type")
                        vals.append(value)
                    else:
                        sets.append(f"{field} = %s")
                        vals.append(value)
                cur.execute(f"update public.questions set {', '.join(sets)} where id = %s",
                            (*vals, qid))
            # вставки
            for item in inserts:
                theme, num = item["theme"], item["num"]
                cur.execute("""
                    select q.subject_id, q.module_id, q.topic_id, t.id
                    from public.questions q
                    join public.test_questions tq on tq.question_id = q.id
                    join public.tests t on t.id = tq.test_id
                    where t.source_key = %s
                    limit 1
                """, (f"local:t-orgchem-{theme}",))
                ref = cur.fetchone()
                if not ref:
                    print("  нет теста для темы", theme)
                    continue
                subject_id, module_id, topic_id, test_id = ref
                options = [{"id": "abcdefg"[i], "label": left, "correct": False}
                           for i, left in enumerate(item["lefts"])]
                cur.execute("""
                    insert into public.questions
                        (subject_id, module_id, topic_id, type, text, answer, options,
                         is_published, source_key, source, media, answer_status, explanation)
                    values (%s, %s, %s, 'matching', %s, %s, %s::jsonb, true, %s, 'import',
                            %s::jsonb, 'known', %s)
                    returning id::text
                """, (subject_id, module_id, topic_id, item["stem"], item["answer"],
                      json.dumps(options, ensure_ascii=False), item["source_key"],
                      json.dumps(item["media"], ensure_ascii=False), item["explanation"]))
                new_id = cur.fetchone()[0]
                cur.execute("""
                    insert into public.test_questions (test_id, question_id, order_index)
                    values (%s, %s, %s)
                """, (test_id, new_id, num))
                print("  вставлено", item["source_key"], new_id)
            conn.commit()
        except Exception as exc:  # noqa: BLE001
            conn.rollback()
            print("откат:", exc)
            return 1

    os.makedirs(os.path.dirname(backup_path), exist_ok=True)
    with open(backup_path, "w", encoding="utf-8") as fh:
        json.dump(backup, fh, ensure_ascii=False, indent=1)
    print(f"записано: {len(backup)}; бэкап: {backup_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())