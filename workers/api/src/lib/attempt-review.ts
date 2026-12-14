/**
 * Сборка разбора завершённой попытки (идея У-747) — без Hono и без БД.
 *
 * Логика вынесена из маршрута, чтобы её можно было проверить тестом на фикстурах:
 * именно здесь решается, что студент увидит после сдачи — состав вопросов (по
 * снимку попытки, а не по текущему тесту), эталон, свой ответ и вердикт.
 *
 * Правила, которые нельзя потерять при правках:
 * - состав берётся из `question_snapshot`: преподаватель мог отредактировать
 *   тест после сдачи, и разбор не должен «поехать» на новый состав;
 * - порядок — как в снимке, а не как в базе (`order_index` мог измениться);
 * - у вопроса без эталона эталон не выдумывается: `answer` остаётся null, а
 *   вызывающий помечает такой вопрос `answer_status = missing`;
 * - ответ и вердикт студента приходят только из `test_answers` этой попытки.
 */

import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";
import { matchRightChoices } from "../routes/tests/matching-payload";
import { uniqueMedia, type MediaLike } from "./media-dedup";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** id вопросов из снимка попытки: массив строк или массив объектов с `id`. */
export function snapshotQuestionIds(snapshot: unknown): string[] {
  if (!Array.isArray(snapshot)) return [];
  const out: string[] = [];
  for (const item of snapshot) {
    const value = typeof item === "string"
      ? item
      : item && typeof item === "object"
        ? (item as Record<string, unknown>).id ?? (item as Record<string, unknown>).question_id
        : null;
    const id = String(value ?? "").trim().toLowerCase();
    if (UUID.test(id)) out.push(id);
  }
  return out;
}

export type ReviewAnswerRow = {
  question_id: string;
  answer_text: string | null;
  is_correct: boolean | null;
  score?: number | null;
  grading_feedback?: string | null;
};

/**
 * Ответ студента в читаемом виде.
 *
 * Раннер отправлял на сервер ключ варианта (`А`, `b`, `3`), а не подпись: в
 * старых попытках `answer_text` — это ключ. В разборе студент должен видеть тот
 * же текст, что был на экране, поэтому ключ подменяем на подпись варианта.
 * Мультивыбор приходит через запятую — раскрываем каждую часть.
 */
export function displayAnswer(raw: string | null, options: Array<{ key: string; label: string }>): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const byKey = new Map(options.map((option) => [String(option.key).trim().toLowerCase(), option.label]));
  const parts = text.split(/[,;|]/).map((part) => part.trim()).filter(Boolean);
  const mapped = parts.map((part) => byKey.get(part.toLowerCase()) ?? part);
  return mapped.join(", ");
}

export type ReviewQuestion = Record<string, unknown> & {
  id: string;
  is_correct: boolean | null;
  user_answer: string | null;
};

/**
 * Вопросы попытки с эталоном и ответом студента.
 *
 * `links` — строки `test_questions` с вложенным `question` (как в банке теста).
 */
export function buildReviewQuestions(
  links: any[],
  answers: ReviewAnswerRow[],
  snapshotIds: string[] = [],
): ReviewQuestion[] {
  const answerByQuestion = new Map<string, ReviewAnswerRow>(
    (answers || []).map((row) => [String(row.question_id).toLowerCase(), row]),
  );
  const rank = new Map<string, number>(snapshotIds.map((id, index) => [id, index]));
  const out: ReviewQuestion[] = [];

  for (const link of links || []) {
    const q = Array.isArray(link?.question) ? link.question[0] : link?.question;
    if (!q || q.is_published !== true || q.archived_at != null) continue;
    const qid = String(q.id).toLowerCase();
    // Снимок попытки — источник правды: добавленный позже вопрос в разбор не идёт.
    if (rank.size && !rank.has(qid)) continue;

    const rawOptions: any[] = Array.isArray(q.options) ? q.options : [];
    const rightOptions = rawOptions.filter((option) => String(option?.side ?? "") === "right");
    const leftOptions = rightOptions.length
      ? rawOptions.filter((option) => String(option?.side ?? "") !== "right")
      : rawOptions;
    const normalized = normalizeQuestion({
      type: q.type,
      text: q.text,
      answer: q.answer,
      options: leftOptions,
    }, { extractTextOptions: true });
    const matchRight = matchRightChoices(normalized.type, q.id, normalized.answer, rightOptions);
    const row = answerByQuestion.get(qid);
    const options = publicOptions(normalized, true) as Array<{ key: string; label: string; correct?: boolean }>;

    out.push({
      id: q.id,
      type: normalized.type,
      text: normalized.text,
      body: normalized.text,
      is_closed: normalized.is_closed,
      options,
      option_count: normalized.options.length,
      multi: normalized.order_indexes.length > 0 ? false : normalized.allow_multiple,
      requires_order: normalized.order_indexes.length > 0,
      answer: normalized.answer || null,
      answer_display: normalized.answer_display || "",
      answer_indexes: normalized.correct_indexes,
      answer_status: q.answer_status ?? null,
      explanation: q.explanation == null ? null : String(q.explanation),
      media: uniqueMedia(q.media as MediaLike[] | null),
      ...(matchRight ? { match_right: matchRight } : {}),
      user_answer: displayAnswer(row?.answer_text ?? null, options),
      is_correct: row?.is_correct ?? null,
      score: row?.score ?? null,
      grading_feedback: row?.grading_feedback ?? null,
      answered: Boolean(row),
    } as ReviewQuestion);
  }

  if (rank.size) {
    out.sort((a, b) => (rank.get(a.id.toLowerCase()) ?? 0) - (rank.get(b.id.toLowerCase()) ?? 0));
  }
  return out;
}
