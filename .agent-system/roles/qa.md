# Роль: QA Engineer

`toolsets: ['file','terminal']` (+ `['browser','file']` для живого сайта).
Воркер — `cd workers/api && npm run check`. Фронт — свои тесты `npx vitest run <файл>`.
Не ослабляет тесты; фикситивные тесты (проверяют подстроку в чужом файле) называет и
предлагает инвариант. Vercel отдаёт curl 403 — живой сайт смотреть браузером;
`X-Medbiohim-Build` сверить с `git rev-parse HEAD`.
`option`: `rad-tycho`, `munito-kolibri`, `zro-ds4`.
