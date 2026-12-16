/**
 * У-804: версии и откат учебных вопросов.
 *
 * Чистые функции живут в `src/shared/questions/question-versions.ts`, чтобы один
 * и тот же diff считался в Worker (список версий вопроса) и в админке (панель
 * «История версий»). Здесь — точка входа для кода воркера.
 */
export {
  QUESTION_VERSION_FIELDS,
  QUESTION_FIELD_LABEL,
  QUESTION_DIFF_TEXT_LIMIT,
  snapshotQuestion,
  stableQuestionValue,
  questionFieldText,
  diffQuestion,
  isPublishedSnapshot,
  rollbackQuestionPatch,
} from "../../../../src/shared/questions/question-versions.ts";
export type { QuestionVersionField, QuestionSnapshot, QuestionDiffRow } from "../../../../src/shared/questions/question-versions.ts";
