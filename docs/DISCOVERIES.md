# Discoveries — новые находки, технологии, лимиты, уроки

Живой журнал (`track: research` + уроки эксплуатации). Сюда пишутся только проверенные
факты с датой и источником; решения — в `docs/architecture/adr/` / журнал решений, долги —
в `.agent-system/state/TASK_QUEUE.json` (`BACKLOG`/`BLOCKED`). Новую запись — сверху.

| Дата | Что нашли | Где проверили | Вывод / как используем |
|---|---|---|---|
| 2026-12-26 | **`/goal` в Hermes** — persistent goal: контракт (outcome/verification/constraints/boundaries/stop_when), отдельная модель-судья, `/goal gate add <cmd>` (гейт exit 0 обязателен до DONE), до 250 продолжений, контекст между итерациями не сбрасывается | `hermes-agent` skill / документация; в сессии — режим продолжений | для длинных интерактивных целей: `/goal draft ...` + гейты; фон — cron `2790af900651`; детали в `.agent-system/AUTONOMY.md` §5 |
| 2026-12-26 | **tokenrouter `:free` 1214-free не ест токен-квоту** (input/cache_read не считаются; за 22.12 — 556M токенов, 2330 вызовов); 2 аккаунта = до 40 детей | `MODEL_ROUTING.md`, `quota_guard.py` | основной бесплатный пул волн — `додекабрябезлимит` / `додекабрябезлимит2`; munito (4M/день на модель, cache_read считается) — ≤1–2 коротких детей/модель/день |
| 2026-12-26 | **Supabase-проект может лечь целиком (522 ~20 с и на `/auth/v1/*`, и на `/rest/v1/<таблицы>`)**, при этом `/rest/v1/` без ключа отвечает 401 0.4 с, статус-страница молчит, а GitHub Supabase Preview падает `dial tcp […]:5432 i/o timeout` | авария 04:50–05:44 UTC 26.12: login 502/45 с → GoTrue 522 → затем REST 522; восстановление 05:44 UTC | на клиентах Supabase — общий таймаут fetch (8 с для auth, `authFetch`) + маппинг 5xx/сети в **503 `AUTH_UPSTREAM`**, не в 401 «неверный пароль»; вотчер `supabase_probe.py` + cron-монитор |
| 2026-12-26 | `content-changelog` (4 недели × 6 запросов к Supabase) на холодную — до 4–8 с; CI route-smoke с таймаутом 8 с ронял Deploy Frontend | CI run на `6c164f84`, замер 0.8–3.97 с | Upstash-кэш `content-changelog:v1:<weeks>` (ex 3600, stale-while-revalidate 5 мин, пересчёт в `waitUntil`) → 250–440 мс |
| 2026-12-26 | `AbortSignal.timeout()` в Node 22 — unref-таймер: в `node --test` при малом числе параллельных файлов event loop пустеет раньше, тест падает «Promise resolution is still pending» | CI code checks / Deploy API на `f97d4e65` | в тестах вокруг unref-таймера держать ref-`setTimeout` (пример — `workers/api/test/auth-upstream-map.test.js`) |
| 2026-12-26 | **Freebuff (Codebuff) правит то же дерево и коммитит «🤖 Generated with Freebuff»** (в волне 54 — `ead5ab7a`, `642d5d0c`) | `git log` 26.12 | после чужих коммитов перепроверять полный `npm run check`: его `authFetch` потребовал `export authFetch` в 24 тест-заглушках (`f97d4e65`) |

## Как пополнять

1. Дата и факт — одной строкой; «где проверили» — команда/URL/лог.
2. Если факт меняет правила — сослаться из `.agent-system/MODEL_ROUTING.md` /
   `AUTONOMY.md` / `CYCLE_CONFIG.md` (одна строка) и в vault-заметку волны.
