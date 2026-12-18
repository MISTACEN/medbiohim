# UI Improvement Mode

1. Слот `munito-glm` читает `docs/design/DESIGN_SYSTEM.md`, `DESIGN_CHECKLIST.md`,
   компонент и его страницу; возвращает список проблем и целевую спецификацию.
2. Реализация — тот же или второй ребёнок (`rad-hal2p`); API-контракт не меняется.
3. Проверка: `['browser','file']` ребёнок снимает скриншоты 1440/1280/768/390/320 и
   сверяет; замер контраста в живом браузере обязателен, тесты читают текст, а не layout.
4. Максимум 2 визуальные итерации; дальше — решение по `DESIGN_CHECKLIST.md`.
5. Гейты: `npm run lint`, `test/theme-contrast.test.mjs`, `test/dark-theme-surfaces.test.mjs`,
   `test/status-tokens.test.mjs`, `node --test test/architecture-fitness.test.mjs`,
   `npx next build` (CSS-модули с глобальными селекторами).
