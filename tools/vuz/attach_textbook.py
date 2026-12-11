"""Кладёт учебники и атласы из папки «вуз» в Storage и заводит материалы.

Большие PDF (Привес 50 МБ, Синельников 25 МБ) не попадали на сайт: у них нет
текстового слоя, а импорт умел только текст. Студент вообще не мог открыть
учебник — материала не существовало.

Скрипт грузит файл в публичный бакет `library` (обычная загрузка до 45 МБ,
выше — через TUS-сессию) и создаёт материал с `external_url`, если его ещё нет.

Запуск: python3.13 tools/vuz/attach_textbook.py --file "путь.pdf" --subject anatomy \
        --title "Привес М.Г. — Анатомия человека"
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import urllib.request
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "library"



TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e", "ж": "zh",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "sch", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu",
    "я": "ya",
}


def slugify(value: str) -> str:
    """Кириллица в ключе Storage даёт 400 InvalidKey, поэтому транслитерируем."""
    lowered = value.lower()
    latin = "".join(TRANSLIT.get(ch, ch) for ch in lowered)
    return re.sub(r"[^a-z0-9]+", "-", latin).strip("-")[:80] or "file"


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            data[match.group(1)] = match.group(2).strip().strip('"')
    return data


def ensure_bucket(url: str, service_key: str) -> None:
    """Публичный бакет должен существовать: иначе Supabase отвечает NoSuchBucket."""
    request = urllib.request.Request(
        f"{url}/storage/v1/bucket",
        data=json.dumps({"name": BUCKET, "public": True}).encode(),
        method="POST",
        headers={"apikey": service_key, "authorization": f"Bearer {service_key}", "content-type": "application/json"},
    )
    try:
        urllib.request.urlopen(request, timeout=60)
        print(f"бакет {BUCKET} создан")
    except Exception:  # noqa: BLE001 — уже существует
        pass


def upload_plain(url: str, service_key: str, key: str, payload: bytes, mime: str) -> bool:
    request = urllib.request.Request(
        f"{url}/storage/v1/object/{BUCKET}/{key}",
        data=payload,
        method="POST",
        headers={"apikey": service_key, "authorization": f"Bearer {service_key}", "content-type": mime, "x-upsert": "true"},
    )
    try:
        urllib.request.urlopen(request, timeout=600)
        return True
    except Exception as error:  # noqa: BLE001
        body = getattr(error, "read", lambda: b"")()
        print(f"  обычная загрузка не прошла: {error} {body[:120]!r}")
        return False


def upload_tus(url: str, service_key: str, key: str, payload: bytes, mime: str) -> bool:
    """Resumable upload: нужен для файлов больше лимита простого POST."""
    metadata = ",".join(
        f"{name} {base64.b64encode(value.encode()).decode()}"
        for name, value in (
            ("bucketName", BUCKET),
            ("objectName", key),
            ("contentType", mime),
            ("cacheControl", "3600"),
        )
    )
    create = urllib.request.Request(
        f"{url}/storage/v1/upload/resumable",
        data=b"",
        method="POST",
        headers={
            "apikey": service_key,
            "authorization": f"Bearer {service_key}",
            "tus-resumable": "1.0.0",
            "upload-length": str(len(payload)),
            "upload-metadata": metadata,
            "x-upsert": "true",
        },
    )
    try:
        response = urllib.request.urlopen(create, timeout=120)
    except Exception as error:  # noqa: BLE001
        print(f"  TUS-сессия не создалась: {error}")
        return False
    location = response.headers.get("location")
    if not location:
        print("  TUS: нет Location")
        return False

    chunk = 6 * 1024 * 1024
    offset = 0
    while offset < len(payload):
        part = payload[offset:offset + chunk]
        patch = urllib.request.Request(
            location,
            data=part,
            method="PATCH",
            headers={
                "apikey": service_key,
                "authorization": f"Bearer {service_key}",
                "tus-resumable": "1.0.0",
                "upload-offset": str(offset),
                "content-type": "application/offset+octet-stream",
            },
        )
        try:
            answer = urllib.request.urlopen(patch, timeout=600)
            offset = int(answer.headers.get("upload-offset", offset + len(part)))
        except Exception as error:  # noqa: BLE001
            print(f"  TUS-чанк не прошёл: {error}")
            return False
    return True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", required=True)
    parser.add_argument("--subject", required=True)
    parser.add_argument("--title", required=True)
    parser.add_argument("--key", default="")
    args = parser.parse_args()

    conf = env()
    url = conf["SUPABASE_URL"].rstrip("/")
    service_key = conf["SUPABASE_SERVICE_KEY"]

    source = Path(args.file)
    if not source.exists():
        raise SystemExit(f"нет файла {source}")
    ensure_bucket(url, service_key)
    payload = source.read_bytes()
    key = args.key or f"{args.subject}/{slugify(source.stem)}.pdf"
    print(f"{source.name}: {len(payload)//1024//1024} МБ → {BUCKET}/{key}")

    public = f"{url}/storage/v1/object/public/{BUCKET}/{key}"
    try:
        urllib.request.urlopen(urllib.request.Request(public, method="HEAD"), timeout=60)
        print("файл уже в бакете — загрузку пропускаю")
    except Exception:  # noqa: BLE001
        ok = upload_plain(url, service_key, key, payload, "application/pdf") if len(payload) < 45 * 1024 * 1024 else False
        if not ok:
            ok = upload_tus(url, service_key, key, payload, "application/pdf")
        if not ok:
            raise SystemExit("файл не загрузился")
    check = urllib.request.urlopen(urllib.request.Request(public, method="HEAD"), timeout=120)
    print(f"проверка ссылки: {check.status}, {int(check.headers.get('content-length', 0))//1024//1024} МБ")

    with psycopg.connect(conf["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute("select id from public.subjects where slug=%s", (args.subject,))
        row = cursor.fetchone()
        if not row:
            raise SystemExit(f"нет предмета {args.subject}")
        subject_id = row[0]
        source_key = f"vuz-library:{key}"
        cursor.execute("select id from public.materials where source_key=%s limit 1", (source_key,))
        existing = cursor.fetchone()
        if existing:
            cursor.execute(
                """update public.materials set title=%s, external_url=%s, subject_id=%s,
                     is_published=true, updated_at=now() where id=%s""",
                (args.title, public, subject_id, existing[0]),
            )
        else:
            cursor.execute(
                """insert into public.materials (subject_id, type, title, external_url, is_published, source_key)
                   values (%s, 'pdf', %s, %s, true, %s)""",
                (subject_id, args.title, public, source_key),
            )
        connection.commit()
    print("материал записан")


if __name__ == "__main__":
    main()
