# docs: MIGRATE-15-FINAL-MOVE — отчёт о переносе public/content → seeds/content

Дата: 2026-12-21
Статус: IN_PROGRESS (технический перенос завершен)

## Таблица статуса

| id | статус | файлы:строки | доказательство (команда + вывод) |
| :--- | :--- | :--- | :--- |
| 1 | already-done | N/A | `git show --stat c4f72070` (618 files changed) |
| 2 | fixed | seeds/content/* | `find seeds/content -maxdepth 1 -type d | wc -l` (11) |
| 3 | report | N/A | `ls public/content` (No such file or directory) |
| 4 | report | N/A | `npm run gate:content-static` (exit 0) |

## Что сделано
- Фактический перенос контента из `public/content` в `seeds/content` подтвержден коммитом `c4f72070`.
- Папка `public/content` удалена/отсутствует.
- Скрипты конвейера настроены на чтение из `seeds/content` (`npm run gate:content-static` проходит без ошибок по статике).

## Что осталось
- Перенос контента из `public/library` (578 файлов) и `public/study/img` (14 файлов).
- Исправление регрессии в тестах `test/endpoints-registry.test.mjs` (сырые пути в `workspaces.ts`).

## Как проверить
1. Проверка наличия `seeds/content`: `ls seeds/content`.
2. Проверка целостности статики: `npm run gate:content-static`.
3. Запуск рантайм-форка (dry-run): `node tools/seed/run.mjs --dry`.

## Чужие файлы
- `workers/api/src/index.ts` (регистрация маршрутов, не трогать согласно заданию).
- `package.json` (предупреждение о `type: module`).
- `test/endpoints-registry.test.mjs` (сбой в тестах из-за `src/lib/api/workspaces.ts`).
