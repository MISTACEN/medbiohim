# Протокол задачи, брифа и отчёта

## Запись в `state/TASK_QUEUE.json`

```json
{
  "id": "Ф-001",
  "title": "Короткая формулировка результата",
  "kind": "bug|feature|ui|content|content-review|qa|docs|infra",
  "priority": 1,
  "status": "BACKLOG",
  "owner": null,
  "files": ["src/components/x/Foo.tsx"],
  "contract": "что должно быть верно после изменения (проверяемое)",
  "checks": ["npx vitest run src/components/x"],
  "source": "docs/CURRENT-STATE-... | vault:05 Качество/Реестр багов B-123",
  "attempts": 0,
  "notes": ""
}
```

Статусы: `BACKLOG → READY → CLAIMED → IN_PROGRESS → NEEDS_REVIEW → READY_TO_INTEGRATE → TESTING → DONE`;
боковые: `BLOCKED`, `NEEDS_SOURCE`, `REJECTED`, `DUPLICATE`, `DEFERRED`.
Задача без поля `contract` и `checks` не может стать `READY`.

## Бриф ребёнку (файл в `cache/scratch/delegation/<campaign>/pack-NN.md`)

1. Заголовок: `pack-NN`, направление, слот и `option`.
2. `Base SHA` и список своих файлов (glob).
3. «Не трогать» — конкретные пути соседей и стволы.
4. 5 пунктов (код) или 15–20 (перепись/сверка), по одной строке, с ID.
5. Для каждого — точка вставки, снятая с кода (файл, условие, доступные колбэки), если пункт
   про правку UI/кода; иначе ребёнок строит правдоподобно неверное место.
6. Что сделать первым шагом: сверить с `main`; закрытое → `file:line` и не переписывать.
7. Разрешённая команда проверки (свои тесты, не полный набор) и запрет чистки дерева.
8. Формат ответа: таблица `id | статус | файл:строка | доказательство` + «что осталось».

В `goal`: «Прочитай <путь к master.md> и pack-NN.md, выполни». В `context`: путь, список
занятых путей, `Base SHA`, `option`. Длинный текст в аргументы `delegate_task` не класть —
обрыв стрима «tool call too large».

## Группы возврата

При `independent_completions: true` поле `group` обязательно. Практика:
- `bugfix_batch`, `ui_batch`, `content_build`, `content_review`, `qa_batch` — одна группа
  на направление, если координатор обработает результат после всей группы;
- собственный `group` (`fix-<id>`) — только когда результат нужен немедленно и координатор
  точно отреагирует, потому что каждое отдельное возвращение стоит ход.

## Формат отчёта ребёнка

Обязательные строки (по `AGENT-TASK-PROTOCOL.md` §9): `Status`, `Base SHA`, `Changed files`,
`Summary`, `Contracts changed`, `Commands executed`, `Results`, `Not run / not verified`,
`Risks and follow-ups`. Координатор добавляет: `option` (по `manifest.json`), число попыток,
слот. Отчёт переносится в `state/AGENT_LOG.md` с датой и группой.

## Что координатор делает с отчётом

1. Сверяет `file:line` из отчёта с кодом **до** принятия находки (диагнозы детей бывают ложны).
2. Сам гоняет гейты на интегрированном дереве — «у ребёнка зелёное» не факт.
3. Проверяет `git status --porcelain | grep "^ D"` — массовые `D` = кто-то чистит дерево.
4. Закрывает пункт в `TASK_QUEUE.json`, дописывает в `RUN_CHECKPOINT.md` и `LAST_REPORT.md`.
