#!/usr/bin/env python3
"""Чтение страницы целиком (или её полос) через Gemini прямым API.

Зачем: резать таблицу ответов на отдельные строки бесполезно — геометрия снимка
кривая, полоса «плывёт» и захватывает соседнюю колонку. Модель видит страницу
как изображение и сама выстраивает соответствие «номер ↔ ответ».

Скрипт держит два ключа, повторяет запрос при 503/429 и может делить страницу
на N широких полос с перекрытием (если страница слишком крупная для одного запроса).

    python3 tools/chem/read_page_with_vision.py --image page.png --out read.txt --bands 2
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import time
import urllib.error
import urllib.request

from PIL import Image

ENV_PATH = r"C:/Users/MISTACEN/AppData/Local/hermes/.env"
MODEL = "gemini-2.5-flash"

PROMPT = (
    "Это страница методички по органической химии с таблицами ответов к тестовым заданиям. "
    "На странице может быть несколько тем, у каждой своя таблица «№ п/п | ответ». "
    "Перечисли ВСЕ читаемые строки в формате «тема | номер | ответ», по одной на строку. "
    "Ответы обычно короткие: буквы А, Б, В, Г, Д, цифры 1–5 или одно-два слова. "
    "Если строка не читается — пропусти её, не придумывай. "
    "Не продолжай нумерацию «по смыслу»: только то, что видно."
)


def load_keys() -> list[str]:
    values = {}
    if os.path.exists(ENV_PATH):
        for line in open(ENV_PATH, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    return [key for key in (values.get("GOOGLE_API_KEY"), values.get("GOOGLE_API_KEY_2")) if key]


def ask(image_path: str, keys: list[str], timeout: int = 240) -> str:
    encoded = base64.b64encode(open(image_path, "rb").read()).decode("ascii")
    payload = {
        "contents": [{"parts": [{"text": PROMPT},
                                {"inline_data": {"mime_type": "image/png", "data": encoded}}]}],
        "generationConfig": {"maxOutputTokens": 4000, "temperature": 0},
    }
    last_error = "нет ключей"
    for attempt in range(6):
        key = keys[attempt % len(keys)]
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={key}"
        request = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"),
                                         headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
            return "".join(part.get("text", "") for part in data["candidates"][0]["content"]["parts"])
        except urllib.error.HTTPError as error:
            last_error = f"HTTP {error.code}"
            time.sleep(5 + attempt * 5)
        except Exception as error:                      # таймауты и обрывы
            last_error = type(error).__name__
            time.sleep(5 + attempt * 5)
    raise RuntimeError(last_error)


def bands(image_path: str, count: int, out_dir: str, overlap: float = 0.04) -> list[str]:
    """Режет страницу на широкие горизонтальные полосы с перекрытием."""
    image = Image.open(image_path)
    height = image.height
    step = height // count
    paths = []
    for index in range(count):
        top = max(0, index * step - int(height * overlap))
        bottom = min(height, (index + 1) * step + int(height * overlap))
        crop = image.crop((0, top, image.width, bottom))
        path = os.path.join(out_dir, f"band{index + 1}.png")
        crop.save(path)
        paths.append(path)
    return paths


def main() -> int:
    parser = argparse.ArgumentParser(description="Чтение страницы целиком")
    parser.add_argument("--image", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--bands", type=int, default=1)
    args = parser.parse_args()

    keys = load_keys()
    if not keys:
        raise SystemExit("не нашёл GOOGLE_API_KEY в .env")
    out_dir = os.path.dirname(os.path.abspath(args.out))
    os.makedirs(out_dir, exist_ok=True)

    images = [args.image] if args.bands <= 1 else bands(args.image, args.bands, out_dir)
    chunks = []
    for index, path in enumerate(images, start=1):
        started = time.time()
        text = ask(path, keys)
        print(f"полоса {index}/{len(images)}: {len(text)} символов за {time.time() - started:.0f} c")
        chunks.append(f"### полоса {index}\n{text}")
    open(args.out, "w", encoding="utf-8").write("\n\n".join(chunks))
    print("сохранено:", args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
