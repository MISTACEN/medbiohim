# Режим «трудные карточки» — 2026-12-05

Пункт аудита: `docs/REFERENCE-AUDIT-2026-12-05.md` → «режим трудных карточек»
(Memrise/NeoFamily): фильтр `ease < 2.0`, срывы, давняя просрочка; счётчик
«трудных N из M»; пустое состояние «Трудных нет — обычная очередь».

## Что сделано

- Сервер: `/api/v1/srs/due?mode=hard` отдаёт **только трудные** карточки,
  без фильтра по сроку (иначе выборка почти всегда пуста: после оценки
  карточка получает новый `due_at` и в «на сейчас» не попадает).
  В обоих режимах ответ содержит `hard: { count, total }` — счётчик «N из M».
- Клиент: переключатель «Только трудные» (`aria-pressed`, `?mode=hard` в URL),
  счётчик «Трудных N из M», пустое состояние «Трудных нет — обычная очередь»
  с кнопкой возврата в обычный режим.
- Сохранение оценки не менялось: тот же `POST /srs/review`, SM-2/FSRS-совместимая
  `nextReviewState` воркера, офлайн-очередь `submitOrQueue`. Режим фильтрует
  выборку, а не алгоритм.

## Правила «трудной» карточки

`workers/api/src/routes/srs/hard.ts` (чистый модуль без Hono/Supabase):

| Причина | Условие |
|---|---|
| `low_ease` | `ease < 2.0` (порог `HARD_EASE_THRESHOLD`) |
| `lapses` | `lapses > 0` — были срывы |
| `reset` | `reps === 0` и есть `reviewed_at` — «Снова» сбросила серию |
| `overdue` | просрочка больше `HARD_OVERDUE_DAYS = 14` дней |

Новая карточка (`reps = 0`, `reviewed_at = null`) трудной не считается.
`ease = 2.0` — уже обычная (порог строгий).

## API

`GET /srs/due?limit=25&scope=shared&subject_slug=<slug>&mode=hard`

```json
{
  "items": [ ...SrsCard ],
  "count": 3,
  "mode": "hard",
  "hard": { "count": 3, "total": 41 }
}
```

`mode` отсутствует/`regular` — прежняя очередь по сроку; поле `hard` приходит
всегда, поэтому счётчик виден и до включения режима.

## Изменённые файлы

Сервер (`workers/api/src/routes/srs/`):
- `hard.ts` — новый: пороги, `hardReason/isHardCard/selectHardCards/hardStats`.
- `05-due.ts` — `?mode=hard`, счётчик `hard` в ответе.
- `srs.ts` — реэкспорт `isHardCard/hardStats` из барреля.

Клиент:
- `src/lib/features-api.ts` — `srsDue(..., mode?: "hard")`, типы `SrsDueResult`, `SrsHardStats`.
- `src/lib/queryParam.ts` — новый: `setQueryParam` (общий для `scope`/`mode`).
- `src/components/cards/SrsReview.tsx` — режим, счётчик, пустое состояние.
- `src/components/cards/SrsCardControls.tsx` — `SrsHardToggle`, `SrsHardCounter`,
  `SrsHardEmpty` (компонент остаётся в бюджете 600 строк: 598).

Тесты:
- `workers/api/test/srs-hard-mode.test.js` — новый.
- `src/components/cards/__tests__/srs-hard-mode.test.tsx` — новый.

## Проверки

| Команда | Результат |
|---|---|
| `cd workers/api && npm run check` (tsc + node --test) | 911 тестов, 0 fail |
| `npx tsc --noEmit` (корень) | rc 0 |
| `npx vitest run src/components/cards/__tests__/` | 6 файлов, 15 тестов, pass |
| `npx eslint` по изменённым файлам | 0 ошибок |

Что покрыто тестами:
- сервер: `ease 1.5` → трудная, `ease 2.5`/`2.0` → обычная; срыв (`reps=0`
  с `reviewed_at`), `lapses > 0`; просрочка 15 дней → трудная, 3 дня → нет;
  пустой список → `[]` и `{count:0,total:0}`; счётчик `2 из 3`; маршрут
  читает `mode=hard`, клиент передаёт параметр;
- клиент: `aria-pressed` переключателя, вызов `srsDue(..., "hard")`, счётчик
  «Трудных 1 из 3», оценка «Хорошо» уходит на `/srs/review` с `rating: 3` и
  очередь перезапрашивается в том же режиме; пустое состояние и возврат
  в обычную очередь.

## Не проверено / риски

- Полный `npx vitest run` (весь фронт) не запускался — гонялся только каталог
  `src/components/cards/__tests__/` по требованию задачи.
- Живой Supabase не проверялся: выборка тестируется на чистых строках, без RLS.
- Просрочка считается по `due_at` в секундах; для карточек без `due_at`
  используется «сейчас», поэтому они не попадают в `overdue` (но могут попасть
  по ease/срывам).
- Порог 14 дней выбран как «давно»; при желании меняется одной константой
  `HARD_OVERDUE_DAYS`.
- Изменений в БД/миграциях нет.
