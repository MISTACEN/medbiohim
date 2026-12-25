# QA-BANK-LIVE-3 — живая проверка прода после деплоя pack-325/326/327

**Дата:** 25.12.2026, 10:39–10:44 RTZ (UTC+10:00), волна 46 (pack-329)
**Прод:** https://medbiohim.vercel.app — заголовок `X-Medbiohim-Build` в ответах `/api/v1/auth/me`, `/api/v1/tests?limit=500`, `GET /tests`: `e3afd542769ec81b34a40d0e3a9b981977c7347f` (коммит `e3afd542`, docs-коммит волны 46 поверх `21e1f5d1`/`bdf8129b`/`521275de` — т.е. на проде сборка со всеми тремя правками волны 45; фронт и API отдают один и тот же отпечаток). Признаков старой сборки не было: ждать 60–90 с и повторять замер не пришлось.
**Кто вошёл:** `ryazansevegor@hotmail.com` (`full_name: Admin`, `roles: ["admin"]`, группа «МБХ 201», `user.id: 56c7e1a7-4e6c-4824-af7f-7128d90716d4`). Вход через `browser_vault`: `action=list` → handle `vault_f7eebf7dadbf` (`medbiohim.vercel.app`, login), `action=fill` → `filled_fields: 2`; клик «Войти с паролем» → `https://medbiohim.vercel.app/`; `GET /api/v1/auth/me` → 200. Пароль вручную не вводился и в отчёт не попадает.
**Метод:** только браузер (`browser_exec`) + `browser_vault`. Перехват ставился до навигации через `cdp('Page.addScriptToEvaluateOnNewDocument', …)`: `window.__p = {err, req, fail}`, обёртки `console.error` и `window.fetch`, слушатели `error`/`unhandledrejection`. Только GET-запросы: на вопросы не отвечали, попытки не начинали, тесты не завершали, ничего не создавали; кнопка «Попытка» и режимы прохождения не нажимались.
**Скриншоты:** `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack-329/`:
- `shot-bank-l4-42.png` — `/tests/bank/aac86ed3-…`, 42 вопроса;
- `shot-bank-404.png` — `/tests/bank/00000000-…`, «Материал не найден»;
- `shot-smoke-home.png` — `/`;
- `shot-smoke-catalog.png` — `/tests`.

## Таблица шагов

| пункт | ожидание | факт | вердикт |
|---|---|---|---|
| 1. BANK-FALSE-ERROR (`pack-327`): `/tests/bank/aac86ed3-7fc2-4004-930d-a44b4955b57b`, первая загрузка | `console.error` с `[route:tests/bank]` — 0; банк рисуется (заголовок «Архив заданий · Занятие 4…», 42 вопроса); «Материал не найден» на экране нет | Все 6 запросов — 200 (список ниже). Записей `console.error` — **0**, `unhandledrejection`/`error` — 0. `h1`: «Архив заданий · Занятие 4. Кислотные и основные свойства»; текст «42 вопросов. Здесь можно изучить весь банк с ответами…», «Показывается 42 из 42 вопросов», «Вопрос 1 из 42» …; `innerText` 30 578 символов; «Материал не найден» — нет | **ok** |
| 1б. Тот же банк, повторная загрузка (`goto_url` тем же адресом, перехват снова сработал на новом документе) | то же | Те же 6 запросов, все 200; `console.error` — **0**; текст 30 578 символов, «42 вопросов», «Материал не найден» — нет; `title`: «Банк тестов» | **ok** |
| 2. Регресс экранов отказа (`pack-327`): `/tests/bank/00000000-0000-4000-8000-000000000000` | на экране «Материал не найден»; ровно одна запись `[route:tests/bank] NOT_FOUND` | На экране: «Материал не найден» + «Возможно, тест удалили или перенесли в другой раздел. Откройте список тестов и выберите банк заново.» + кнопка «К тестам» (`innerText` 245 символов). `console.error` — **ровно 1**: `[route:tests/bank] NOT_FOUND Материал не найден`. Два запроса 404 — штатные (список ниже), ложных 404 нет | **ok** |
| 3. CATALOG-LEGACY-ARCHIVE: `GET /api/v1/tests?limit=500&offset=0` из контекста страницы | `total` 248 / `duplicate_of != null` 29 / видимых 219 / видимых групп с одинаковым `title` 0 | 200; `total: 248`, `limit: 500`, `offset: 0`, `has_more: false`, `truncated: false`, `items: 248`; `duplicate_of != null` — **29**; видимых (`duplicate_of == null`) — **219**; видимых групп с одинаковым `title` (регистр/пробелы нормализованы) — **0** | **ok** |
| 4. ARCH-GUARDS (`pack-325`), дым поиска: `GET /api/v1/search?q=почки&type=questions` (UI зовёт этот путь; параметр вида — `type`, не `types`) | 200; в выдаче нет архивных вопросов | 200, `ok: true`, `total: 12`, `items: 12`, все `type: "question"`, предмет «Физиология» (напр. «Высокую осмоляльность в мозговом веществе почки создает натрия хлорид и:»). Поля элемента: `type, type_label, id, title, subject, subject_slug, topic, snippet, hint, has_answer, answer, href, score` — поля `archived_at` в выдаче нет, поэтому «все null» проверить нечем; страховка подтверждена по исходнику: `workers/api/src/routes/search/sources/questions.ts:12` — `.is("archived_at", null)` | **ok** |
| 5а. Смоук `/` | 200, 0 ошибок консоли | `title`: «Медбиохим — образовательная платформа», `innerText` 3 386 символов, «Привет, Admin», 17 запросов — все 200, `console.error` 0, `unhandledrejection` 0, строк «Не удалось загрузить»/«Требуется авторизация»/«Что-то пошло не так» нет | **ok** |
| 5б. Смоук `/tests` | 200, 0 ошибок консоли | `title`: «Тесты и тренажёры — Медбиохим», `innerText` 2 247 символов, «РАЗДЕЛ ТЕСТОВ / Тесты и банки вопросов», 10 запросов — все 200, `console.error` 0, тех же строк-ошибок нет | **ok** |
| 5в. Смоук `/tests/bank/<id>` | 200, 0 ошибок консоли | см. п. 1 и 1б: 2 загрузки, все запросы 200, `console.error` 0 | **ok** |
| 6. Отчёт | файл `docs/QA-BANK-LIVE-2026-12-25.md` | этот файл; не коммичен (координатор вольёт сам) | **ok** |

## Журнал запросов (перехват `window.fetch`)

`/tests/bank/aac86ed3-…`, загрузка 1 (мс в скобках):
```
200 /api/v1/settings/account (839)      200 /api/v1/auth/me (890)
200 /api/v1/access/my-modules (652)     200 /api/v1/announcements (696)
200 /api/v1/tests/aac86ed3-…/bank-progress?group_id=a1000000-0000-4000-8000-000000000002 (929)
200 /api/v1/tests/aac86ed3-…?view=bank&group_id=a1000000-0000-4000-8000-000000000002 (1259)
```
`/tests/bank/aac86ed3-…`, загрузка 2: те же 6 адресов, все 200 (546 / 616 / 509 / 557 / 963 / 1742 мс).
`/tests/bank/00000000-…`:
```
200 /api/v1/auth/me (728)               200 /api/v1/settings/account (734)
200 /api/v1/announcements (456)         200 /api/v1/access/my-modules (504)
404 /api/v1/tests/00000000-…/bank-progress?group_id=… (595)
404 /api/v1/tests/00000000-…?view=bank&group_id=… (828)
```
`/` (17 запросов, все 200): `auth/me`, `settings/account`, `access/my-modules`, `announcements`, `subjects`, `schedule/meta`, `questions/question-of-day`, `tests/chemistry-random`, `my/attempts`, `academic/state`, `me/next-step`, `dashboard`, `subject-plans` + повтор `my/attempts`, `questions/question-of-day`, `tests/chemistry-random`, `me/next-step`.
`/tests` (10 запросов, все 200): `settings/account`, `auth/me`, `announcements`, `access/my-modules`, `my/attempts` ×2, `tests/curriculum-map`, `tests/assignments`, `tests/recommended`, `tests`.
`GET /api/v1/tests?limit=500&offset=0` — 200, 8,1 с; `GET /api/v1/search?q=почки&type=questions` — 200, 1,0 с.

## Наблюдения

- **Ложный NOT_FOUND ушёл.** На живом банке занятия 4 (`aac86ed3-…`) обе загрузки — по 0 записей `console.error`; до правки (отчёт `QA-CATALOG-DEDUPE-2026-12-24.md`, п. 4) было 2 из 2 загрузок с `[route:tests/bank] NOT_FOUND`. При этом настоящий отказ по-прежнему логируется ровно одной записью и рисует экран «Материал не найден» (п. 2) — страховка экрана не потеряна вместе с ложным логом.
- `GET /api/v1/tests?limit=500&offset=0` в этот раз отвечал **~8,1 с** (вчерашний отчёт такой задержки не фиксировал; похоже на холодный кэш Upstash). На результат не влияет, но для каталога это заметно — стоит иметь в виду.
- `GET /api/v1/tests/attempts` на `/` и `/tests` вызывается дважды за загрузку (по два 200) — штатный дубль запроса при монтировании, не ошибка.
- Заголовок `X-Medbiohim-Build` одинаков у фронта (`GET /tests`) и API (`/api/v1/tests`) — `e3afd542…`: на проде сборка новее трёх коммитов брифа (сверху docs-коммит `e3afd542` волны 46), поведение при этом соответствует ожиданиям.
- Поле `archived_at` в элементы поиска не отдаётся, поэтому п. 4 — именно дым (200 + состав выдачи), как и написано в брифе; сильное доказательство — строка 12 в `sources/questions.ts` и зелёный гейт pack-325.
- Сессия за весь прогон (≈5 минут) не истекла: ни одного 401, «Требуется авторизация» на экранах не появлялась.

## Следы

**Пусто.** Ни одной новой попытки/сессии не создано: все запросы к прод-API — GET (`/api/v1/auth/me`, `/api/v1/settings/account`, `/api/v1/access/my-modules`, `/api/v1/announcements`, `/api/v1/tests?limit=500&offset=0`, `/api/v1/search?q=почки&type=questions`, `/api/v1/tests/aac86ed3-…`, `/api/v1/tests/aac86ed3-…/bank-progress`, `/api/v1/tests/00000000-…`, `/api/v1/tests/attempts`, дашборд-запросы главной). `GET /api/v1/tests/attempts` → 200, **10 записей**, последняя `2026-12-23T11:07:33Z` (`fd4055e9-6785-4996-b2dc-146871ac1454`, «МЕТОДЫ ИДЕНТИФИКАЦИИ ОРГАНИЧЕСКИХ СОЕДИНЕНИЙ — тесты (сборник, chem3)», `in_progress`), вторая — `2026-12-23T11:00:21Z`; список тот же, что вчера, новых нет. Кроме кнопки «Войти с паролем» ничего не нажималось: «Попытка», режимы «Подготовка/Решение/Экзамен», «Весь банк подряд», «Скачать Word» не трогались.

## Вывод

Сборка `e3afd542` на проде закрывает все три пункта волны 45: ложный `console.error [route:tests/bank] NOT_FOUND` на `/tests/bank/aac86ed3-7fc2-4004-930d-a44b4955b57b` не воспроизводится (0 записей на 2 из 2 загрузок), банк рисуется полностью (42 вопроса, заголовок «Архив заданий · Занятие 4. Кислотные и основные свойства», «Материал не найден» на экране нет); несуществующий банк даёт экран «Материал не найден» и ровно одну запись `NOT_FOUND`; каталог — 248 / 29 / 219 / 0 (совпадает с прошлым замером); дым поиска — 200; `/`, `/tests`, `/tests/bank/<id>` — 200 и 0 ошибок консоли. Регрессий не найдено.
