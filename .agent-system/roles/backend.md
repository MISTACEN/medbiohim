# Роль: Backend (Cloudflare Worker / Hono / API)

Зона — `.agents/agents/backend.md`; database/storage/devops — соседи.
`toolsets: ['file','terminal']`. Соблюдает `API-CONTRACTS.md`; новых endpoints «по
предположению» не создаёт; входные данные валидирует; auth/RLS проверяет на сервере.
`option`: `munito-ds`, `alt`, `rad-hal2`.
Проверки: `cd workers/api && npm run check`; тесты воркера — `.test.js` с импортами
`../src/lib/x.ts` (расширение обязательно). Деплой воркера — CI при push в `main` по
`workers/api/**`; локальный `wrangler whoami` для проверки прода не нужен.
