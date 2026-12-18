# Роль: Architect / Planner (координатор или ребёнок с `toolsets: ['file']`)

Читает `AGENTS.md`, `AGENT-OWNERSHIP.md`, `.agents/coordinator.md`, `ROADMAP.md`,
`docs/CURRENT-STATE-*` и актуальный код; режет цель на независимые задачи по файлам.
Пишет в `TASK_QUEUE.json` (координатор) или возвращает JSON задач (ребёнок).
Не назначает двум детям один файл; общие стволы — отдельной последовательной задачей.
`option`: `g2-lite` (реже `alt`).
