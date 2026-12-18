# Маршрутизация: живые маршруты и 18 слотов

Проверено живыми вызовами 18.12.2026 13:40 (`python3.13 tools/route_probe.py`,
`~/Documents/ai-cluster/tools/route_probe.py`; сырой результат —
`ai-cluster/routes-status-2026-12-18.json`).

## Что живо сейчас

> **18.12, 14:40:** `route_probe.py` исправлен — берёт `key_env` из `providers.<имя>` конфига
> (раньше `TOKENROUTER_API_KEY` / `TOKENHARBOR_API_KEY` — устаревшие ключи). С правильным
> ключом **tokenrouter жив**: `додекабрябезлимит` 1,6 с, `додекабрябезлимит2` 3,0 с,
> `tr1017` 3,8 с (у `trnem` — 403 insufficient balance). По рекомендации владельца
> приоритет в волнах — `додекабрябезлимит` / `додекабрябезлимит2` (безлимит до конца декабря).

| Провайдер | Маршруты (`option`) | Модель | Лимит |
|---|---|---|---|
| munito | `standard` | thinkingmachines/inkling-2-mini | 4M токенов/день на модель |
| munito | `alt` | qwen/qwen3.8-27b | 4M/день на модель |
| munito | `munito-glm` | zai-org/glm-5.3-flash | 4M/день на модель; CoT в `content` — не для строгого JSON |
| munito | `munito-ds` | deepseek-ai/deepseek-v4-flash | 4M/день на модель |
| munito | `munito-kolibri` | aleph-alpha/kolibri-1 | 4M/день на модель |
| cloudflare | `bulk`, `lite`, `cf-coder`, `cf-scout`, `cf-mistral`, `cf-llama33`, `cf-granite`, `cf-gemma-sea` | @cf/* | **общий** 10 000 neurons/день; reasoning_effort только medium/low |
| radium | `rad-hal2`, `rad-hal2p`, `rad-tycho`, `rad-hal1` | hal-2.0 / tycho-1.0 / hal-1.0 | кредит $25, платно — беречь |
| openrouter2 | `or2-flint`, `or2-flint11` | ~recursive/flint-latest:free, recursive/flint-v1.1:free | тариф :free |
| google2 | `g2-lite` | gemini-3.1-flash-lite | 20 запросов/день на ключ (500 после оплаты) — не тратить на мелочь |
| zromoonmathai | `zro-41`, `zro-ds4`, `zro-ds4z` | zro/deepseek-v4.1-flash, deepseek-v4-flash-0731 | free-план: ограничено число одновременных запросов, запускать по 1 |

## Что мертво на 18.12 (не назначать)

- `tokenharbor` / `tokenharbor2` / `tokenharbor3` (`free`, `th1-*`, `th2-*`, `th3-*`) — 429
  «Free allowance isn't available for this account».
- `tokenrouter` (`tr1017`, `trnem`, `додекабрябезлимит`, `додекабрябезлимит2`) — 401 Unauthorized.
- `coarena` (`deep`, `coa-ds`, `coa-gem`) — 503 maintenance_mode.
- `zromoonmathai spare` — 429 «The Free plan runs a limited number of requests at once»
  (живой лишь при строгом последовательном запуске).
- `or2-muse` — 404, `or2-gemma` — 429, `fast` — окно 32k < 64k (Hermes отклоняет пачку).

## Раскладка 18 слотов (стартовая партия)

Порядок слотов = порядок, в котором выдаются задачи одной волной. Провайдеры разведены,
чтобы 18 детей не бились в одну квоту.

| Слот | `option` | Кому |
|---:|---|---|
| 1 | `munito-glm` | UI/frontend-правки по готовой дизайн-системе |
| 2 | `munito-ds` | код: багфиксы, воркер, API |
| 3 | `standard` | мелкая правка 1–2 файлов, готовая инструкция |
| 4 | `alt` | рассуждение: причины в нескольких модулях, вторая кодовая дорожка |
| 5 | `munito-kolibri` | контент, документация, извлечение полей |
| 6 | `rad-hal2` | код |
| 7 | `rad-tycho` | независимое ревью / QA |
| 8 | `rad-hal1` | контент |
| 9 | `rad-hal2p` | код/UI |
| 10 | `g2-lite` | архитектура, сложный разбор (экономить: 20 RPD) |
| 11 | `or2-flint` | контент, анализ |
| 12 | `or2-flint11` | UI, контент |
| 13 | `zro-41` | сборка материалов |
| 14 | `zro-ds4` | перепись, объём текста (по 1 запросу) |
| 15 | `zro-ds4z` | перепись, объём текста (по 1 запросу) |
| 16 | `bulk` | большие списки, черновая перепись (cloudflare, общий бюджет) |
| 17 | `lite` | «прочитать и классифицировать» (cloudflare) |
| 18 | `spare` | резерв; запускать только после завершения волны, по одному |

Правила:
- **`option` всегда явно.** Без него задача уходит на `standard` и делит его квоту.
- **Тест маршрута перед большой волной:** `python3.13 tools/route_probe.py <имена>` из
  `~/Documents/ai-cluster`; коды 429/401/503 в выводе = маршрут выключен до следующей проверки.
- **429/401 за секунды** — виноват маршрут; тот же бриф перевыпускается на **другой** `option`,
  повтор на том же до сброса бесполезен. Две неудачи подряд — задачу делает координатор
  (механика: перепись, сверка списка, карта папок — за те же минуты и точнее).
- **Один провайдер — один тип работы.** `glm-*` не ставить туда, где нужен строгий JSON
  или tool-call. Google — только ответственный разбор. Radium — платно, на то, что
  действительно требует качества.
- **Квота — на модель у munito** (5 моделей = 5 отдельных 4M/день), у cloudflare бюджет один.
- **Coarena хранит промпты** — приватные тексты туда не отправлять (сейчас всё равно 503).
- `state/PROVIDER_STATUS.json` обновляется после каждой пробы и после 429.
