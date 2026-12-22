#!/usr/bin/env python3.13
"""quota_guard.py — учёт бесплатных квот провайдеров перед волной детей.

Зачем: бесплатные тарифы считают в квоту ВСЕ токены, включая cache_read
(проверено 22.12: munito 1214 — 4,0M cache_read + 0,09M output = упёрлись в 4M/день).
Один ребёнок с длинным tool-циклом пишет 0,5–2M cache_read, поэтому волна из 20
детей выбивает все модели munito за 1–2 часа. tokenrouter free (option
`додекабрябезлимит`) токен-квоту НЕ считает (за сутки 522M cache_read прошло) —
он и должен быть основной рабочей лошадью, а munito/cloudflare — добавкой.

Что делает:
  * читает state.db профиля Hermes (session_model_usage за сегодня по местной дате);
  * считает расход по (провайдер, модель) раздельно для local/cron/subagent;
  * сравнивает с лимитами и оценивает, сколько ещё детей влезет (по средней
    стоимости ребёнка на этой модели сегодня);
  * печатает таблицу и краткую рекомендацию `--brief`, или JSON `--json`.

Запуск:
  python3.13 .agent-system/tools/quota_guard.py            # полная таблица
  python3.13 .agent-system/tools/quota_guard.py --brief    # коротко для волны
  python3.13 .agent-system/tools/quota_guard.py --json     # машинный вывод
  python3.13 .agent-system/tools/quota_guard.py --profile-dir C:/.../profiles/medbiochim
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sqlite3
import sys
import time
from pathlib import Path

try:
    import yaml
except Exception:  # pragma: no cover
    yaml = None

DEFAULT_PROFILE = Path(os.environ.get("LOCALAPPDATA", "")) / "hermes" / "profiles" / "medbiochim"

# Лимиты бесплатных тарифов (проверено вживую 21–22.12; править при изменении тарифа).
# kind: tokens — сумма input+output+cache_read; requests — вызовов в день; none — токен-квоты нет.
CAPS = {
    "munito": {"kind": "tokens", "limit": 4_000_000, "per": "model",
               "note": "4M/день на модель, cache_read считается"},
    "cloudflare": {"kind": "neurons", "limit": 10_000, "per": "account",
                   "note": "10k neurons/день на аккаунт, общий на все @cf-модели"},
    "tokenrouter": {"kind": "none",
                    "note": "токен-квоты нет; лимит — concurrency + cache-only admission (429 транзиентны)"},
    "tokenrouter2": {"kind": "none",
                     "note": "2-й аккаунт tokenrouter (свой ключ), тот же 1214-free, без токен-квоты"},
    "tokenharbor": {"kind": "hourly", "note": "free allowance почасовой, не суточный"},
    "openrouter2": {"kind": "requests", "limit": 50, "per": "account",
                    "note": "free-models-per-day на аккаунт"},
    "google2": {"kind": "requests", "limit": 20, "per": "key", "note": "20 RPD на ключ (500 после оплаты)"},
    "zromoonmathai": {"kind": "none", "dead": True, "note": "22.12 403 Forbidden"},
    "coarena": {"kind": "none", "dead": True, "note": "22.12 503 maintenance"},
    "radium": {"kind": "credit", "note": "кредит $25 — платно, беречь"},
}


def local_midnight_ts() -> float:
    now = dt.datetime.now()
    return time.mktime(now.replace(hour=0, minute=0, second=0, microsecond=0).timetuple())


def load_provider_names(profile_dir: Path) -> dict[str, str]:
    """base_url -> имя провайдера (billing_provider бывает 'custom' при model.default)."""
    cfg = profile_dir / "config.yaml"
    if not (yaml and cfg.is_file()):
        return {}
    try:
        d = yaml.safe_load(cfg.read_text(encoding="utf-8")) or {}
    except Exception:
        return {}
    out = {}
    for name, p in (d.get("providers") or {}).items():
        if isinstance(p, dict) and p.get("base_url"):
            out.setdefault(str(p["base_url"]).rstrip("/"), name)
    return out


def load_options(profile_dir: Path) -> list[dict]:
    """option'ы делегирования из config.yaml профиля: name -> provider, model."""
    cfg = profile_dir / "config.yaml"
    if not (yaml and cfg.is_file()):
        return []
    try:
        d = yaml.safe_load(cfg.read_text(encoding="utf-8"))
    except Exception:
        return []
    opts = (((d or {}).get("delegation") or {}).get("backends") or {}).get("model_map", {}).get("options") or []
    out = []
    for o in opts:
        if isinstance(o, dict) and o.get("name"):
            out.append({"option": o["name"], "provider": o.get("provider"), "model": o.get("model")})
    return out


def read_usage(profile_dir: Path) -> dict:
    db = profile_dir / "state.db"
    if not db.is_file():
        raise SystemExit(f"нет {db}")
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    t0 = local_midnight_ts()
    rows = con.execute(
        """
        select coalesce(nullif(u.billing_provider,''), '?') as provider,
               coalesce(u.billing_base_url,'') as base_url,
               u.model as model,
               coalesce(s.source,'?') as source,
               sum(u.api_call_count) as calls,
               sum(u.input_tokens) as inp,
               sum(u.output_tokens) as outp,
               sum(u.cache_read_tokens) as cache,
               count(distinct u.session_id) as sessions
        from session_model_usage u left join sessions s on s.id = u.session_id
        where u.last_seen >= ?
        group by provider, u.model, source
        """,
        (t0,),
    ).fetchall()
    con.close()
    by_url = load_provider_names(profile_dir)
    agg: dict[tuple[str, str], dict] = {}
    for r in rows:
        prov = r["provider"]
        if prov in ("?", "", "custom"):
            prov = by_url.get(str(r["base_url"]).rstrip("/"), prov)
        key = (prov, str(r["model"] or "?"))
        a = agg.setdefault(key, {"provider": key[0], "model": key[1], "calls": 0, "in": 0,
                                 "out": 0, "cache": 0, "sessions": 0, "sources": {}})
        a["calls"] += r["calls"] or 0
        a["in"] += r["inp"] or 0
        a["out"] += r["outp"] or 0
        a["cache"] += r["cache"] or 0
        a["sessions"] += r["sessions"] or 0
        a["sources"][r["source"]] = {
            "sessions": r["sessions"] or 0,
            "tokens": (r["inp"] or 0) + (r["outp"] or 0) + (r["cache"] or 0),
        }
    return agg


def cap_of(provider: str):
    c = CAPS.get(provider)
    if not c:
        return None
    if c["kind"] == "tokens" and c.get("per") == "model":
        return c["limit"]
    return None


def analyze(profile_dir: Path) -> dict:
    usage = read_usage(profile_dir)
    options = load_options(profile_dir)
    models = []
    for (prov, model), a in usage.items():
        tokens = a["in"] + a["out"] + a["cache"]
        cap = cap_of(prov)
        subs = a["sources"].get("subagent")
        avg_child = (subs["tokens"] / subs["sessions"]) if subs and subs["sessions"] else None
        item = {
            "provider": prov, "model": model, "calls": a["calls"], "tokens": tokens,
            "in": a["in"], "out": a["out"], "cache": a["cache"], "cap": cap,
            "avg_child": round(avg_child) if avg_child else None,
            "note": (CAPS.get(prov) or {}).get("note", ""),
            "options": [o["option"] for o in options if o["provider"] == prov and o["model"] == model],
        }
        if cap:
            est = avg_child or 500_000
            item["left"] = max(0, cap - tokens)
            item["children_left"] = int(item["left"] // est)
            item["verdict"] = "EXHAUSTED" if item["left"] <= 0 else ("LOW" if item["left"] < est else "OK")
        elif (CAPS.get(prov) or {}).get("dead"):
            item["verdict"] = "DEAD"
        elif (CAPS.get(prov) or {}).get("kind") == "none":
            item["verdict"] = "UNLIMITED"
        else:
            item["verdict"] = "N/A"
        models.append(item)
    order = {"EXHAUSTED": 0, "LOW": 1, "OK": 2, "DEAD": 3, "UNLIMITED": 4, "N/A": 5}
    models.sort(key=lambda x: (order.get(x["verdict"], 9), -(x["tokens"])))
    return {"date": dt.date.today().isoformat(), "profile": str(profile_dir),
            "options_total": len(options), "models": models}


def fmt(n) -> str:
    if n is None:
        return "—"
    if n >= 1_000_000:
        return f"{n/1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n/1_000:.0f}k"
    return str(n)


def print_table(data: dict) -> None:
    print(f"Квоты на {data['date']} (профиль: {data['profile']})")
    print(f"{'провайдер':14} {'модель':42} {'токены':>8} {'кеш':>8} {'квота':>8} {'ост.':>7} {'реб/ср':>7} {'детей':>6}  вердикт")
    for m in data["models"]:
        cap = fmt(m["cap"]) if m["cap"] else "—"
        left = fmt(m.get("left")) if m.get("left") is not None else "—"
        print(f"{m['provider'][:14]:14} {m['model'][:42]:42} {fmt(m['tokens']):>8} {fmt(m['cache']):>8} {cap:>8} {left:>7} {fmt(m['avg_child']):>7} {str(m.get('children_left','—')):>6}  {m['verdict']}")
    print("\nОпции этих моделей:")
    for m in data["models"]:
        if m["options"]:
            print(f"  {m['provider']}/{m['model']}: {', '.join(m['options'])}")
    print("\nБез токен-квоты (главная лошадь волн): tokenrouter deepseek/deepseek-v4.1-flash-1214-free — option `додекабрябезлимит`")


def print_brief(data: dict) -> None:
    print(f"Квоты {data['date']}:")
    for m in data["models"]:
        if m["provider"] == "tokenrouter" or m["verdict"] in ("UNLIMITED", "N/A"):
            continue
        line = f"  {m['provider']}/{m['model']}: {fmt(m['tokens'])}"
        if m.get("cap"):
            line += f" / {fmt(m['cap'])} → {m['verdict']}, детей ещё {m.get('children_left','—')}"
        else:
            line += f" ({m['verdict']})"
        print(line)
    print("  tokenrouter/1214-free: без токен-квоты → option `додекабрябезлимит` (аккаунт 1)")
    print("  tokenrouter2/1214-free: без токен-квоты → option `додекабрябезлимит2` (аккаунт 2, свой ключ)")
    print("  вдвоём: до 40 детей одновременно (20 на аккаунт), чередовать option 1/2")
    print("  правило: munito-модель — максимум 1–2 ребёнка/день и только короткие задачи; длинные циклы — на tokenrouter")


def main() -> int:
    ap = argparse.ArgumentParser(description="Учёт бесплатных квот провайдеров Hermes")
    ap.add_argument("--profile-dir", default=str(DEFAULT_PROFILE))
    ap.add_argument("--json", action="store_true", help="машинный вывод")
    ap.add_argument("--brief", action="store_true", help="коротко для волны")
    a = ap.parse_args()
    data = analyze(Path(a.profile_dir))
    if a.json:
        print(json.dumps(data, ensure_ascii=False, indent=1))
    elif a.brief:
        print_brief(data)
    else:
        print_table(data)
    return 0


if __name__ == "__main__":
    sys.exit(main())
