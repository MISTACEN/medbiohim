# Деплой воркера `medbiohim-api` — чек-лист (07.12.2026, обновлён 08.12)

> **08.12: деплой не заблокирован — воркер деплоит CI.**
> `.github/workflows/deploy-medbiohim-api.yml` запускается на каждый push в `main`, если менялись
> `workers/api/**` или `integrations/cloudflare-api/src/**`. Последний успешный запуск —
> `Deploy MEDBIOHIM API to Cloudflare` на `7508e71` (success). Живая проверка: маршрут,
> добавленный 07.12 (`8e87d467`), отвечает `200` — `GET /api/v1/diagnosticum/captions/<key>/points`.
> `wrangler login` нужен только для **ручного/аварийного** деплоя, когда CI недоступен.

Состояние: **код собран, деплой идёт автоматически при push в `main`.**
Проверка 07.12: `wrangler deploy --dry-run` проходит, `Total Upload: 7729.55 KiB / gzip: 1427.59 KiB`,
привязки читаются из `workers/api/wrangler.toml` (`TELEGRAM_BOT`, `AI`, vars `APP_ENV`, `CORS_ORIGINS`, `TELEGRAM_*`).

`wrangler whoami` → `Not logged in` / `Failed to fetch auth token`. Ни `CLOUDFLARE_API_TOKEN` в окружении,
ни сохранённого `~/.wrangler` нет — поэтому ручной путь закрыт, но он и не нужен.

## Что включится в проде после деплоя

| Возможность | Где ждёт | Без деплоя |
|---|---|---|
| Гейт эталона (ответ не уходит клиенту) | `workers/api/src/routes/tests/*`, `Ф2-04` | в проде работает старая логика |
| Признак аватара `has_uploaded_avatar` | `/auth/me` (`B-249`) | поле не отдаётся |
| `POST /activity/open` — отметка открытия журнала | `B-258`, `Ф6-08` | страница не отмечает открытие |
| Серверные попытки коллоквиума | `colloquium/attempts`, `Ф5-01` | попытки только в localStorage |
| Рисунки коллоквиума с RLS | `colloquium/drawings`, `Ф5-05` | схемы не сохраняются на сервере |
| Проверка `match` (соответствие) | `lib/match-grading.ts`, `Ф4-02` | вердикты не считаются |
| Публикация тестов по capability | `teacher/tests.ts`, `B-266` | модератор может публиковать |
| Роль при выдаче предметов | `teacher/core.ts`, `B-265` | можно назначить не-преподавателю |
| Подтверждение работ преподавателем | `routes/submissions.ts`, `B-262/263` | преподавателю 403 |
| Админский инструмент SRS-фото | `srs/07-admin-images.ts`, `Ф3-03` | нет маршрута `GET /srs/admin/images` |
| Черновики ДЗ из Telegram | `routes/telegram/*`, `Ф6-05` | нет цикла подтверждения |

## Порядок

1. **Авторизация** (делает владелец, в браузере):
   ```bash
   cd workers/api
   npx wrangler login
   npx wrangler whoami          # должен показать аккаунт и аккаунт-id
   ```
   Альтернатива без браузера — токен с правом `Workers Scripts:Edit`:
   `CLOUDFLARE_API_TOKEN=... npx wrangler deploy`.

2. **Миграции, которые нужны новому коду** (проверить, что применены):
   - `database/migrations/20261207_question_match_grading.sql` — применена 07.12;
   - `database/migrations/20261207140000_rls_holder_tables.sql` — применена;
   - `database/migrations/20261207150000_b109_exclude_missing_from_score.sql` — применена;
   - `database/migrations/20261207160000_b264_workshop_child_policies.sql` — применена;
   - `database/migrations/20261207170000_diagnosticum_caption_points.sql` — **применена 07.12** (таблица `caption_points`, CHECK 0..1, UNIQUE по ключу+подписи, RLS: читают все, пишут admin/teacher — проверено ролями);
   - `database/migrations/20261207180000_telegram_homework_drafts.sql` — **применена 07.12** (таблица `telegram_homework_drafts`, RLS-политика для admin/teacher/старосты группы).

3. **Секреты воркера** (если ещё не заданы в Cloudflare):
   ```bash
   npx wrangler secret list
   # отсутствующие:
   npx wrangler secret put BRIDGE_SECRET
   npx wrangler secret put PDFMENTOR_URL
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```

4. **Деплой**:
   ```bash
   cd workers/api
   npm run check                # 1 000 / 1 000, должен быть зелёным
   npx wrangler deploy
   ```

5. **Проверка после деплоя** (по одному запросу):
   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://<worker>/health
   # гейт эталона: открытая попытка не должна отдавать correct_keys
   # аватар: /api/v1/auth/me → has_uploaded_avatar
   # журнал: POST /api/v1/activity/open → 200 и одна запись на день
   ```

## Откат

`npx wrangler rollback` — возвращает предыдущую версию скрипта. Версии видны в
`npx wrangler deployments list`. Секреты и переменные откатом не меняются.

## Что нельзя делать до деплоя

- Применять `20261207170000` и `20261207180000`: таблицы появятся, но маршрутов в проде ещё не будет.
- Менять `wrangler.toml` (привязки `TELEGRAM_BOT`, `AI`) без проверки, что сервисы с такими именами живы.
