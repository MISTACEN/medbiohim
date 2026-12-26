---
title: "ADR 0004 — Вывод legacy PHP/SpaceWeb из эксплуатации"
status: принято
date: 2026-12-06
updated: 2026-12-27
deciders: владелец MEDBIOHIM
---

# ADR 0004 — Вывод legacy PHP/SpaceWeb из эксплуатации

## Контекст

- Канонический API MEDBIOHIM — Cloudflare Worker `medbiohim-api` (Hono) за Next.js `/api/v1/*` proxy; источник истины — Supabase. Legacy PHP-бэкенд (`backend/`, SpaceWeb/FTP) и shadow Worker `medbiohim-api-shadow` оставались только как совместимостный 501-fallback (`MEDBIOHIM_UPSTREAM`) и библиотека общих JS-модулей.
- 06.12.2026 владелец решил выводить PHP и SpaceWeb из эксплуатации (повторно подтверждено 26.12.2026: «от легаси PHP мы должны были давно отказаться»).
- Аудит волны 63 (`wave63/y614-php-decom-report.md`): `backend/` 145 файлов (109 php), в прод-БД `files` нет строк `spaceweb`/`b2` (1 строка `unknown`/`deleted`), опасные `wrangler.production.toml`/`production-gateway.js` лежали в `integrations/cloudflare-api/`.

## Решение

1. Удалить `backend/` (кроме 6 `backend/tests/*.php` — политика Foreman запрещает удаление/перенос тестов; CI-джоб `backend` удалён) и неактивный FTP-деплой `deploy/deploy-backend.yml`. Данные `backend/data` перенесены в `docs/archive/legacy-php-backend-data/`.
2. Перенести общие JS-модули shadow (`ai-chat`, `question-format`, `calculators`, `planner`, `open-answer`, `supabase-auth`, `b2-download`, `knowledge/cns`) в `workers/api/src/lib/legacy-ports/`; импорты обновлены.
3. Убрать 501-fallback: middleware `MEDBIOHIM_UPSTREAM.fetch`, поле в `env.ts`, оба service binding в `workers/api/wrangler.toml`; неизвестные маршруты → 404/501 Worker'а. Удалить `integrations/cloudflare-api/{wrangler.production.toml,production-gateway.js}`.
4. Вычистить legacy CI: job `backend`, PHP duplicate-route, шаг тестов `integrations/cloudflare-api`, `deploy-cloudflare-shadow.yml`, шаг cloudflare-api в `optional-integrations-check.yml`, backend-архив в `package-archives.yml`; `scripts/predeploy-audit.mjs` без требований backend/PHP.
5. Хранилище: загрузки пишут `storage_provider="upstash_blob"` (было `b2`); CHECK `files_storage_provider_check` — `{b2,external,unknown,upstash_blob}` без `spaceweb` (применено 27.12.2026; `b2` оставлен историческим, пока существует B2-бэкенд в коде worker).

## Последствия

- `main`: backend и legacy CI удалены; Worker собирается и деплоится CI без shadow-привязки; `workers/api` тесты 1782/1782, tsc 0, `predeploy:audit` PASS, `wrangler deploy --dry-run` exit 0.
- Остаётся владельцу: отключить Workers Builds `medbiohim-api-shadow` в Cloudflare dashboard; отозвать SpaceWeb/FTP-доступы. Каталог `integrations/cloudflare-api/` (shadow-код и его тесты) сохранён как архив до отдельного решения (удаление тестов блокирует политика Foreman).
- Откат: вернуть файлы из git-истории до `0a45c622`; прод-БД изменений, требующих отката данных, нет (CHECK только сузил допустимое значение, строк `spaceweb` не было).

## Проверка

- `cd workers/api && npx tsc --noEmit -p tsconfig.json && npm test` → tsc 0, **1782/1782**; `npx wrangler deploy --dry-run` → exit 0 (27.12.2026, после переноса модулей и снятия fallback).
- `npx tsc --noEmit` (корень) → 0; `node --test test/architecture-fitness.test.mjs test/controller-budget.test.mjs` → **9/9**; `node scripts/predeploy-audit.mjs` → PASS (FAIL 0, WARN 0).
- Прод-БД: `pg_get_constraintdef` для `files_storage_provider_check` = `{b2, external, unknown, upstash_blob}`; `select count(*) from files where storage_provider='spaceweb'` → **0**; `rg 'MEDBIOHIM_UPSTREAM|medbiohim-api-shadow' workers/api` → 0.
- Не проверялось: реальный прод-деплой/смоук после снятия fallback (CI `Deploy API to Cloudflare` + smoke на обоих хостах — после пуша); отключение Workers Builds `medbiohim-api-shadow` в Cloudflare dashboard и отзыв FTP-доступов — действия владельца; удаление `integrations/cloudflare-api/**` (блокирует политика Foreman на удаление тестов).

## Ссылки

- `docs/WORKERS-TOPOLOGY.md`, `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md`
- Отчёты: `wave63/y614-php-decom-report.md`, `wave64/{f-php-code,g-backend-ci,h-storage}-report.md`
- Vault: «Волна 63 — MEDOS P0, security и вывод legacy (27.12.2026)»
