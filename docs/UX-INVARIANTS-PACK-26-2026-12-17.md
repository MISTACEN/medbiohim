# Пак 26 — UX-инварианты и навигация (волна 3, P1)

Дата: 17.12.2026. Пункты реестра: У-200, У-201, У-202, У-203, У-107.

Прод-БД не трогал, миграций нет, git commit/push не делал. Чужие изменённые
файлы не правил; в существующие файлы — точечные вставки (см. ниже).

## Что было и что добавлено

| ID | Статус | Что уже было (волна 1–2) | Что добавлено в волне 3 |
|---|---|---|---|
| У-200 | ✅ примитив + тесты | `ActionFeedback` + `useActionFeedback` (спиннер → успех/ошибка → «что дальше»), экспорт из барреля | `useActionFlow` (`src/components/ui/ActionFlow.tsx`) — единый сценарий действия: подтверждение → спиннер → результат → undo; экспорт из барреля; 4 теста |
| У-201 | ✅ правило + тест 10 с + живой потребитель | `ConfirmDialog` (`destructive`, undo-тост, по умолчанию 10 с) и его тесты | `src/lib/confirmPolicy.ts` (обратимое/чужое/необратимое → confirm + окно отмены, заголовок с именем объекта); тест «по умолчанию ровно 10 с» (9,9 с виден, 10 с — исчез); undo-тост поднят над нижним меню на телефоне (`bottom-[calc(84px+…)] md:bottom-4`); первый живой потребитель `undo()` — перенос срока ДЗ |
| У-202 | ✅ правило + диалог с undo в B-197 | inline-подтверждение «Перенести на … для всей группы?» в `HomeworkPlanner` (B-197) | `src/lib/foreignEdit.ts` (чужая запись → персонал: диалог + undo, студент: запрет; текст диалога с именем объекта и упоминанием 10 с); в `HomeworkPlanner` после переноса — undo-тост «Вернуть срок» (10 с), `rescheduleHomework` возвращает `ok`; 10 + 3 теста |
| У-203 | ✅ подпись с иконкой + тесты фокуса | `Modal`/`useDialogA11y` (начальный фокус, Tab-ловушка, возврат фокуса), текст-подпись в `TestQuestionModal`, `closeOnBackdrop={false}` | `BackdropLockNote` (`role="note"` + иконка `Info`, `aria-hidden`) — подпись в `TestQuestionModal`; 6 тестов: подпись+иконка, клик по фону не закрывает, фокус на «Закрыть», Tab/Shift+Tab заперты, Escape и крестик возвращают фокус на триггер |
| У-107 | ✅ паритет проверен тестом | `nav-config.ts` (общий список), `Sidebar` и `MobileNav` берут пункты оттуда, «Ещё» с поиском на обеих платформах | `nav-parity.test.tsx`: 4 нижних пункта = первые 4 пункта сайдбара в том же порядке; набор достижимых href студента одинаков (20 шт.) на десктопе и телефоне; поиск «библиотек» в «Ещё» даёт одинаковый результат |

## Файлы

Новые:

- `src/lib/confirmPolicy.ts`, `src/lib/__tests__/confirm-policy.test.ts` (8 тестов)
- `src/lib/foreignEdit.ts`, `src/lib/__tests__/foreign-edit.test.ts` (10 тестов)
- `src/components/ui/ActionFlow.tsx`, `src/components/ui/__tests__/action-flow.test.tsx` (4 теста)
- `src/components/ui/BackdropLockNote.tsx`
- `src/components/ui/__tests__/confirm-undo-default.test.tsx` (1 тест)
- `src/components/admin/__tests__/test-question-modal-b224.test.tsx` (6 тестов)
- `src/components/layout/__tests__/nav-parity.test.tsx` (3 теста)
- `src/components/schedule/__tests__/homework-reschedule-undo.test.tsx` (3 теста)
- `tools/ops/ux-invariants-audit.mjs` — опись инвариантов по коду (запуск: `node tools/ops/ux-invariants-audit.mjs`)

Изменённые (точечно):

- `src/components/ui/index.ts` — экспорт `useActionFlow` и `BackdropLockNote`
- `src/components/ui/ConfirmDialog.tsx` — позиция undo-тоста над нижним меню на телефоне
- `src/components/admin/tests-hub/TestQuestionModal.tsx` — подпись про фон заменена на `BackdropLockNote`
- `src/components/schedule/HomeworkPlanner.tsx` — undo после переноса срока
- `src/components/schedule/useSchedulePage.ts` — `rescheduleHomework` возвращает `r.ok` (строк в файле 505 ≤ baseline 506)

## Проверки

- `npx vitest run` по 7 новым файлам: **35/35** (confirm-policy 8, foreign-edit 10, action-flow 4, confirm-undo-default 1, test-question-modal-b224 6, nav-parity 3, homework-reschedule-undo 3).
- Плюс смежные существующие (action-feedback, confirm-dialog-undo, confirm-dialog-a11y, modal-a11y, modal-consumers, primitives, audit-rollback-confirm, mobilenav, nav-routes): вместе **78/78 в 15 файлах**.
- `node --test` 7 архитектурных тестов: **27/27**.
- `cd workers/api && npx tsc -p tsconfig.json --noEmit`: чисто.
- `npm run typecheck`: единственная ошибка — `src/lib/materialVersions.ts(165,39)` (незакоммиченный файл пака 14, не мой); в моих файлах ошибок нет.
- `node tools/ops/ux-invariants-audit.mjs`: все примитивы на месте; у У-200 потребителей в экранах пока нет (`ActionFeedback`/`useActionFlow` — примитивы общего слоя), у `undo()` — `HomeworkPlanner` и `ActionFlow`.

## Что осталось

- У-200: массовое подключение `useActionFlow`/`ActionFeedback` в экранах (по одному экрану за проход) — следующий шаг; сейчас примитив готов и покрыт тестами.
- У-202: `isForeignRecord`/`foreignEditVerdict` пока не подключены к серверным/админским проверкам владельца — модуль готов для использования в панелях, где персонал правит чужие записи.
