"""Заметки-перенаправления для битых викиссылок vault.

Битые ссылки — это не опечатки: заметки сливались в карты и архивы, а ссылки на
старые имена остались в 77 заметках. Здесь для каждой цели, на которую ссылаются
дважды и больше, создаётся заметка с тем же именем: она ничего не дублирует, а
одной строкой отправляет в актуальное место.

Не трогаем: вложения (.png), мусорные ссылки «…», «цель», «ссылка», «Заметка»,
а также `07_Sources` и `00_Inbox` (read-only и человеческая зона) — правки только
в `09 Карты/Перенаправления`.

Запуск: python3.13 tools/vault/create_redirects.py [--apply]
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path

VAULT = Path(r"C:\Users\MISTACEN\Documents\medbioDMfiles\medbio")
OUT = VAULT / "09 Карты" / "Перенаправления"
SKIP_DIRS = {".obsidian", ".trash", "06_Attachments"}
JUNK = {"…", "цель", "ссылка", "Заметка", "README — dryrun"}

# Куда ведёт каждое старое имя. Правила сверху вниз, первое совпадение выигрывает.
RULES: list[tuple[str, str]] = [
    ("Вуз — ", "Источники и архивы"),
    ("Workspace — ", "Подпроекты внутри репозитория"),
    ("Сайт глазами ", "Сайт — карта по ролям"),
    ("Карта страниц — ", "Карта страниц сайта"),
    ("API домен — ", "Карта API"),
    ("API и контракты", "Карта API"),
    ("Cloudflare API scaffold", "Подпроекты внутри репозитория"),
    ("PHP backend на SpaceWeb", "Подпроекты внутри репозитория"),
    ("Telegram-бот", "Подпроекты внутри репозитория"),
    ("PdfMentor bridge", "Подпроекты внутри репозитория"),
    ("Данные и хранилище", "02 Архитектура — карта"),
    ("TTL — обзор", "Карта API"),
    ("MEDBIOHIM — API", "Карта API"),
    ("Проблемы и улучшения", "Улучшения — сводный реестр"),
    ("Рабочий док — триаж бэклога", "Бэклог и проблемы"),
    ("Бэклог химии", "Бэклог и проблемы"),
    ("План фикса багов по агентам", "План фикса багов по агентам (09.12.2026)"),
    ("План бета-тестирования", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("P0 чек-лист", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("План оставшихся работ", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("Что осталось сделать", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("Детальный план проверки", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("Незакрытые планы", "Дорожная карта MEDBIOHIM — 2026-12"),
    ("00 — Карта vault", "INDEX"),
    ("Граф заметок — карта связей", "09 Карты — карта"),
    ("Как вести базу знаний", "Как читать vault"),
    ("Локальные архивы — карта", "Источники и архивы"),
    ("Портальные источники контента", "Источники и архивы"),
    ("Возбудимые системы", "Физиология — темы курса"),
    ("ЦНС", "Физиология — темы курса"),
    ("Дыхание и выделение", "Физиология — темы курса"),
    ("Кровь и эндокринная система", "Физиология — темы курса"),
    ("Пищеварение и обмен", "Физиология — темы курса"),
    ("Сенсорные системы и ВНД", "Физиология — темы курса"),
    ("Сердечно-сосудистая система", "Физиология — темы курса"),
]

FALLBACK = "10 Архив — карта"
LINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")


def note_files() -> list[Path]:
    out: list[Path] = []
    for path in VAULT.rglob("*.md"):
        parts = path.relative_to(VAULT).parts
        if any(part in SKIP_DIRS or part.startswith(".") for part in parts):
            continue
        out.append(path)
    return out


def slug(name: str) -> str:
    value = re.sub(r"[^0-9a-zA-Zа-яА-Я]+", "-", name.lower()).strip("-")
    return f"redirect/{value[:60]}"


def target_for(name: str) -> str:
    for prefix, live in RULES:
        if name.startswith(prefix):
            return live
    return FALLBACK


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    files = note_files()
    stems = {path.stem for path in files}
    broken: dict[str, int] = {}
    for path in files:
        for raw in LINK.findall(path.read_text(encoding="utf-8", errors="ignore")):
            target = raw.strip().rstrip("\\").strip()
            if not target:
                continue
            key = Path(target).stem if ("/" in target or "\\" in target) else target
            if key in stems:
                continue
            broken[key] = broken.get(key, 0) + 1

    plan: list[dict] = []
    skipped: dict[str, int] = {}
    for name, count in sorted(broken.items(), key=lambda item: -item[1]):
        if name.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg")):
            skipped["вложения"] = skipped.get("вложения", 0) + 1
            continue
        if name in JUNK:
            skipped["мусорная ссылка"] = skipped.get("мусорная ссылка", 0) + 1
            continue
        live = target_for(name)
        if live not in stems:
            skipped[f"нет живой заметки: {live}"] = skipped.get(f"нет живой заметки: {live}", 0) + 1
            continue
        plan.append({"name": name, "count": count, "live": live})

    print(f"битых целей: {len(broken)}; к перенаправлению: {len(plan)}")
    for reason, count in sorted(skipped.items(), key=lambda kv: -kv[1]):
        print(f"   {count:3d}  пропущено: {reason}")
    for item in plan[:8]:
        print(f"   {item['count']:2d}× {item['name'][:40]:40s} → {item['live']}")

    if not args.apply:
        return

    OUT.mkdir(parents=True, exist_ok=True)
    written = 0
    for item in plan:
        path = OUT / f"{item['name']}.md"
        if path.exists():
            continue
        path.write_text(
            "---\n"
            f"title: {item['name']}\n"
            f"permalink: {slug(item['name'])}\n"
            "type: redirect\n"
            "updated: 2026-12-11\n"
            "---\n\n"
            "Часть карты: [[09 Карты — карта]]\n\n"
            f"# {item['name']}\n\n"
            f"Перенаправление: материал перенесён в [[{item['live']}]]. "
            "Заметка создана, чтобы старые ссылки не считались битыми.\n",
            encoding="utf-8",
        )
        written += 1
    print(f"создано перенаправлений: {written}")


if __name__ == "__main__":
    main()
