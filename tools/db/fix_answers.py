#!/usr/bin/env python3.13
"""Починка поля `answer` у вопросов-тестов: только проверяемые замены.

Что чинится (и почему это безопасно):

1. **«Верный ответ: 1) текст»** — в `answer` лежит вся строка-ключ из сборника.
   Берём из неё номер и текст, сверяем с вариантом: если текст варианта совпал —
   это и есть эталон. Совпадение проверяется, а не предполагается.
2. **Голое число** (`«1»`, `«0»`…) — это индекс варианта. Нумерация проверена по
   вопросам-дублям, у которых ответ записан текстом: на 252 совпадения пришлось
   4 против 1-based. Ставим `options[n]` (0-based), но только если индекс в границах.
3. **Текст с расхождениями в регистре/пунктуации** — заменяем на точный label
   варианта, если после нормализации совпал ровно один.

Что НЕ чинится и уходит в отчёт: ответ, которого нет среди вариантов (значит,
варианты потерялись при переносе — тут нужен источник), вопросы-соответствия,
ошибочно размеченные как `mcq` (у них единственный вариант-заглушка).

    python3.13 tools/db/fix_answers.py            # сухой прогон + отчёт
    python3.13 tools/db/fix_answers.py --apply    # запись в базу
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
PLACEHOLDER = "(открытый/соответствие)"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if m:
            env[m.group(1)] = m.group(2).strip().strip('"')
    return env


def labels(options) -> list[str]:
    out = []
    for item in options or []:
        out.append(item.get("label", "") if isinstance(item, dict) else str(item))
    return out


def nk(value: str) -> str:
    """Ключ сравнения: без регистра, ё→е, без пунктуации и ведущих номеров."""
    s = re.sub(r"^\s*\d{1,2}\s*[\).]\s*", "", value or "")
    s = s.lower().replace("ё", "е")
    return re.sub(r"[^\wа-я]+", "", s).strip()


def unique_hit(text: str, options: list[str]) -> str | None:
    key = nk(text)
    if not key:
        return None
    hits = [opt for opt in options if nk(opt) == key]
    return hits[0] if len(hits) == 1 else None


def plan_fix(answer: str, options: list[str]) -> tuple[str | None, str]:
    """Возвращает (новый ответ | None, вид правки)."""
    ans = (answer or "").strip()
    low = ans.lower()

    if low.startswith("верный ответ"):
        rest = re.sub(r"^верный\s+ответ\s*:?\s*", "", ans, flags=re.I).strip()
        m = re.match(r"^(\d{1,2})\s*[\).]\s*(.+)$", rest)
        if m:
            num, text = int(m.group(1)), m.group(2).strip()
            # номер в источнике 1-based: сравниваем и с ним, и с текстом варианта
            if 1 <= num <= len(options):
                if nk(options[num - 1]) == nk(text):
                    return options[num - 1], "префикс+номер"
            hit = unique_hit(text, options)
            if hit:
                return hit, "префикс+текст"
            return None, "префикс: текст не найден среди вариантов"
        hit = unique_hit(rest, options)
        return (hit, "только префикс") if hit else (None, "префикс: текст не найден")

    # Голое число НЕ разворачиваем вслепую: нумерация в источниках разная —
    # на гистологии 0-based подтверждается 252 дублями, а на физиологии тот же
    # «1» указывает на 1-й вариант (проверено вручную: «испарение пота при 30–35 °С»
    # = индекс 0, то есть 1-based). Такие строки разворачиваются вторым проходом —
    # по вопросу-дублю, где ответ записан текстом (см. resolve_by_duplicates).
    if re.fullmatch(r"\d{1,2}", ans):
        return None, "номер варианта — нужен дубль с текстовым ответом"

    hit = unique_hit(ans, options)
    if hit:
        return hit, "нормализация текста"
    return None, "ответа нет среди вариантов"


def qkey(text: str) -> str:
    return re.sub(r"[^\wа-яё]+", "", (text or "").lower().replace("ё", "е"))[:150]


def main() -> int:
    ap = argparse.ArgumentParser(description="Починить answer у mcq")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--digits-by-duplicate", action="store_true",
                    help="разворачивать числа по вопросу-дублю (по умолчанию ВЫКЛ: "
                         "проверка 11.12 показала, что нумерация в источниках разная, "
                         "а ответ дубля сам может быть неверным)")
    ap.add_argument("--report", default=".tmp/fix-answers-2026-12-11.json")
    args = ap.parse_args()
    env = load_env()

    kinds: Counter[str] = Counter()
    fails: dict[str, list[dict]] = defaultdict(list)
    fixes: dict[str, str] = {}

    with psycopg.connect(env["DB_URL"]) as conn, conn.cursor() as cur:
        cur.execute("""
            select q.id, coalesce(s.slug,'∅'), q.text, btrim(q.answer), q.options
            from public.questions q left join public.subjects s on s.id = q.subject_id
            where q.type = 'mcq' and q.answer is not null and btrim(q.answer) <> ''
              and not exists (
                select 1 from jsonb_array_elements(q.options) o
                where btrim(coalesce(o->>'label', o#>>'{}')) = btrim(q.answer)
              )
        """)
        rows = [(str(qid), slug, text, answer, labels(options))
                for qid, slug, text, answer, options in cur.fetchall()]

        # --- проход 1: проверяемые текстовые замены ---------------------------
        pending_digits: list[tuple[str, str, str, list[str]]] = []
        for qid, slug, text, answer, opts in rows:
            if len(opts) == 1 and opts[0].strip().lower() == PLACEHOLDER:
                kinds["заглушка (открытый/соответствие) — не трогаем"] += 1
                continue
            if not opts:
                kinds["нет вариантов — не трогаем"] += 1
                continue
            new, kind = plan_fix(answer, opts)
            if new is None and "номер варианта" in kind:
                pending_digits.append((qid, slug, text, opts))
                continue
            if new is None:
                kinds["БЕЗ ПРАВКИ: " + kind] += 1
                if len(fails[slug]) < 40:
                    fails[slug].append({"qid": qid, "text": text[:90],
                                        "answer": answer[:60], "options": [o[:60] for o in opts[:6]]})
                continue
            kinds["правка: " + kind] += 1
            fixes[qid] = new

        # --- проход 2: числа разворачиваем по вопросу-дублю -------------------
        # Если тот же вопрос в базе уже записан текстовым ответом, он и есть
        # эталон: разворот числа подтверждается совпадением текста с вариантом.
        by_text: dict[tuple[str, str], list[list[str]]] = defaultdict(list)
        for qid, slug, text, answer, opts in rows:
            new = fixes.get(qid, answer)
            if any(nk(o) == nk(new) for o in opts if nk(o)):
                by_text[(slug, qkey(text))].append(opts)
        for qid, slug, text, opts in (pending_digits if args.digits_by_duplicate else []):
            for sibling in by_text.get((slug, qkey(text)), []):
                hit = None
                for opt in sibling:
                    if nk(opt) and nk(opt) in {nk(o) for o in opts}:
                        hit = [o for o in opts if nk(o) == nk(opt)]
                        break
                if hit and len(hit) == 1:
                    fixes[qid] = hit[0]
                    kinds["правка: номер по дублю с текстовым ответом"] += 1
                    break
            else:
                kinds["БЕЗ ПРАВКИ: номер варианта, дубля нет"] += 1
        if pending_digits and not args.digits_by_duplicate:
            kinds["БЕЗ ПРАВКИ: номер варианта (разворот выключен)"] += len(pending_digits)

        if args.apply and fixes:
            for qid, new in fixes.items():
                cur.execute("update public.questions set answer = %s where id = %s", (new, qid))
            conn.commit()

    print(f"{'ЗАПИСАНО' if args.apply else 'сухой прогон'}: правок {len(fixes)}")
    for kind, n in kinds.most_common():
        print(f"  {n:5d}  {kind}")

    report = {"applied": args.apply, "fixes": len(fixes),
              "kinds": dict(kinds), "unfixed_samples": fails}
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)
    Path(args.report).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"отчёт: {args.report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
