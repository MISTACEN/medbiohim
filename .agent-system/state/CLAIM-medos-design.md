# Захват области: MEDOS — дизайн/UX, аудит и визуальные инкременты

**Кто:** чат-сессия №2 (design/MEDOS-воркстрим), 2026-12-26 ~17:50 RTZ.
**Зачем:** привести текущий сайт к MEDOS (Тома V–VII + `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §7/§9), не пересекаясь с основным
агентом, который ведёт волны QA/фиксов и контент (`QA55-PAGES-COLD`, `У-022b`, auth-deadline и т.п.).

## Моя область (только эти пути, новые файлы)

- `docs/MEDOS-AUDIT-2026-12-26/**` — read-only аудит экранов/дизайн-системы/вовлечённости (Phase 0 по Тому VI/VII).
- `docs/design/**` — сверка дизайн-системы (без перегенерации `DESIGN_SYSTEM.md` в одиночку).
- Позже (отдельным шагом, по согласованию с ledger): визуальные инкременты в `src/components/**` **вне** hot-файлов
  (`src/app/globals.css`, `src/components/home/**`, `src/lib/navigation-manifest.ts`, `workers/api/**` — не трогаю,
  пока основной агент в них работает).

## Что НЕ трогаю

- `workers/api/**`, `integrations/**`, `src/components/home/**`, `src/app/globals.css`, `src/lib/navigation-manifest.ts`,
  `.agent-system/state/TASK_QUEUE.json` (его пишет координатор; о своих задачах сообщаю строкой в AGENT_LOG и этим файлом).
- SQL-миграции и прод-БД.

## Правило

Любой шаг — с доказательством (файл:строка / замер прода / тест). Никаких выводов из старых документов без сверки с `main`.
