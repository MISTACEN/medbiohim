#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Копия дампа прод-БД в Supabase Storage (идея У-817).

Зачем: дампы лежат только в `Documents/medbioDMfiles/backups/db` — при потере
диска база уходит вместе с ними. Здесь последний дамп заливается в приватный
бакет `db-backups` того же проекта, а старые копии удаляются по номеру.

    python tools/ops/upload_db_backup.py                 # залить последний дамп
    python tools/ops/upload_db_backup.py --keep 7        # сколько копий держать в бакете
    python tools/ops/upload_db_backup.py --list          # что уже лежит
    python tools/ops/upload_db_backup.py --download-latest C:/tmp/restore.dump
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(r"C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main")
DUMPS = Path(r"C:/Users/MISTACEN/Documents/medbioDMfiles/backups/db")
BUCKET = "db-backups"
PREFIX = "public/"


def env(key: str) -> str:
    text = (REPO / ".env.local").read_text(encoding="utf-8")
    match = re.search(rf"^{key}=(.*)$", text, re.M)
    return (match.group(1).strip().strip('"').strip("'") if match else "")


URL = env("SUPABASE_URL").rstrip("/")
KEY = env("SUPABASE_SECRET_KEY") or env("SUPABASE_SERVICE_KEY") or ""
HEADERS = {"Authorization": f"Bearer {KEY}", "apikey": KEY}


def call(method: str, path: str, data: bytes | None = None, headers: dict | None = None):
    request = urllib.request.Request(URL + path, data=data, method=method,
                                     headers={**HEADERS, **(headers or {})})
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            body = response.read()
            return response.status, body
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def ensure_bucket() -> None:
    status, body = call("GET", f"/storage/v1/bucket/{BUCKET}")
    if status == 200:
        return
    payload = json.dumps({"id": BUCKET, "name": BUCKET, "public": False}).encode()
    status, body = call("POST", "/storage/v1/bucket", payload,
                        {"Content-Type": "application/json"})
    if status not in (200, 201):
        raise SystemExit(f"бакет не создан: {status} {body[:200]!r}")
    print(f"бакет {BUCKET} создан (приватный)")


def list_objects() -> list[dict]:
    payload = json.dumps({"prefix": PREFIX, "limit": 200, "sortBy": {"column": "name", "order": "asc"}}).encode()
    status, body = call("POST", f"/storage/v1/object/list/{BUCKET}", payload,
                        {"Content-Type": "application/json"})
    if status != 200:
        raise SystemExit(f"список не получен: {status} {body[:200]!r}")
    rows = json.loads(body)
    return sorted(rows, key=lambda row: str(row.get("name")))


def upload(path: Path) -> None:
    data = path.read_bytes()
    target = f"/storage/v1/object/{BUCKET}/{PREFIX}{path.name}"
    status, body = call("POST", target, data,
                        {"Content-Type": "application/octet-stream", "x-upsert": "true"})
    if status not in (200, 201):
        raise SystemExit(f"загрузка не удалась: {status} {body[:300]!r}")
    row = list_objects()
    found = next((item for item in row if item.get("name") == path.name), None)
    size = (found or {}).get("metadata", {}).get("size") if found else None
    print(f"загружено: {PREFIX}{path.name} — {len(data)} байт; в бакете видно размер {size}")
    if size is not None and int(size) != len(data):
        raise SystemExit("размер в бакете не совпал с файлом — копия не подтверждена")


def rotate(keep: int) -> None:
    rows = [row for row in list_objects() if str(row.get("name", "")).startswith("medbiohim-public-")]
    for row in rows[: max(0, len(rows) - keep)]:
        status, body = call("DELETE", f"/storage/v1/object/{BUCKET}/{PREFIX}{row['name']}")
        if status not in (200, 204):
            print(f"  ! не удалось удалить {row['name']}: {status}")
            continue
        print(f"  удалено старое: {row['name']}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--keep", type=int, default=7, help="сколько копий держать в бакете")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--download-latest")
    args = parser.parse_args()

    if not URL or not KEY:
        raise SystemExit("нет SUPABASE_URL / SUPABASE_SECRET_KEY в .env.local")

    if args.list:
        for row in list_objects():
            size = (row.get("metadata") or {}).get("size")
            print(f"  {row.get('name')}  {size} байт")
        return 0

    if args.download_latest:
        rows = [row for row in list_objects() if str(row.get("name", "")).startswith("medbiohim-public-")]
        if not rows:
            raise SystemExit("в бакете нет дампов")
        latest = rows[-1]["name"]
        status, body = call("GET", f"/storage/v1/object/{BUCKET}/{PREFIX}{latest}")
        if status != 200:
            raise SystemExit(f"скачивание не удалось: {status}")
        Path(args.download_latest).write_bytes(body)
        print(f"скачан {latest} -> {args.download_latest} ({len(body)} байт)")
        return 0

    dumps = sorted(DUMPS.glob("medbiohim-public-*.dump"))
    if not dumps:
        raise SystemExit(f"нет дампов в {DUMPS}")
    ensure_bucket()
    upload(dumps[-1])
    rotate(args.keep)
    print(f"в бакете {BUCKET}: {len(list_objects())} объектов")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
