# Карта проекта MEDBIOHIM — где что лежит

**Обновлена:** 2026-12-10. **Проверенный HEAD:** `1157ab52738e2734dddbc36fd2c3d4eea0e12afc` (main).

MEDBIOHIM — личный некоммерческий студенческий проект «от студентов для студентов», не официальный сайт университета. Основной сценарий — самостоятельная подготовка. Учебный процесс не зависит от преподавательского кабинета.

## Обязательные хосты

- https://medbiohim.vercel.app
- https://medbiohim.layero.app

Оба адреса должны быть полноценными, актуальными и независимо проверяться после обновлений. Layero не является необязательным зеркалом. Статус реального деплоя каждого адреса подтверждается только live smoke/E2E, не наличием кода/документации.

## Архитектура

```text
Browser / PWA
  src/app/<domain>/                 → page.tsx (тонкая точка входа)
  src/components/<domain>/          → UI, hooks, view-models
  src/modules/subjects/             → реестр предметных подмодулей
  src/lib/api/<domain>.ts           → API-клиент
  src/lib/endpoints.ts              → единое место путей /api/v1/*
       ↓ same-origin
  src/app/api/v1/[...path]/route.ts → Next.js proxy
       ↓
  workers/api/src/index.ts          → Hono Worker medbiohim-api
    routes/<domain>.ts              → barrel
    routes/<domain>/                → 01-*.ts, shared.ts, types.ts
    lib/                             → auth, permissions, cache, timing
    middleware/                      → auth, CORS, security
    jobs/                            → фоновые задачи
       ↓
  Supabase                           → БД, Auth, RLS (источник истины)
  Upstash Redis                      → кэш / ephemeral state
  object storage                     → файлы и медиа
```

Дополнительные контуры:
- `medbiohim-api-shadow` — выведен из эксплуатации (ADR 0004), 501-fallback снят, не основной API.
- `medbiohim-telegram` — отдельный Worker Telegram-бота.
- Layero — второй полноценный Next.js-хост.
- PHP/SpaceWeb и `integrations/cloudflare-api/` — legacy, не production API.

## Где искать

| Область | Основные пути |
|---|---|
| Страницы | `src/app/` |
| UI и логика страниц | `src/components/` |
| API-клиенты | `src/lib/api/` |
| Общие endpoint paths | `src/lib/endpoints.ts` |
| Next.js API proxy | `src/app/api/v1/[...path]/route.ts` |
| Cloudflare Worker | `workers/api/src/` |
| Worker routes | `workers/api/src/routes/` |
| Worker tests | `workers/api/test/` |
| DB migration journal | `database/migrations/` |
| Supabase config/frozen legacy migrations | `supabase/` |
| Content JSON and indexes | `public/content/` |
| Content processing scripts | `scripts/` |
| Unit/integration tests | `test/`, `src/**/__tests__/` |
| Browser E2E | `e2e/`, `playwright.config.ts` |
| Architecture docs | `docs/architecture/` |
| QA, audits, content provenance | `docs/` |

## Архитектурные правила

### Новая страница
```text
src/app/<domain>/page.tsx       → тонкая точка входа
src/components/<domain>/        → компоненты, hook, model
src/lib/api/<domain>.ts         → вызовы API
```

### Новый маршрут API
```text
workers/api/src/routes/<domain>.ts  → barrel
workers/api/src/routes/<domain>/    → 01-*.ts, shared.ts, types.ts
```
Каждый маршрут должен иметь серверную проверку доступа. Скрытие кнопки на frontend не является защитой.

### Новый подмодуль предмета
```bash
node scripts/new-module.mjs <slug> --title "Название" --subject <subject_slug> --tab key:Заголовок
```
Реестр: `src/modules/subjects/registry.json`; доступ к нему — через установленный barrel.

### Кэш
Политика — `workers/api/src/lib/cache.ts`; Redis не является источником истины. Изменения данных должны учитывать инвалидацию соответствующего кэша.

## Текущие технические ориентиры

- API envelope: `{ok:true,data,requestId}` или `{ok:false,error:{code,message},requestId}`.
- Основной API Worker: `medbiohim-api`.
- RLS и серверная авторизация обязательны.
- Источник истины по данным — Supabase; Redis — кэш/временное состояние.
- История миграций: `database/migrations/` и `database/SUPABASE_SYNC.md`; наличие SQL-файла не доказывает применение миграции.
- Два хоста должны использовать совместимые публичные настройки и один согласованный backend; секреты Worker не копировать во frontend.
- Тесты и build должны запускаться по реальным scripts из `package.json`.

## Последние изменения

См. [снимок 10.12.2026](docs/CURRENT-STATE-2026-12-10.md). Среди последних работ:
- мобильная sticky-панель теста и проверка ответа по одному вопросу;
- self-mark для вопросов без вариантов/эталона;
- видимые интервалы polling и снижение фоновой активности PWA;
- исправление чистого checkout Study Hub;
- аудит химических ключей и отказ от ненадёжного OCR метода.

## Связанные документы

- [README.md](README.md)
- [ROADMAP.md](ROADMAP.md) — исторический план-снимок и навигация.
- [docs/PHASES_STATUS.md](docs/PHASES_STATUS.md) — статусы фаз/известные остатки.
- [PROJECT-STRUCTURE.md](PROJECT-STRUCTURE.md) — структура директорий.
- [API-CONTRACTS.md](API-CONTRACTS.md) — API контракты.
- [AGENTS.md](AGENTS.md) — правила работы.
- [docs/DEPLOY-LAYERO.md](docs/DEPLOY-LAYERO.md) — второй обязательный хост.
- [docs/MOBILE-QA-2026-12-10.md](docs/MOBILE-QA-2026-12-10.md) — мобильные проблемы.
