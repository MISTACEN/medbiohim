"""Дозаполняет материалы гистологии, у которых текст не извлёкся при импорте.

Часть файлов кафедрального архива — таблицы и схемы в `.doc`/`.docx`: наш
импорт брал только абзацы, поэтому материал открывался как пустая страница
(«13. Слуховой вестибулярный и вкусовой анализаторы» — 85 знаков).

Здесь источник конвертируется в PDF через LibreOffice, из PDF берётся текст
(включая таблицы), а если текста почти нет — первая страница картинкой.

Запуск: python3.13 tools/histology/fill_zip_materials.py [--dry-run]
"""

from __future__ import annotations

import argparse
import hashlib
import html
import re
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import psycopg
import pymupdf

ROOT = Path(__file__).resolve().parents[2]
PACK = Path("C:/Users/MISTACEN/Desktop/вуз/01_Гистология/Прочее/medbiohim-histology-spaceweb-source-pack-20261005.zip")
SOFFICE = Path("C:/Program Files/LibreOffice/program/soffice.exe")
BUCKET = "histology-em"

# материал → файл внутри архива
SOURCES = {
    "13. Слуховой вестибулярный и вкусовой анализаторы": "13. Слуховой вестибулярный и вкусовой анализаторы.docx",
    "14. Сердечно-сосудистая система": "14. Сердечно-сосудистая система.docx",
    "17-18. Эндокринная система": "17-18. Эндокринная система.docx",
    "Методичка: общая гистология": "Общая гистология.docx",
    "Методичка: полость рта": "гистология.   пол. рта.doc",
    "Методичка: цитология и эмбриология": "цитология и эмбриология.docx",
    "Методичка: цитология и эмбриология для самоподготовки, 2024": "Цитол и эмбр. для самоподготовки 2024 г..docx",
    "Памятка: алгоритм описания препарата": "Памятка_РАСПЕЧАТАТЬ!.docx",
    "Контрольная работа № 1 (гистология)": "контрольная работа к 1 диагностике леч.пед..doc",
    "Контрольная работа № 2 (гистология)": "контрольная работа 2 диагностика.doc",
    "Сборник тестовых заданий по цитологии и эмбриологии (DOCX)": "Сборник тестовых заданий по цитологии и эмбриологии.docx",
    "Узловой перехват (Ранвье) в нервном волокне седалищного нерва": "Узловой перехват (Ранвье) в нервном волокне седалищного нерва.docx",
}


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            data[match.group(1)] = match.group(2).strip().strip('"')
    return data


def extract(archive: zipfile.ZipFile, name: str, workdir: Path) -> tuple[str, bytes | None]:
    target = workdir / Path(name).name
    target.write_bytes(archive.read(name))
    subprocess.run(
        [str(SOFFICE), "--headless", "--convert-to", "pdf", "--outdir", str(workdir), str(target)],
        capture_output=True,
        timeout=240,
    )
    pdf = workdir / (target.stem + ".pdf")
    if not pdf.exists():
        return "", None
    text_parts: list[str] = []
    image: bytes | None = None
    with pymupdf.open(pdf) as document:
        for page in document:
            text_parts.append(page.get_text("text"))
            if image is None:
                pix = page.get_pixmap(dpi=170)
                image = pix.tobytes("png")
    text = "\n".join(text_parts)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text, image


def to_html(text: str) -> str:
    blocks: list[str] = []
    for raw in text.split("\n"):
        line = raw.strip()
        if not line:
            continue
        escaped = html.escape(line)
        if re.match(r"^\d{1,3}[.)]\s+\S", line) and len(line) < 200:
            blocks.append(f"<h3>{escaped}</h3>")
        else:
            blocks.append(f"<p>{escaped}</p>")
    return "\n".join(blocks)


def upload(supabase_url: str, service_key: str, key: str, payload: bytes) -> str | None:
    request = urllib.request.Request(
        f"{supabase_url}/storage/v1/object/{BUCKET}/{key}",
        data=payload,
        method="POST",
        headers={
            "apikey": service_key,
            "authorization": f"Bearer {service_key}",
            "content-type": "image/png",
            "x-upsert": "true",
        },
    )
    try:
        urllib.request.urlopen(request, timeout=180)
    except Exception as error:  # noqa: BLE001
        body = getattr(error, "read", lambda: b"")()
        if b"already exists" not in body and b"Duplicate" not in body:
            print(f"    ! загрузка: {error}")
            return None
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{key}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    conf = env()
    supabase_url = conf["SUPABASE_URL"].rstrip("/")
    service_key = conf["SUPABASE_SERVICE_KEY"]

    with zipfile.ZipFile(PACK) as archive:
        available = {Path(name).name: name for name in archive.namelist()}

        for title, wanted in SOURCES.items():
            real = available.get(Path(wanted).name)
            if not real:
                print(f"  {title[:46]}: нет файла в архиве")
                continue
            with tempfile.TemporaryDirectory() as temp:
                text, image = extract(archive, real, Path(temp))
            if len(text) < 200 and image is None:
                print(f"  {title[:46]}: ни текста, ни картинки")
                continue
            print(f"  {title[:46]:46} текст {len(text):>6} знаков" + (" + картинка" if image else ""))
            if args.dry_run:
                continue

            content = to_html(text) if len(text) >= 200 else ""
            image_url = None
            if image is not None and len(text) < 4000:
                key = f"zip/{hashlib.sha1(image).hexdigest()[:16]}.png"
                image_url = upload(supabase_url, service_key, key, image)
            if image_url:
                content += f'\n<p><img src="{image_url}" alt="" loading="lazy" /></p>'

            with psycopg.connect(conf["DB_URL"]) as connection, connection.cursor() as cursor:
                cursor.execute(
                    """update public.materials m set content_html=%(c)s, updated_at=now()
                       from public.subjects s
                       where s.id=m.subject_id and s.slug='histology' and m.title=%(t)s""",
                    {"c": content, "t": title},
                )
                connection.commit()
                print(f"      записано в {cursor.rowcount} материал(ов)")

    print("готово" if not args.dry_run else "сухой прогон")


if __name__ == "__main__":
    main()
