# Волна 3 — `subjects-model`: план и статус (У-276)

Машиночитаемый план — `src/modules/subjects/wave3-plan.ts` (`SUBJECTS_MODEL_WAVE3`,
`wave3Summary`, `wave3NextStep`). Тест
`src/modules/subjects/__tests__/subjects-model-wave3.test.tsx` проверяет, что все
пути шагов существуют, а целевые пути лежат в `src/modules/subjects/`.

Зачем: у трёх предметов были разные наборы вкладок (7/8/7), «Практика» означала
три разные вещи (тренажёр / база вопросов / пустые «Тренажёры»), коллоквиум был
только у физиологии (B-168/169/170/173). Волна 3 сводит их к одной модели —
манифесту предмета, — не меняя поведение одним большим переписыванием.

## Шаги

| # | ID | Шаг | Статус | Файлы |
|---|---|---|---|---|
| 1 | У-273 | Единый словарь вкладок и одна модель разделов | сделано | `src/lib/subjects-sections.ts`, `src/components/subjects/tabs-config.ts` |
| 2 | У-274 | «Практика» как один экран: общая рамка | сделано | `src/components/subjects/PracticeFrame.tsx`, `SubjectPracticePanels.tsx` |
| 3 | У-275 | Манифест предмета в модуле `subjects` | сделано | `src/modules/subjects/manifest.ts`, `resolve.ts`, `state.ts`; ре-экспорт `src/lib/subjects-manifest.ts` |
| 4 | У-277 | Единый набор вкладок и смысл «Практики» | сделано | `src/modules/subjects/manifest.ts` (`subjectTabs`, `practiceMeaning`), `src/lib/__tests__/subjects-model-contract.test.ts` |
| 5 | У-287 | Контракт «манифест ↔ панели» | сделано | `src/components/subjects/__tests__/manifest-tabs.test.tsx` |
| 6 | У-276 | Перенести живой словарь вкладок (`tabs-config`, `SubjectTabs`) в модуль | план | `src/modules/subjects/tabs/` |
| 7 | У-276 | Перенести каталог предметов в модуль | план | `src/modules/subjects/catalog/` |
| 8 | У-276 | Перенести карточку предмета в модуль | план | `src/modules/subjects/card/` |

## Что уже даёт волна

- **Один набор вкладок у всех** (B-169): `subjectTabs(slug)` возвращает 8
  разделов в порядке `MANIFEST_GROUP_ORDER`; предмет может добавить подраздел
  внутри «Практики» (у химии — `chem`), но не переставить и не убрать верхние.
- **Один смысл «Практики»** (B-168): `practiceMeaning(slug)` — по `practice.kind`
  из манифеста, без `slug ===`: у гистологии «Практикум» (вход
  `/trainers/feed/histology`), у физиологии и химии «База вопросов» (вход
  `/practice` и `/chemistry`). Подпись совпадает с `practiceNavLabel` (тест).
- **Коллоквиум только у физиологии** (B-170): индекс
  `colloquiumSubjectsFromManifest()` генерируется из манифеста, а не из ручного
  списка; с живым `COLLOQUIUM_SUBJECTS` его сверяет `manifest-tabs.test.tsx`.
- **Секции и состояние** (У-279/У-280/У-281): `state.ts` — снапшот секций,
  сброс при смене предмета и правило «пустой раздел — не активная кнопка».

## Порядок дальше

1. `tabs-module`: перенести `tabs-config.ts` и `SubjectTabs.tsx` в
   `src/modules/subjects/tabs/`, импорты снаружи — только через баррель.
2. `catalog-module`: каталог читает манифест и реестр подмодулей.
3. `card-module`: `useSubjectPage` собирает вкладки из `subjectTabs`, а не по slug.

## Что не делалось

- Код `useSubjectPage`/`SubjectStudyPanels` не переписывался: это отдельные шаги
  волны, у каждого свой тест.
- Прод-БД и API не менялись.
