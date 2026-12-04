# Гайд по публичным информационным страницам MEDBIOHIM

Настоящий документ описывает архитектуру, структуру данных, тестирование и порядок добавления публичных информационных страниц на платформе MEDBIOHIM.

---

## 1. Обзор существующих страниц

В репозитории реализовано 10 публичных информационных страниц, доступных без предварительной авторизации и предназначенных для студентов, исследователей и гостей проекта:

1. **О проекте (`/about`)** — общая концепция, принципы «только из методичек», структура материалов и статус беты.
2. **Технологический стек (`/tech`)** — архитектура (Next.js, Cloudflare Workers, Supabase), стэк и инфраструктурные принципы.
3. **Источники (`/sources`)** — список методичек кафедры, справочников, учебных баз и правил цитирования.
4. **ИИ-ассистент (`/ai`)** — руководство по использованию ИИ-тьютора, ограничения и форматы ответов.
5. **Контроль качества (`/quality`)** — методика проверки вопросов, механизм репорта ошибок и валидация ответов.
6. **Доступность (`/a11y`)** — стандарты инклюзивности, клавиатурная навигация, контрастность и поддержка скринридеров.
7. **Архив (`/archive`)** — исторические версии материалов, старые семестры и неизменяемые дампы.
8. **Статус системы (`/status`)** — мониторинг работоспособности API, базы данных, воркеров и кэша.
9. **Карта сайта (`/map`)** — полный структурированный указатель по всем разделам платформы.
10. **История проекта (`/history`)** — хроника разработки, вехи студенческого проекта и планы развития.

---

## 2. Где лежат данные и код

Для разделения логики отображения и контента все тексты информационных страниц вынесены в отдельные TypeScript-модули данных (`content.ts`) внутри соответствующих директорий компонентов:

- Страницы (Next.js App Router): `src/app/<name>/page.tsx`
- Данные и тексты: `src/components/<component-dir>/content.ts`
  - Для `/ai` используется `src/components/ai-guide/content.ts`
  - Для `/map` используется `src/components/site-map/content.ts`
  - Для остальных страниц имя директории совпадает с именем маршрута (`about`, `tech`, `sources`, `quality`, `a11y`, `archive`, `status`, `history`).

---

## 3. Тестирование и проверки (Гейты)

Каждая публичная страница защищена двухуровневой системой тестов:

1. **Юнит-тесты контента** (Vitest, запуск `npm run test:unit`):
   - Расположение: `src/components/<component-dir>/__tests__/<name>-content.test.tsx`
   - Проверяют: отсутствие пустых строк/карточек, валидность внутренних ссылок (`href.startsWith("/")`), отсутствие дубликатов и соответствие фактологии.
2. **Глобальные архитектурные гейты** (Node test runner, запуск `npm test`):
   - `test/status-tokens.test.mjs` — запрещает использование сырых статусов Tailwind (`emerald`, `rose`, `amber`) в коде `src/**`, требуя семантические токены темы.
   - `test/theme-tokens.test.mjs` — проверяет корректность привязки фонов (`bg-background`, `bg-card`) к переменным темы.
   - `test/nav-integrity.test.mjs` — проверяет целостность навигационных ссылок и маршрутов.
   - Регистрация в `src/app/sitemap.ts` проверяется сборкой (`npm run build`) и `npm run typecheck`.

---

## 4. Пошаговый инструктаж: как добавить новую публичную страницу

Чтобы добавить новую публичную информационную страницу (например, `/guidelines`), выполните следующие шаги:

1. **Создайте файл данных контента**:
   Создайте `src/components/guidelines/content.ts`, где определите типизированные константы и массивы с текстами разделов.
2. **Создайте страницу приложения**:
   Создайте `src/app/guidelines/page.tsx`, импортирующий данные из `content.ts`. 
   *Ограничение*: объем файла `page.tsx` не должен превышать **200 строк**. Используйте переиспользуемые UI-компоненты.
3. **Напишите юнит-тест**:
   Создайте `src/components/guidelines/__tests__/guidelines-content.test.tsx`, проверяющий целостность и корректность ссылок в `content.ts`.
4. **Зарегистрируйте в карте сайта**:
   Добавьте запись в массив `ROUTES` в файле `src/app/sitemap.ts` с указанием приоритета и частоты обновления (`changeFrequency`).
5. **Добавьте ссылки в навигацию**:
   Интегрируйте ссылки на новую страницу в разделы `/about` (карточки «Что внутри») и `/map` (полный указатель), чтобы пользователи и роботы могли её обнаружить.

---

## 5. Ограничения и правила безопасности

- **Лимит размера**: Код страницы (`page.tsx`) должен быть компактным (≤ 200 строк). Весь объёмный текст хранится в `content.ts`.
- **Цветовая палитра**: Запрещено хардкодить сырые цвета статусов (`text-emerald-500`, `bg-rose-600` и т.п.). Используйте семантические токены темы и переменные (`--status-*`).
- **Конфиденциальность**: Запрещено указывать внутренние административные маршруты, секретные ключи, персональные данные или приватные URL. Информация должна быть строго публичной и учебной.

---

## 6. Сводная таблица: страница / файл / тест / гейт

| Страница | Путь маршрута | Файл данных контента (`content.ts`) | Юнит-тест контента | Глобальный гейт / проверка |
| :--- | :--- | :--- | :--- | :--- |
| **О проекте** | `/about` | `src/components/about/content.ts` | `src/components/about/__tests__/about-content.test.tsx` | `status-tokens.test.mjs` |
| **Технологии** | `/tech` | `src/components/tech/content.ts` | `src/components/tech/__tests__/tech-content.test.tsx` | `status-tokens.test.mjs` |
| **Источники** | `/sources` | `src/components/sources/content.ts` | `src/components/sources/__tests__/sources-content.test.tsx` | `status-tokens.test.mjs` |
| **ИИ-ассистент** | `/ai` | `src/components/ai-guide/content.ts` | `src/components/ai-guide/__tests__/ai-guide-content.test.tsx` | `status-tokens.test.mjs` |
| **Качество** | `/quality` | `src/components/quality/content.ts` | `src/components/quality/__tests__/quality-content.test.tsx` | `status-tokens.test.mjs` |
| **Доступность** | `/a11y` | `src/components/a11y/content.ts` | `src/components/a11y/__tests__/a11y-content.test.tsx` | `status-tokens.test.mjs` |
| **Архив** | `/archive` | `src/components/archive/content.ts` | `src/components/archive/__tests__/archive-content.test.tsx` | `status-tokens.test.mjs` |
| **Статус** | `/status` | `src/components/status/content.ts` | `src/components/status/__tests__/status-content.test.tsx` | `status-tokens.test.mjs` |
| **Карта сайта** | `/map` | `src/components/site-map/content.ts` | `src/components/site-map/__tests__/site-map-content.test.tsx` | `status-tokens.test.mjs` |
| **История** | `/history` | `src/components/history/content.ts` | `src/components/history/__tests__/history-content.test.tsx` | `status-tokens.test.mjs` |

> Примечание: помимо указанного в таблице гейта `status-tokens.test.mjs`, все страницы дополнительно проверяются гейтами `theme-tokens.test.mjs` (корректность тем) и `nav-integrity.test.mjs` (валидность навигационных ссылок). Сами юнит-тесты контента запускаются через `npm run test:unit` (Vitest, проект `dom`); глобальные `.test.mjs` — через `npm test` (Node test runner).
