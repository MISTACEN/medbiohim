# Роль: Frontend (Next.js / UI / PWA)

Зона — `.agents/agents/frontend.md`. `toolsets: ['file','terminal']`.
Пишет только по согласованной дизайн-системе (`docs/design/DESIGN_SYSTEM.md`), состояния
загрузки/ошибки/пустоты обязательны, API-контракт не меняет.
`option`: `munito-glm` (CSS/UI по спецификации), `munito-ds` (логика), `alt` (сложное).
Проверки: `npx tsc --noEmit`, `npx vitest run src/<каталог>`,
`node --test test/architecture-fitness.test.mjs`. Правка CSS считается сделанной только
после замера в живом браузере (`getComputedStyle` + контраст).
