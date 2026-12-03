# -*- coding: utf-8 -*-
"""Read a page image (or crop) through Gemini/OpenRouter vision and save the text.

Usage: python tools/chem/read_page.py <image> <out.txt> [--prompt "..."]
Keeps API keys in .env.local, never prints them.
"""
import base64
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
env = {}
for line in io.open(REPO / ".env.local", encoding="utf-8").read().splitlines():
    m = re.match(r"^([A-Z0-9_]+)=(.*)$", line.strip())
    if m:
        env[m.group(1)] = m.group(2)

KEY = env.get("GEMINI_API_KEY")
OR_KEY = env.get("OPENROUTER_API_KEY")
MODEL = env.get("GEMINI_MODEL", "gemini-2.0-flash")
# gemini-2.0-flash (GEMINI_MODEL в .env.local) уже отключён на стороне API,
# а thinkingConfig flash-lite-модели не принимают (HTTP 400).
MODELS = list(dict.fromkeys(["gemini-3.5-flash-lite", "gemini-3.1-flash-lite",
                             "gemini-flash-lite-latest"]))


def gemini(img_b64):
    body = json.dumps({
        "contents": [{"parts": [
            {"text": PROMPT},
            {"inline_data": {"mime_type": "image/jpeg", "data": img_b64}},
        ]}],
        "generationConfig": {"temperature": 0, "maxOutputTokens": 8192},
    }).encode()
    last = None
    for model in MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={KEY}"
        for attempt in range(3):
            req = urllib.request.Request(url, data=body,
                                         headers={"Content-Type": "application/json"}, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    data = json.load(r)
                parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    return text
                break
            except urllib.error.HTTPError as e:
                last = e
                if e.code in (400, 404):
                    print(f"  {model}: HTTP {e.code} -> next model", flush=True)
                    break
                print(f"  retry {attempt+1}: {e}", flush=True)
                time.sleep(5 * (attempt + 1))
            except Exception as e:  # noqa: BLE001
                last = e
                print(f"  retry {attempt+1}: {e}", flush=True)
                time.sleep(5 * (attempt + 1))
    print("  gemini failed:", last, flush=True)
    return None


def openrouter(img_b64):
    if not OR_KEY:
        return None
    model = env.get("OPENROUTER_VISION_MODEL", "google/gemini-2.5-flash")
    body = json.dumps({
        "model": model,
        "max_tokens": 8192,
        "temperature": 0,
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": PROMPT},
            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{img_b64}"}},
        ]}],
    }).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions",
                                         data=body,
                                         headers={"Content-Type": "application/json",
                                                  "Authorization": f"Bearer {OR_KEY}"},
                                         method="POST")
            with urllib.request.urlopen(req, timeout=180) as r:
                data = json.load(r)
            return (data.get("choices", [{}])[0].get("message", {}) or {}).get("content", "").strip()
        except Exception as e:  # noqa: BLE001
            print(f"  openrouter retry {attempt+1}: {e}", flush=True)
            time.sleep(5 * (attempt + 1))
    return None


PROMPT = (
    "Это скан страницы учебной методички по органической химии (ДВГМУ), на русском, "
    "качество посредственное. Распознай текст МАКСИМАЛЬНО ТОЧНО, сохраняя структуру: "
    "номера заданий, заголовки колонок, строки вида «1) …», «1. …», «А. …», «Б. …», "
    "а также таблицы. Если на странице таблица ОТВЕТОВ (эталонов), выпиши её целиком "
    "построчно в виде «номер=значение». Структурные формулы описывай кратко в квадратных "
    "скобках: [структура: ...]. Ничего не выдумывай; нечитаемое помечай [неразборчиво]. "
    "Без комментариев."
)


def main():
    global PROMPT
    img = Path(sys.argv[1])
    out = Path(sys.argv[2])
    if "--prompt" in sys.argv:
        PROMPT = sys.argv[sys.argv.index("--prompt") + 1]
    b64 = base64.b64encode(img.read_bytes()).decode()
    print(f"== {img.name} ({len(b64)//1024} KB b64)", flush=True)
    text = gemini(b64) or openrouter(b64) or "[OCR FAILED]"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8", newline="\n")
    print(text[:4000], flush=True)
    print(f"--> {out}", flush=True)


if __name__ == "__main__":
    main()
