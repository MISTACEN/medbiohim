# Спецификации страниц

Инвентарь на 2026-12-18: **139 страниц** (`src/app/**/page.tsx`). Ниже — сводка по
разделам; перед работой над страницей координатор переносит в задачу её назначение,
маршрут, вкладки и связанные экраны из кода и `PROJECT-MAP.md`.

| Раздел (первый сегмент) | Страниц |
|---|---:|
| `/admin` | 40 |
| `/tests` | 8 |
| `/subjects` | 7 |
| `/chemistry` | 6 |
| `/trainers` | 5 |
| `/labs` | 3 |
| `/lectures` | 3 |
| `/university` | 3 |
| `/biology` | 2 |
| `/materials` | 2 |
| `/mentor` | 2 |
| `/physiology` | 2 |
| `/settings` | 2 |
| `/study` | 2 |
| `/teacher` | 2 |
| `/tools` | 2 |
| `/` | 1 |
| `/a11y` | 1 |
| `/about` | 1 |
| `/academic` | 1 |
| `/ai` | 1 |
| `/archive` | 1 |
| `/assignments` | 1 |
| `/atlas` | 1 |
| `/attestations` | 1 |
| `/auth` | 1 |
| `/bookmarks` | 1 |
| `/builder` | 1 |
| `/calculators` | 1 |
| `/cards` | 1 |
| `/changelog` | 1 |
| `/community` | 1 |
| `/constructors` | 1 |
| `/curriculum` | 1 |
| `/embryology` | 1 |
| `/english` | 1 |
| `/extension` | 1 |
| `/group` | 1 |
| `/help` | 1 |
| `/history` | 1 |
| `/homework` | 1 |
| `/invite` | 1 |
| `/journal` | 1 |
| `/latin` | 1 |
| `/library` | 1 |
| `/login` | 1 |
| `/map` | 1 |
| `/notifications` | 1 |
| `/own-quiz` | 1 |
| `/periodic` | 1 |
| `/practice` | 1 |
| `/progress` | 1 |
| `/quality` | 1 |
| `/reader` | 1 |
| `/register` | 1 |
| `/schedule` | 1 |
| `/search` | 1 |
| `/sources` | 1 |
| `/status` | 1 |
| `/tech` | 1 |
| `/tickets` | 1 |
| `/today` | 1 |
| `/tutor` | 1 |
| `/workshop` | 1 |

## Шаблон спецификации страницы (добавлять по мере надобности)

```text
Страница: /путь
Назначение: что студент/админ делает здесь одной фразой
Данные: GET /api/v1/... (какие поля реально есть в ответе)
Состояния: loading / empty / error / success
Компоненты: src/components/<домен>/<Компонент>.tsx
Связанные: куда ведёт и откуда приходят
Проверка: тест + скриншоты 1440/390
```

## Правила

- Спецификацию пишет координатор или `architect`; UI-ребёнок не придумывает маршрут.
- Если страница — только `redirect(...)`, это пометка в карте сайта, а не раздел.
- Новая админ-страница получает пункт в `src/components/admin/AdminNav.tsx`.
- Каталог вкладок предмета — `src/modules/subjects/registry.json` (правится только генератором).
