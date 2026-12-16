# BFF `/api/v1/study/overview` (У-223, У-379)

Один запрос для холодного входа на `/study`: академика, прогресс, SRS, лига и
активность собираются на сервере параллельно. Отдельные эндпоинты
(`/academic/state`, `/progress`, `/srs/summary`, `/league`, `/activity`)
остаются как есть — для точечных обновлений и для блоков, которым нужно
больше полей, чем в ядре сводки.

## Запрос

```
GET /api/v1/study/overview
Authorization: Bearer <access_token>
```

Группа `academic` (как `/academic/state` и `/study-prep`), `requireAuth`.
Реализация: `workers/api/src/routes/study-overview.ts` (тонкий роут) +
`workers/api/src/lib/study-overview.ts` (сборка). Реестр путей:
`endpoints.misc.studyOverview()`.

## Ответ (в конверте `ok`/`data`)

```jsonc
{
  "partial": false,
  "generated_at": "2026-12-17T09:00:00.000Z",
  "academic": {
    "metrics": { "closed": 0, "in_progress": 0, "not_started": 0, "debts": 0, "tracked": 0 },
    "debts": [{ "target_type": "topic", "target_id": "…", "subject_id": "…",
                "learning_status": "in_progress", "academic_status": "failed" }]
  },
  "progress": {
    "overall_pct": 42,
    "homework": { "total": 10, "done": 4 },
    "tests": { "attempts": 5, "finished": 5, "avg_score": 71 },
    "summary": { "subjects_count": 3, "topics_count": 40, "completed_topics_count": 12 }
  },
  "srs": { "due": 18, "learning": 7, "total": 120, "subjects": [{ "subject_slug": "histology", "count": 60 }] },
  "league": { "week_start": "…", "points": 34, "rank": 5, "total": 40,
              "league": "Бронза", "next": { "name": "Серебро", "remaining": 26 } },
  "activity": [{ "id": "…", "kind": "test_finished", "subject_slug": "histology",
                 "ref_id": "…", "payload": {}, "created_at": "…" }],
  "unavailable": [],
  "errors": {}
}
```

## Частичный отказ

- Если источник не ответил (ошибка БД, RPC не применена, таблица отсутствует) —
  его поле в ответе `null`, `partial: true`, имя источника в `unavailable`,
  текст ошибки (до 200 символов, без стека) в `errors.<источник>`.
- Остальные поля заполнены: одна упавшая лига не лишает шапку прогресса.
- Ответ всегда 200, пока жив `requireAuth`: частичный отказ — не ошибка запроса.
- Пустой массив — это валидный ответ («событий нет»), а не отказ; `null` значит
  только «источник не собрался».
- Лига без служебного клиента или без RPC `medbiohim_week_leaderboard`
  деградирует мягко: `points` считается по своим событиям недели, `rank` и
  `total` — `null` (в `unavailable` не попадает: поле заполнено).
- `new_available` у SRS в ядро не входит — это точный счёт вопросов банка,
  он остаётся за `/srs/summary`.

## Когда включать (У-379)

Клиент переходит на BFF **только по триггеру** после шагов T-01/T-02/T-06
(`src/lib/study/overview-trigger.ts`):

- TTI на 3G выше 2.5 с (`OVERVIEW_TTI_BUDGET_MS`), или
- на холодном входе больше 10 API-запросов (`OVERVIEW_REQUEST_THRESHOLD`).

Если оба показателя в норме — `/study` остаётся на отдельных эндпоинтах.
Триггер — чистая функция, проверяется без браузера:
`src/lib/__tests__/study-overview-trigger.test.ts`.
