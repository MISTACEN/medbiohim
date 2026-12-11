"""Достаёт электронограммы, сохранённые в docx как EMF/WMF.

Часть docx в папке «Электронограммы» хранит картинку вектором (EMF), браузер
такое не показывает, поэтому материал оставался пустым. LibreOffice умеет
отрисовать такой docx в PDF, а PyMuPDF — вытащить страницу картинкой.

Запуск: python3.13 tools/histology/import_micrographs_emf.py [--dry-run]
"""

from __future__ import annotations

import argparse
import hashlib
import re
import shutil
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import psycopg
import pymupdf

ROOT = Path(__file__).resolve().parents[2]
SRC = Path("C:/Users/MISTACEN/Desktop/вуз/01_Гистология/Электронограммы")
SOFFICE = Path("C:/Program Files/LibreOffice/program/soffice.exe")
BUCKET = "histology-em"
VECTOR = re.compile(r"\.(emf|wmf)$", re.I)


def env() -> dict[str, str]:
    data: dict[str, str] = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            data[match.group(1)] = match.group(2).strip().strip('"')
    return data


def has_only_vector(docx: Path) -> bool:
    with zipfile.ZipFile(docx) as archive:
        media = [name for name in archive.namelist() if name.startswith("word/media/")]
    return bool(media) and all(VECTOR.search(name) for name in media)


def render(docx: Path, workdir: Path) -> bytes | None:
    """docx → pdf → PNG первой страницы с картинкой."""
    result = subprocess.run(
        [str(SOFFICE), "--headless", "--convert-to", "pdf", "--outdir", str(workdir), str(docx)],
        capture_output=True,
        timeout=180,
    )
    pdf_path = workdir / (docx.stem + ".pdf")
    if not pdf_path.exists():
        print(f"    ! pdf не создался: {result.stdout[-160:]!r}")
        return None
    with pymupdf.open(pdf_path) as document:
        best: bytes | None = None
        for page in document:
            images = page.get_images(full=True)
            if images:
                xref = max(images, key=lambda item: item[2])[0]
                pix = pymupdf.Pixmap(document, xref)
                if pix.n > 4:
                    pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                data = pix.tobytes("png")
                if best is None or len(data) > len(best):
                    best = data
            if best is None:
                # страница без вложенных картинок — рисуем её как есть
                pix = page.get_pixmap(dpi=200)
                best = pix.tobytes("png")
        return best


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
            print(f"    ! загрузка: {error} {body[:100]!r}")
            return None
    return f"{supabase_url}/storage/v1/object/public/{BUCKET}/{key}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    conf = env()
    supabase_url = conf["SUPABASE_URL"].rstrip("/")
    service_key = conf["SUPABASE_SERVICE_KEY"]

    candidates = [docx for docx in sorted(SRC.glob("*.docx")) if has_only_vector(docx)]
    print(f"docx только с EMF/WMF: {len(candidates)}")

    done = 0
    for docx in candidates:
        with tempfile.TemporaryDirectory() as temp:
            payload = render(docx, Path(temp))
        if not payload:
            print(f"  {docx.name[:56]}: не отрисовался")
            continue
        key = f"em/{hashlib.sha1(payload).hexdigest()[:16]}.png"
        print(f"  {docx.name[:52]:52} {len(payload) // 1024:>5} КБ → {key}")
        if args.dry_run:
            continue
        public_url = upload(supabase_url, service_key, key, payload)
        if not public_url:
            continue
        with psycopg.connect(conf["DB_URL"]) as connection, connection.cursor() as cursor:
            cursor.execute(
                """select m.id, m.content_html from public.materials m
                   join public.subjects s on s.id=m.subject_id
                   where s.slug='histology' and m.title=%s""",
                (docx.stem.strip(),),
            )
            for material_id, content in cursor.fetchall():
                html = content or ""
                if "<img" in html:
                    continue
                cursor.execute(
                    "update public.materials set content_html=%s, updated_at=now() where id=%s",
                    (html + f'<p><img src="{public_url}" alt="" loading="lazy" /></p>', material_id),
                )
                done += 1
            connection.commit()

    print(f"вставлено картинок: {done}")


if __name__ == "__main__":
    main()
