# Единый ИИ-репетитор — контракт (задача 105, пакет 15)

**Статус:** v1.0, черновик. Реализованы чистые модули в `src/shared/ai/`:
`unified-tutor.ts`, `source-conflicts.ts`, `source-refs.ts`, `methodical-sources.ts`.
Маршруты воркера ещё не переведены на контракт — точки вставки перечислены в §5.

## 1. Один вход для всех поверхностей

`buildUnifiedTutorTurn(input)` — единственная точка сборки хода репетитора.
Поверхность (`surface`) задаёт только контекст и формулировку задания; правила
тьютора, режим, область поиска и политика источников — общие.

| Поверхность | Старые входы | Что подставляется |
|---|---|---|
| `question` | `explain`, `breakdown` | текст вопроса, варианты, разбор |
| `lecture` | `preset`, `lecture` | тема/лекция + фрагмент материала |
| `test` | `mistake`, `oral`, `oral-check` | вопрос теста, ответ студента, эталон, пояснение кафедры |
| `library` | — | вопрос + методички/библиотека как источники |
| `study` | `assistant`, `context_scope=study` | срез учебного состояния, без RAG и интернета |
| `free` | `chat`, `call` | свободный вопрос |

Режим: `precise` (temperature 0.2) по умолчанию, `fast` (0.5) — только при явном
запросе. Неизвестная поверхность сводится к `free`.

## 2. Контекст предмета, темы и вопроса

Поля входа: `subjectSlug`, `subjectName`, `topicKey`, `topicTitle`,
`lectureTitle`, `question`, `questionId`, `questionText`, `options`,
`studentAnswer`, `correctAnswer`, `explanation`, `excerpt`, `materialsCount`.

Область поиска материалов (`retrieval.scope`):

- `study` — поверхность `study` или `context_scope=study`; материалы курса не
  подмешиваются;
- `subject` — есть `subjectSlug`; поиск идёт по предмету;
- `none` — предмета нет; материалы курса не подмешиваются (как в `lib/ai-scope.ts`).

Пользовательское сообщение собирается из контекста (предмет, тема, лекция),
блока вопроса и фрагмента материала, обрезается по `TUTOR_CONTEXT_LIMIT = 4000`.

## 3. Политика источников

Приоритет: материалы курса и методички → библиотека → интернет
(`AUTHORITY_WEIGHT`: 50 / 40 / 25 / 10).

`materialsCount < 2` (или не передан как достаточный) — «мало материалов»:
`allowWebSearch = true`, в системный промпт добавляется правило честно сказать
об этом и предложить поиск в интернете. Для `study` поиск в интернете всегда
выключен.

## 4. Ссылки на источники и противоречия

- Формат ссылки: `[N] (Тип) Название — ссылка`, типы: `lecture`, `methodical`,
  `library`, `web`, `course`, `colloquium`, `other` (`source-refs.ts`).
- Валидатор `validateAnswerSources(text, refs)` ловит сноски без источника
  (`[7]`), скобки-слова (`[Soi]`) и ответ без единой сноски.
- `sanitizeAnswerCitations` вырезает скобки-слова и (опционально) номера без
  источника.
- Противоречия (`source-conflicts.ts`): `resolveConflicts(sources)` →
  `{ positions, priority, conflict, needsWebSearch }`; ни одна позиция не
  отбрасывается, приоритет — у курса/методички; при равном весе или нехватке
  материалов `needsWebSearch = true`.
- `compareSources` группирует утверждения по темам; `formatConflictContext`
  даёт готовый блок для system-prompt («покажи обе позиции, назови источники,
  приоритет курса»).
- Методички и библиотека (`methodical-sources.ts`):
  `selectMethodicalSources({docs, query, subjectSlug, limit})` — отбор
  фрагментов с основами слов, idf, приоритетом названия и порогом;
  `buildMethodicalBlock(hits)` — нумерованный блок для system-prompt.

## 5. Точки вставки в существующий код

1. `workers/api/src/routes/ai/chat.ts` — после `buildLectureContext` вызывать
   `buildMethodicalBlock(selectMethodicalSources(...))`, добавить хвост блока к
   `systemSections`; ссылки отдавать через `buildSourceList`.
2. `workers/api/src/routes/ai/chat.ts` — перед `formatAnswer` прогонять
   `validateAnswerSources` и `sanitizeAnswerCitations(result.text, refs, { dropUnknown: true })`.
3. `workers/api/src/routes/ai/explain.ts` и `breakdown.ts` — заменить локальные
   промпты на `buildUnifiedTutorTurn({ legacy: "explain" | "breakdown", ... })`.
4. `src/lib/mistake-tutor.ts` — `buildMistakePrompt` может делегировать в
   `buildUnifiedTutorTurn({ legacy: "mistake", ... })` (поверхность `test`).
5. Клиентский `src/components/tutor/useTutorChat.ts` — при споре источников
   показывать обе позиции (данные уже есть в `positions`).
