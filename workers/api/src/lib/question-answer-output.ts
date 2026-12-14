import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";
import { canAdminister, callerRoles, hasCapability } from "./permissions.ts";

export async function mayIncludeQuestionAnswer(db: any, userId: string): Promise<boolean> {
  try {
    const roles = await callerRoles(db, userId);
    return canAdminister(roles) || hasCapability(roles, "teacher.content.manage");
  } catch {
    return false;
  }
}

/**
 * QA-15: список банка отдаётся студенту, поэтому поля собираются белым списком,
 * а не спредом строки из БД: `answer`, `options` и `explanation` в ответ не
 * попадают ни при какой форме вопроса. `has_answer` — единственный производный
 * признак: он нужен бейджу «без эталона» и не раскрывает сам эталон.
 */
export function publicQuestionRow(row: any, includeAnswer: boolean) {
  const normalized = normalizeQuestion({ type: row?.type, text: row?.text, answer: row?.answer, options: row?.options }, { extractTextOptions: true });
  const base: Record<string, unknown> = {
    id: row?.id,
    text: normalized.text,
    stem: normalized.text,
    subject_id: row?.subject_id ?? null,
    type: normalized.type,
    difficulty: row?.difficulty ?? null,
    is_published: row?.is_published === true,
    source_item_id: row?.source_item_id ?? null,
    has_answer: Boolean(String(row?.answer ?? "").trim()),
  };
  // Поля приходят не во всех выборках (ветка с несколькими subject их не читает).
  if (row?.module_id !== undefined) base.module_id = row.module_id;
  if (row?.topic_id !== undefined) base.topic_id = row.topic_id;
  // Картинка вопроса (B-280): без неё фото-вопросы нерешаемы.
  if (row?.media !== undefined) base.media = row.media;
  // Источник вопроса (B-276): «составлено по лекции» должно быть видно студенту,
  // а не только в реестре — иначе пометка живёт в базе и никому не помогает.
  if (row?.provenance_source !== undefined) base.provenance_source = row.provenance_source;
  if (!includeAnswer) return base;
  return {
    ...base,
    answer: normalized.answer || null,
    answer_display: normalized.answer_display || "",
    options: publicOptions(normalized, true),
    is_closed: normalized.is_closed,
    allow_multiple: normalized.allow_multiple,
    requires_order: normalized.order_indexes.length > 0,
    correct_keys: normalized.correct_keys,
    // Шаблоны ответа — часть эталона: без них админский редактор показывал
    // пустые поля и сохранение стирало шаги/признаки.
    answer_pattern: row?.answer_pattern ?? null,
    solution_steps: row?.solution_steps ?? null,
    has_answer: Boolean(String(normalized.answer || "").trim()),
  };
}

export function miniQuizCheckResult(isCorrect: boolean | null, correctIndexes: number[], normalized: any, revealAnswers: boolean) {
  // `answer_hidden` — не косметика: без него клиент трактует null как «эталона нет
  // в банке» и показывает студенту ложное сообщение во время контрольной.
  return {
    is_correct: revealAnswers ? isCorrect : null,
    ...(revealAnswers
      ? {
          correct_indexes: correctIndexes,
          correct_keys: normalized.correct_keys,
          answer_display: normalized.answer_display,
        }
      : { answer_hidden: true }),
  };
}
