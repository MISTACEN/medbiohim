"""Сжимает электронограммы и убирает `loading="lazy"` у картинок в материале.

PNG из docx весит 2–3 МБ, а в модальном окне `loading="lazy"` держит картинку
незагруженной, пока её не подтащат прокруткой: студент открывает материал и
видит пустое место. Пережимаем в JPEG шириной до 1600 px и ставим обычный `<img>`.

Запуск: python3.13 tools/histology/optimize_micrographs.py
"""

from __future__ import annotations

import hashlib
import io
import re
import urllib.request
from pathlib import Path

import psycopg
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "histology-em"


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            data[match.group(1)] = match.group(2).strip().strip('"')
    return data


def main() -> None:
    conf = env()
    supabase_url = conf["SUPABASE_URL"].rstrip("/")
    key = conf["SUPABASE_SERVICE_KEY"]

    with psycopg.connect(conf["DB_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute(
            """select m.id, m.content_html from public.materials m
               join public.subjects s on s.id=m.subject_id
               where s.slug='histology' and m.content_html like %(tag)s""",
            {"tag": "%/histology-em/em/%.png%"},
        )
        rows = cursor.fetchall()

        changed = 0
        for material_id, content in rows:
            html = content or ""
            urls = re.findall(r"https://[^\"]+/histology-em/em/[0-9a-f]+\.png", html)
            if not urls:
                continue
            for url in dict.fromkeys(urls):
                try:
                    raw = urllib.request.urlopen(url, timeout=180).read()
                except Exception as error:  # noqa: BLE001
                    print(f"  ! не скачалась {url[-40:]}: {error}")
                    continue
                with Image.open(io.BytesIO(raw)) as image:
                    image = image.convert("RGB")
                    if image.width > 1600:
                        height = round(image.height * 1600 / image.width)
                        image = image.resize((1600, height), Image.LANCZOS)
                    buffer = io.BytesIO()
                    image.save(buffer, "JPEG", quality=82, optimize=True)
                payload = buffer.getvalue()
                new_key = f"em/{hashlib.sha1(payload).hexdigest()[:16]}.jpg"
                request = urllib.request.Request(
                    f"{supabase_url}/storage/v1/object/{BUCKET}/{new_key}",
                    data=payload,
                    method="POST",
                    headers={
                        "apikey": key,
                        "authorization": f"Bearer {key}",
                        "content-type": "image/jpeg",
                        "x-upsert": "true",
                    },
                )
                try:
                    urllib.request.urlopen(request, timeout=180)
                except Exception as error:  # noqa: BLE001
                    print(f"  ! загрузка {new_key}: {error}")
                    continue
                public = f"{supabase_url}/storage/v1/object/public/{BUCKET}/{new_key}"
                html = html.replace(url, public)
                print(f"  {len(raw)//1024:>5} КБ → {len(payload)//1024:>4} КБ  {url[-30:]}")
            html = html.replace(' loading="lazy"', "")
            cursor.execute(
                "update public.materials set content_html=%s, updated_at=now() where id=%s",
                (html, material_id),
            )
            changed += 1
        connection.commit()

    print(f"обновлено материалов: {changed}")


if __name__ == "__main__":
    main()
