"""Переносит электронограммы из docx в Storage и вставляет их в материалы.

В папке `01_Гистология/Электронограммы` каждый docx — это картинка с подписью.
При импорте текста картинка терялась: материал в списке выглядел как «Лизосомы
и митохондрии» с 87 знаками и без изображения, то есть пустая страница.

Скрипт берёт самую крупную картинку из docx, кладёт её в публичный бакет под
ASCII-ключом (кириллица в ключе Supabase отвергает с 400 InvalidKey) и
дописывает `<img>` в `content_html` материала.

Запуск: python3.13 tools/histology/import_micrographs.py [--dry-run]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
SRC = Path("C:/Users/MISTACEN/Desktop/вуз/01_Гистология/Электронограммы")
BUCKET = "histology-em"


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            data[match.group(1)] = match.group(2).strip().strip('"')
    return data


def biggest_image(archive: zipfile.ZipFile) -> tuple[str, bytes] | None:
    best: tuple[str, bytes] | None = None
    for name in archive.namelist():
        if not name.startswith("word/media/"):
            continue
        if not re.search(r"\.(png|jpe?g|gif)$", name, re.I):
            continue
        data = archive.read(name)
        if best is None or len(data) > len(best[1]):
            best = (name, data)
    return best


def upload(supabase_url: str, service_key: str, key: str, payload: bytes, mime: str) -> str | None:
    url = f"{supabase_url}/storage/v1/object/{BUCKET}/{key}"
    request = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "apikey": service_key,
            "authorization": f"Bearer {service_key}",
            "content-type": mime,
            "x-upsert": "true",
        },
    )
    try:
        urllib.request.urlopen(request, timeout=120)
    except Exception as error:  # noqa: BLE001 — 409 и прочее не должны ронять прогон
        body = getattr(error, "read", lambda: b"")()
        if b"already exists" not in body and b"Duplicate" not in body:
            print(f"    ! загрузка не удалась: {error} {body[:120]!r}")
            return None
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{key}"


def ensure_bucket(supabase_url: str, service_key: str) -> None:
    request = urllib.request.Request(
        f"{supabase_url}/storage/v1/bucket",
        data=json.dumps({"name": BUCKET, "public": True}).encode(),
        method="POST",
        headers={"apikey": service_key, "authorization": f"Bearer {service_key}", "content-type": "application/json"},
    )
    try:
        urllib.request.urlopen(request, timeout=60)
        print(f"бакет {BUCKET} создан")
    except Exception:  # noqa: BLE001
        pass


def material_key(docx_name: str) -> str:
    return f"vuz:%Электронограммы%{docx_name}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    conf = env()
    supabase_url = conf["SUPABASE_URL"].rstrip("/")
    service_key = conf["SUPABASE_SERVICE_KEY"]

    if not SRC.exists():
        raise SystemExit(f"нет папки {SRC}")

    documents = sorted(SRC.glob("*.docx"))
    print(f"документов: {len(documents)}")
    if not args.dry_run:
        ensure_bucket(supabase_url, service_key)

    plan: list[tuple[str, str, str, int]] = []
    for docx in documents:
        try:
            with zipfile.ZipFile(docx) as archive:
                found = biggest_image(archive)
        except Exception as error:  # noqa: BLE001
            print(f"  {docx.name}: не открылся ({error})")
            continue
        if not found:
            print(f"  {docx.name}: картинки нет")
            continue
        media_name, payload = found
        extension = Path(media_name).suffix.lower().lstrip(".") or "png"
        mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif"}.get(extension, "image/png")
        digest = hashlib.sha1(payload).hexdigest()[:16]
        key = f"em/{digest}.{extension}"
        plan.append((docx.name, key, mime, len(payload)))
        print(f"  {docx.name[:56]:56} {len(payload) // 1024:>5} КБ → {key}")

    if args.dry_run:
        print(f"сухой прогон: картинок {len(plan)}")
        return

    uploaded = 0
    for docx_name, key, mime, _ in plan:
        with zipfile.ZipFile(SRC / docx_name) as archive:
            found = biggest_image(archive)
        if not found:
            continue
        public_url = upload(supabase_url, service_key, key, found[1], mime)
        if public_url:
            uploaded += 1
            plan_by_name = {name: url for name, url in [(docx_name, public_url)]}
        else:
            plan_by_name = {}
        if not plan_by_name:
            continue
        with psycopg.connect(conf["DB_URL"]) as connection, connection.cursor() as cursor:
            # Материалы электронограмм пришли отдельным импортом с ключами
            # histology-em-*, поэтому ищем по названию, а не по source_key.
            cursor.execute(
                """select m.id, m.content_html from public.materials m
                   join public.subjects s on s.id=m.subject_id
                   where s.slug='histology' and (m.title=%(title)s or m.source_key like %(key)s)""",
                {"title": Path(docx_name).stem.strip(), "key": material_key(docx_name)},
            )
            rows = cursor.fetchall()
            for material_id, content in rows:
                html = content or ""
                if "<img" in html:
                    continue
                img = f'<p><img src="{public_url}" alt="" loading="lazy" /></p>'
                cursor.execute(
                    "update public.materials set content_html=%s, updated_at=now() where id=%s",
                    (html + img, material_id),
                )
            connection.commit()

    print(f"загружено картинок: {uploaded} из {len(plan)}")


if __name__ == "__main__":
    main()
