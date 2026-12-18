# UI-паттерны MEDBIOHIM — где лежит правда

Это индекс, а не вторая дизайн-система. Каждый паттерн берётся из существующего кода/реестра.

| Что нужно | Откуда брать |
|---|---|
| Общие компоненты и их владельцы | `docs/architecture/SHARED-COMPONENT-REGISTRY.md`, `docs/architecture/registry/components.json` |
| Токены и темы | `docs/design/DESIGN_SYSTEM.md` (генерируется из `src/app/globals.css`) |
| Макеты экранов | `docs/design/STITCH-SCREENS.md`, `docs/design/stitch-*.html/.png` |
| Разделы предмета (8 вкладок) | `src/modules/subjects/registry.json`, `docs/architecture/SUBJECTS-MODULE.md` |
| Вопросы и разбор | `src/components/physiology/AnswerBody.tsx`, `docs/COLLOQUIUM-ANSWER-FORMAT.md` |
| Аттестации | `src/components/subjects/attestations-hub/`, `attestations-panels/` |
| Тесты/банки | `src/components/tests/**`, `LegacyMCTests.tsx` |
| Таблицы/списки | поиск по `src/components/**` перед созданием нового |

Правила, проверенные практикой:
- Новый компонент — в `src/components/<домен>/`, не в чужом домене; общий выносится через реестр.
- Страница `src/app/<route>/page.tsx` — тонкая точка входа; UI живёт в компоненте.
- Тяжёлые панели вкладок — `next/dynamic(..., { ssr: false })` внутри клиентской панели.
- Формы: явные состояния `loading/error/empty/success`, ошибка — текстом для пользователя.
- «Решает студент» = сначала попытка, потом эталон (зубрить можно, но не вместо ответа).
