#!/usr/bin/env python3
"""Проверка, какая модель/провайдер надёжно читает варианты и строку ОТВЕТ.

Бенчмарк на кропах, где правильный ответ уже установлен (сверен по тексту банка):
модель должна вернуть номер варианта из строки «ОТВЕТ: N». Считаем попадания.

    python3 tools/chem/test_vision_providers.py --crops ... --list
    python3 tools/chem/test_vision_providers.py --run
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import urllib.error
import urllib.request

ENV_PATH = r"C:/Users/MISTACEN/AppData/Local/hermes/.env"

# Кроп → правильный ответ (установлен ранее по тексту банка и совпадению вариантов)
BENCH = [
    ("full-q004-p3.png", "3"),   # 1.1 №4: пропан
    ("full-q016-p15.png", "5"),  # 1.2 №16: COH и CN
    ("full-q017-p15.png", "1"),  # 1.2 №17: OH и NH2
    ("full-q013-p14.png", "1"),  # 1.2 №13: CH3-OH
    ("full-q014-p14.png", "4"),  # 1.2 №14: CH3O-
]

PROMPT = ("Это фрагмент тестового задания по органической химии. "
          "Перечисли варианты 1)-5) и в конце строку ОТВЕТ. "
          "Ответь строго двумя строками: сначала 'ВАРИАНТЫ: <через запятую>', "
          "потом 'ОТВЕТ: <номер>'. Ничего не добавляй.")


def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    if not os.path.exists(ENV_PATH):
        return values
    for line in open(ENV_PATH, encoding="utf-8", errors="ignore"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def request(url: str, key: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={
        "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=90) as response:
        return json.loads(response.read().decode("utf-8"))


def vision_models(env: dict[str, str]) -> list[str]:
    key = env.get("OPENROUTER_API_KEY", "")
    if not key:
        return []
    req = urllib.request.Request("https://openrouter.ai/api/v1/models",
                                 headers={"Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=60) as response:
        payload = json.loads(response.read().decode("utf-8"))
    found = []
    for model in payload.get("data", []):
        identifier = model.get("id", "")
        modalities = (model.get("architecture") or {}).get("input_modalities") or []
        if "image" in modalities and identifier.endswith(":free"):
            found.append(identifier)
    return sorted(found)


def read_crop(env: dict[str, str], model: str, path: str) -> str:
    key = env.get("OPENROUTER_API_KEY", "")
    with open(path, "rb") as handle:
        encoded = base64.b64encode(handle.read()).decode("ascii")
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": PROMPT},
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{encoded}"}},
        ]}],
        "max_tokens": 400,
    }
    answer = request("https://openrouter.ai/api/v1/chat/completions", key, payload)
    return answer["choices"][0]["message"]["content"]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--crops", required=True)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--models", nargs="*", default=[])
    args = parser.parse_args()

    env = load_env()
    if args.list or not args.models:
        models = vision_models(env)
        print(f"моделей с изображениями (:free): {len(models)}")
        for model in models[:40]:
            print(" ", model)
        if args.list:
            return 0
        args.models = models[:6]

    results = {}
    for model in args.models:
        hits = 0
        detail = []
        for name, expected in BENCH:
            path = os.path.join(args.crops, name)
            if not os.path.exists(path):
                continue
            try:
                text = read_crop(env, model, path)
            except Exception as error:
                detail.append(f"{name}: ошибка {type(error).__name__}")
                continue
            match = re.search(r"ОТВЕТ\s*[:：]?\s*([1-5])", text)
            got = match.group(1) if match else "—"
            ok = got == expected
            hits += int(ok)
            detail.append(f"{name}: ждали {expected}, получили {got}")
        results[model] = hits
        print(f"\n{model}: {hits}/{len(BENCH)}")
        for line in detail:
            print("   ", line)

    best = max(results, key=results.get) if results else None
    if best:
        print(f"\nлучшая модель: {best} ({results[best]}/{len(BENCH)})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
