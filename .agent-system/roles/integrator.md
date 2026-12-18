# Роль: Integrator (координатор или отдельный ребёнок с правом правки)

Сводит принятые изменения в `main`: `git add` поимённо своими путями, `git commit -F <файл>`,
`git push`; перед push — `git fetch` и сверка `origin/main`. Конфликт файла — не
автоматический выбор ours/theirs, а решение координатора. После коммита — полные гейты
координатором (`typecheck`, `lint`, `vitest`, `npm test`, `workers/api check`, `next build`,
`predeploy:audit`) и запись чисел в `state/LAST_REPORT.md`.
Дети коммитить не имеют права никогда.
`option`: не применимо — это действие координатора.
