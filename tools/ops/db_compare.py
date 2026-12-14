#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Точное сравнение числа строк по таблицам public двух баз (прод vs восстановленная копия).

    python tools/ops/db_compare.py "<url_a>" "<url_b>" [--report path]

Печатает `таблица=строк` для каждой базы, сверяет и пишет отчёт. Возвращает 1,
если набор таблиц или числа разошлись, — так проверка восстановления становится
гейтом, а не «на глаз».
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

PSQL = "C:/Users/MISTACEN/tools/pg17/bin/psql.exe"

TABLES_SQL = ("select string_agg(format('public.%I', tablename), ', ' order by tablename) "
              "from pg_tables where schemaname = 'public'")


def psql(url: str, sql: str) -> str:
    out = subprocess.run([PSQL, url, "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql],
                         capture_output=True, text=True, encoding="utf-8", errors="replace")
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[:400])
    return out.stdout.strip()


def counts(url: str) -> dict[str, int]:
    tables = [t.strip() for t in psql(url, TABLES_SQL).split(",") if t.strip()]
    if not tables:
        return {}
    union = " union all ".join(
        f"select '{t}' as tbl, count(*) as n from {t}" for t in tables)
    rows = psql(url, union).splitlines()
    out = {}
    for line in rows:
        if "|" in line:
            tbl, n = line.rsplit("|", 1)
            out[tbl.strip()] = int(n)
    return out


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    url_a, url_b = sys.argv[1], sys.argv[2]
    report = None
    if "--report" in sys.argv:
        report = Path(sys.argv[sys.argv.index("--report") + 1])

    a, b = counts(url_a), counts(url_b)
    only_a = sorted(set(a) - set(b))
    only_b = sorted(set(b) - set(a))
    diff = [(k, a[k], b[k]) for k in sorted(a) if k in b and a[k] != b[k]]
    same = sum(1 for k in a if k in b and a[k] == b[k])
    total_a, total_b = sum(a.values()), sum(b.values())

    lines = [
        f"таблиц: прод={len(a)}, копия={len(b)}",
        f"строк всего: прод={total_a}, копия={total_b}",
        f"совпало таблиц по числу строк: {same}",
    ]
    for k in only_a:
        lines.append(f"  ТОЛЬКО В ПРОДЕ: {k}")
    for k in only_b:
        lines.append(f"  ТОЛЬКО В КОПИИ: {k}")
    for k, x, y in diff:
        lines.append(f"  РАСХОЖДЕНИЕ {k}: прод={x} копия={y}")
    text = "\n".join(lines)
    print(text)
    if report:
        report.write_text(text + "\n", encoding="utf-8")
    ok = not only_a and not only_b and not diff
    print("ИТОГ:", "восстановление совпало с прод-базой" if ok else "ЕСТЬ РАСХОЖДЕНИЯ")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
