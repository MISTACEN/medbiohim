# QA Accounts Cleanup – 2026-12-20

## Что делает скрипт `scripts/qa-accounts-cleanup.mjs`

- **Dry‑run (по умолчанию)** – выводит план удаления тестовых (QA/e2e) учёток из базы Supabase.
- Перечисляет каждую учётку (email, id) и количество связанных записей в таблицах:
  `group_memberships`, `user_roles`, `activity_events`, `test_attempts`, `homework_submissions`,
  `tests`, `homeworks`, `diagnosticum_attempts`, `ai_conversations`.
- Генерирует JSON‑отчёт в stdout (удобно для дальнейшего парсинга).

- **Apply‑mode** (включается только при `--apply --confirm=DELETE-QA-ACCOUNTS`):
  1. Делает резервную копию всех найденных строк в `data/qa-cleanup-backup.json`.
  2. Внутри единой транзакции удаляет записи из `public.users` (каскадные зависимости
     удаляют связанные строки, где настроено `ON DELETE CASCADE`).
  3. Выводит напоминание, что удаление строк из `auth.users` должно происходить через
     Supabase Admin API – скрипт **не** делает это автоматически (требует сервис‑роля).
  4. При ошибке откатывает транзакцию и сохраняет резервную копию.

## Что **НЕ** делает скрипт

- Не трогает файлы `package.json`, `database/migrations/*` и любые другие части кода.
- Не выполняет `git checkout/reset/clean/stash` и не делает коммиты.
- Не запускает `--apply` без явного подтверждения `--confirm=DELETE-QA-ACCOUNTS`.
- Не меняет конфигурацию Supabase, не меняет роли в `auth.users` напрямую.
- Не удаляет тестовые данные, которые находятся **вне** перечисленных таблиц.

## Как запускать

```bash
# План (dry‑run) – безопасно, только чтение
node scripts/qa-accounts-cleanup.mjs

# Полное удаление (только после двойного подтверждения)
node scripts/qa-accounts-cleanup.mjs --apply --confirm=DELETE-QA-ACCOUNTS
```

Скрипт читает строку подключения `DB_URL` из `.env.local`. Файл **не выводится** в консоль
и не попадает в отчёт.

## Требования

- Node.js ≥ 18 (для `import`‑синтаксиса).
- Пакет `pg` уже присутствует в проекте (используется другими скриптами).
- Доступ к базе Supabase с ролью `service_role` (только для `auth.users`‑удаления).

## Проверка результата

После выполнения в режиме `--apply` проверьте:

- `git status --short` – не должно появиться новых изменений (скрипт не меняет репозиторий).
- В базе: отсутствие записей `public.users` с `id` из списка QA‑учёток.
- В Supabase UI → **Authentication → Users** – отсутствие тех же email‑ов.
- Отсутствие следов в связанных таблицах (количества `0`).

При необходимости восстановить данные используйте файл `data/qa-cleanup-backup.json`.
