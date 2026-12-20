# ADMIN DESTRUCTIVE GUARD - Audit & Patch Design (2026-12-20)

## Audit
| Эндпоинт | Файл | Что делает | Текущая защита | Риск |
| :--- | :--- | :--- | :--- | :--- |
| `DELETE /admin/attestations/:subject/:slug` | `workers/api/src/routes/admin-attestations.ts` | Удаление аттестации | `requireAuth` | Высокий (удаление данных) |
| `POST /admin/account-deletion/sweep` | `workers/api/src/routes/admin-account.ts` | Очистка аккаунтов | `requireAuth` | Очень высокий (потеря пользователей) |
| `POST /admin/db/audit/:id/rollback` | `workers/api/src/routes/admin-parity/audit.ts` | Откат БД | `requireAuth` | Высокий (изменение состояния) |
| `POST /admin/schedule/rollback/:scheduleId/:targetVersion` | `workers/api/src/routes/admin-schedule/04-rollback.ts` | Откат расписания | `requireAuth` | Высокий (нарушение расписания) |
| `DELETE /admin/schedule/entries/:id` (в аудите звался POST /admin/schedule/entry-delete) | `workers/api/src/routes/admin-schedule/06-entry-delete.ts` | Удаление записи | `requireAuth` | Средний |

## Guard Design (Proposed)

### 1. Добавление переменной окружения (env.ts)
```diff
--- a/workers/api/src/env.ts
+++ b/workers/api/src/env.ts
@@ -127,6 +127,7 @@
   APP_ENV?: string;
   APP_ORIGIN?: string;
+  ALLOW_DESTRUCTIVE_ADMIN?: string;
```

### 2. Guard Функция
В `workers/api/src/lib/admin-guards.ts` (или аналогичный файл):

```typescript
export const checkDestructiveAction = (c: Context, env: Env) => {
  if (env.APP_ENV === "production" && env.ALLOW_DESTRUCTIVE_ADMIN !== "1") {
    console.warn(`[admin:guard] Blocked destructive action in production: ${c.req.method} ${c.req.path}`);
    return error(c, "DESTRUCTIVE_ACTION_BLOCKED", 403);
  }
}
```

### 3. Применение в маршрутах (Пример: admin-account.ts)
```diff
--- a/workers/api/src/routes/admin-account.ts
+++ b/workers/api/src/routes/admin-account.ts
@@ -47,6 +47,7 @@
-adminAccount.post("/account-deletion/sweep", requireAuth, async (c) => {
+adminAccount.post("/account-deletion/sweep", requireAuth, async (c) => {
+  checkDestructiveAction(c, c.env);
```

## Тест-план
1. Запрос на эндпоинт в `production` (с `APP_ENV=production` и отсутствующим/нулевым `ALLOW_DESTRUCTIVE_ADMIN`) → ожидается HTTP 403 `DESTRUCTIVE_ACTION_BLOCKED`.
2. Запрос на эндпоинт в `staging` (или с `ALLOW_DESTRUCTIVE_ADMIN=1`) → ожидается успех (стандартное поведение).
