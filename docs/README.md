# Документация MEDBIOHIM

**Актуализировано: 10 декабря 2026 года.** Проверенный снимок GitHub `main`: `1157ab52738e2734dddbc36fd2c3d4eea0e12afc`.

## С чего начать

1. [../README.md](../README.md) — назначение проекта, рабочие хосты, быстрый старт.
2. [CURRENT-STATE-2026-12-10.md](CURRENT-STATE-2026-12-10.md) — последние изменения и границы подтверждённого состояния.
3. [MOBILE-QA-2026-12-10.md](MOBILE-QA-2026-12-10.md) — мобильные наблюдения и список проверок.
4. [../PROJECT-MAP.md](../PROJECT-MAP.md) — карта исходников и архитектуры.
5. [PHASES_STATUS.md](PHASES_STATUS.md) — указатель фаз; числовые статусы 07.12 сохранены как исторические, пока vault не сверён повторно.

## Рабочие хосты — обязательны оба

- https://medbiohim.vercel.app
- https://medbiohim.layero.app

См. [DEPLOY-LAYERO.md](DEPLOY-LAYERO.md). Это два полноценных хоста одной платформы. Каждый релиз требует независимых smoke/E2E-проверок обоих адресов.

## Технические документы и контракты

- [ARCHITECTURE.md](ARCHITECTURE.md) — архитектура приложения/API.
- [WORKERS-TOPOLOGY.md](WORKERS-TOPOLOGY.md) — топология Cloudflare Workers.
- [../API-CONTRACTS.md](../API-CONTRACTS.md) — межслойные API-контракты.
- [COOKIES-RFC-E1.md](COOKIES-RFC-E1.md) — cookie-транспорт авторизации.
- [architecture/MODULE-ARCHITECTURE.md](architecture/MODULE-ARCHITECTURE.md) — модульная архитектура.
- [architecture/adr/](architecture/adr/) — принятые архитектурные решения.
- [PORTAL-CONTENT-SOURCES.md](PORTAL-CONTENT-SOURCES.md) — источники контента порталов.
- [QA-GATES.md](QA-GATES.md) — проверки и release gates.
- [OPS-2026-12-08.md](OPS-2026-12-08.md) — smoke и резервное копирование.

## Предметные и продуктовые документы

- [DIAGNOSTICUM-ACCEPTANCE-2026-12-06.md](DIAGNOSTICUM-ACCEPTANCE-2026-12-06.md)
- [CHEM-PIPELINE-2026-12-08.md](CHEM-PIPELINE-2026-12-08.md)
- [PHYSIOLOGY-ACCEPTANCE-2026-12-06.md](PHYSIOLOGY-ACCEPTANCE-2026-12-06.md)
- [STUDY-HUB-2026-12-07.md](STUDY-HUB-2026-12-07.md)
- [TELEGRAM-SERVERLESS-2026-12-07.md](TELEGRAM-SERVERLESS-2026-12-07.md)
- [HISTORY.md](HISTORY.md) — хронология работ.

## Правила достоверности

- Датированные QA/audit/status-файлы — снимки на дату, не гарантия текущего состояния.
- Commit не доказывает production deploy.
- SQL в репозитории не доказывает, что миграция применена.
- OCR не доказывает правильность эталона; сохранять происхождение и проверять по источнику.
- Не помечать баг закрытым без воспроизведения и retest на обоих хостах.

## Инструкции ИИ-агентов

- [../AGENTS.md](../AGENTS.md)
- [../AGENT-ARCHITECTURE.md](../AGENT-ARCHITECTURE.md)
- [../AGENT-OWNERSHIP.md](../AGENT-OWNERSHIP.md)
- [../AGENT-TASK-PROTOCOL.md](../AGENT-TASK-PROTOCOL.md)
