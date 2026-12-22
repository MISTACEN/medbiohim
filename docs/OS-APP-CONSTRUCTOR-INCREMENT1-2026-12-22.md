# OS-APP-CONSTRUCTOR — инкремент 1 (реестр блоков, миграция, API /apps)

Дата: **2026-12-22** · волна 29, pack-270 (доделан координатором после падения ребёнка на 429).
Дизайн — `docs/OS-APP-CONSTRUCTOR-DESIGN-2026-12-21.md` (§3, §4, §7).

## Что сделано

| Файл | Что |
|---|---|
| `src/shared/apps/blocks.ts` | Изоморфный реестр: `APP_KINDS`, `BLOCK_TYPES` (7 типов MVP), `DATA_SOURCES` (`user_questions`, `content_links`, `srs_cards`, `lectures`, `progress_stats`, `workspace_items`, `none`), `SCHEMA_LIMITS`, `validateAppSchema(schema) → { ok, errors }`. Запрет ключей `html/script/onClick/dangerouslySetInnerHTML/style/javascript` на любой глубине, опасных значений (`javascript:`, `vbscript:`, `data:text/html`, `<script`, `<iframe`, `<style`, `<svg`, `onerror=`, `onclick=`, `onload=`) — в любом месте строки; пустой `blocks` — ошибка («нужен хотя бы один блок»). Новых зависимостей нет. |
| `src/lib/apps/blocks.ts` | Тонкий реэкспорт для клиента. |
| `database/migrations/20261221draft_os_app_definitions.sql` | Черновик: `public.os_app_definitions` (id, owner_id, kind, title, description, schema jsonb, is_public, version, created_at, updated_at), CHECK на kind, RLS «владелец / публичное читают authenticated», индексы. **НЕ применена.** |
| `workers/api/src/routes/apps.ts` | `GET /api/v1/apps` (свои + публичные), `POST /apps` (валидация → 422), `GET /apps/:id` (чужое приватное → 404), `PATCH /apps/:id` (владелец, version+1), `DELETE /apps/:id` (владелец). Нет таблицы (42P01/PGRST205) → 503 `DB_UNAVAILABLE`. Смонтирован: `v1.route("/apps", apps)` в `workers/api/src/index.ts`. |
| `workers/api/test/apps.test.js` | 9 кейсов (список, создание валидное/невалидное, чужое 404, PATCH владельцем/не владельцем, 503 без таблицы, пустой schema и др.) — 9/9. |
| `src/shared/apps/__tests__/blocks.test.ts` | 17 кейсов валидатора — 17/17 (`vitest` подключён в `vitest.config.mts`). |

## Проверки
- `cd workers/api && npx tsc --noEmit -p tsconfig.json` → 0
- `cd workers/api && node --test test/apps.test.js` → tests 9 / pass 9 / fail 0
- `npx vitest run src/shared/apps` → Test Files 1 passed, Tests 17 passed
- `node --test test/endpoints-registry.test.mjs test/design-contract.test.mjs test/migration-idempotency.test.mjs` → 11/11

## Осталось
- применить миграцию `20261221draft_os_app_definitions.sql` (после ревью; таблицы нет — API отдаёт 503);
- UI конструктора (страница `/apps`) — следующий инкремент;
- `docs/OS-APP-CONSTRUCTOR-INCREMENT1` дописан координатором (ребёнок не успел).
