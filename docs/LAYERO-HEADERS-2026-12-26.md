# QA54-LAYERO-HEADERS — проверка заголовков Layero (26.12.2026)

## Проверенные заголовки

Запрос: `GET /api/v1/health`.

### Vercel

- `X-Medbiohim-Build: ae369e32d18f1c8749316dc5c3edb76a1c33fda6`
- `X-Robots-Tag`: нет

### Layero

- `x-medbiohim-build: local`
- `X-Robots-Tag: noindex, nofollow`
- `Server: nginx`

## Вывод

1. На Layero `x-medbiohim-build` равен `local`, потому что на платформе нет `VERCEL_GIT_COMMIT_SHA`. Приложение использует `MEDBIOHIM_BUILD` как запасной источник SHA. Без него нельзя сверить версию Layero с Vercel.
2. Заголовок `X-Robots-Tag: noindex, nofollow` выставляет платформа/настройки Layero. В коде приложения он не задаётся: `next.config.ts` его не добавляет, `src/app/robots.ts` управляет только `/robots.txt`.

## Что нужно поменять владельцу

1. В настройках проекта Layero задать переменную окружения `MEDBIOHIM_BUILD` равной SHA деплоя (например, `ae369e32d18f1c8749316dc5c3edb76a1c33fda6`) и пересобрать/перезапустить приложение.
2. Принять решение по индексации Layero:
   - если `medbiohim.layero.app` должен индексироваться — включить индексацию в панели Layero, чтобы убрать `X-Robots-Tag: noindex, nofollow`;
   - если Layero должен оставаться неиндексируемым — оставить заголовок как есть.
3. После изменений проверить оба хоста:
   - `curl -sI https://medbiohim.vercel.app/api/v1/health`
   - `curl -sI https://medbiohim.layero.app/api/v1/health`
   - `node tools/ops/smoke.mjs --base=https://medbiohim.vercel.app`
   - `node tools/ops/smoke.mjs --base=https://medbiohim.layero.app`

## Что код менять не нужно

- Код приложения не должен пытаться выставлять `X-Robots-Tag` или подменять build SHA. Это настройки/переменные платформы.
- `MEDBIOHIM_BUILD` уже поддерживается кодом как запасной источник build-идентификатора.

## Связанные задачи

- `QA54-LAYERO-HEADERS` (BLOCKED: решение владельца по noindex).
- `QA55-LAYERO-SYNC` (BLOCKED: Layero отстаёт по build-заголовку и h1).