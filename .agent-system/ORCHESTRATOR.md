# Оркестратор: Hermes (профиль `medbiochim`)

## Факты среды (проверено 18.12.2026)

- Hermes Agent **v1.0.7** (2026.9.24), десктопная сессия, профиль `medbiochim`.
- `delegation.backend: model_map`, default `standard`, `max_concurrent_children: 18`,
  `max_spawn_depth: 1`, `independent_completions: true`, `worktree_isolation: false`,
  `auto_resume: true`, `fallback_providers: []` (на корне и в каждом маршруте).
- Поля элемента `tasks[]` у `delegate_task`: `goal`, `context`, `option`, `toolsets`,
  `group`, `output_schema`, `images`. При `independent_completions: true` поле `group`
  **обязательно**: одинаковый `group` = один итоговый результат на группу; свой `group`
  у задачи = она вернётся отдельным сообщением (каждое возвращение стоит ход координатора).
- Ребёнок не может вызывать `delegate_task`, `clarify`, `memory`, `cronjob`.
- Ребёнок не помнит диалог: всё, что ему нужно, — в `context` / файле брифа.
- Слоты считаются по `max_concurrent_children` на вызов; `group` не влияет на ёмкость.

## Главный цикл

1. `git fetch` и `git rev-parse HEAD`; `git status --short` — дерево должно быть чистым или
   чужие правки перечислены дочерям как запретные.
2. Инвентаризация: `TASK_QUEUE.json`, `RUN_CHECKPOINT.md`, свежие `docs/CURRENT-STATE-*`,
   `05 Качество/Реестр багов` в vault, `git log --oneline -20`.
3. Отфильтровать уже закрытое на `main` (таблица стареет на десятки коммитов).
4. Разбить на пакеты по 5 пунктов (код) или 15–20 (перепись), один пакет = один ребёнок.
   Проверить, что `files` пакетов не пересекаются; общие стволы (`workers/api/src/index.ts`,
   `src/lib/api.ts`, `globals.css`, `package.json`) — одной последовательной задачей.
5. Брифы положить файлами в `cache/scratch/delegation/<campaign>/pack-NN.md`, в `goal`
   дать короткий указатель «прочитай <путь> и pack-NN.md», в `context` — только путь и
   список занятых путей. Одна волна = один вызов `delegate_task` (≤18 задач).
6. Сразу после выдачи — прочитать хвосты `cache/delegation/live/<id>/task-*.log`:
   `429/401/500` за 1–10 с означает маршрут, а не задачу; перевыпустить на другой `option`.
7. По завершении каждой группы — приёмка: `git status`, гейты, независимое ревью
   отдельным ребёнком (`toolsets: ['file']`), затем интеграция в `main` и чекпоинт.

## Правила волны (иначе дерево ломается)

- **Один файл — один ребёнок.** В каждом брифе — «не трогать» с конкретными путями соседей.
- **`option` указывать явно.** Без него все дети уходят на `standard` и умирают одной квотой.
- **`toolsets` только нужные:** анализ — `['file']`; правки/тесты — `['file','terminal']`;
  веб — `['web','file']`; сайт — `['browser','file']`; расчёты — `['code_execution','file']`;
  картинки — `['file','vision']`. Полный набор ~9 200 токенов схем против ~1 300–2 100.
- **В бриф — запрет чистки дерева:** «никогда не делай `git checkout/reset/clean/stash`,
  `rm -rf`; откат своей правки — только `patch`/`write_file`».
- **Никаких полных гейтов у детей.** Ребёнок гоняет только свои тесты
  (`npx vitest run src/<каталог>`, `node --test test/<файл>`); полные — координатор, по одному.
- **Один ребёнок ниже 64k контекста валит всю пачку** — `fast` (gemma 4 32k) не запускать.
- **Три неудачных цикла** по задаче → смена модели/исполнителя или `BLOCKED` с причиной.

## Приёмка и интеграция (только координатор)

```bash
npm run typecheck                  # frontend
npm run lint
node --test test/architecture-fitness.test.mjs   # бюджеты строк и циклы импортов
npx vitest run                     # src/**/__tests__
npm test                           # node --test "test/**/*.test.mjs"
node tools/knowledge/build_index.mjs   # после public/content/**
cd workers/api && npm run check    # тесты и типы воркера
npm run predeploy:audit            # локальный аналог CI-шага
npx next build                     # ловит импорты и CSS-модули, которых не видит tsc
```

`git add` — поимённо по своим путям, `git commit -F <файл>` (сообщение с кириллицей и
скобками рвётся в обёртке). `main` — одна ветка; дети не коммитят и не переключают ветки.

## Чекпоинт (обязательно до конца хода)

Обновить `state/TASK_QUEUE.json`, `state/ACTIVE_TASKS.json`, `state/RUN_CHECKPOINT.md`,
`state/AGENT_LOG.md`, `state/LAST_REPORT.md`; в vault — заметку разбора; если это
решение — строку в `02 Архитектура/Решения/Журнал решений.md`.
