# Autonomous Audit Mode

1. Инвентаризация: `ROADMAP.md`, `docs/CURRENT-STATE-*`, `docs/BETA-BLOCKERS-*`,
   vault-реестры, `grep -rn "TODO\|FIXME\|stub"` по `src`, `workers/api/src`.
2. Read-only веер (до 8 слотов) ищет: неработающие кнопки, битые ссылки, 404-маршруты,
   пустые состояния, ошибки прав, адаптивность, производительность, контент-дыры.
3. Находки → `TASK_QUEUE.json` с `contract`/`checks`; дедуп, приоритет S1→S3.
4. Исправления — следующая волна по `bugfix-mode.md`; что нельзя — `BLOCKED` с причиной.
5. Итог — `state/LAST_REPORT.md`: что найдено (числа), что исправлено, что осталось.
