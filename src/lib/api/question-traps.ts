/**
 * «Ловушки» по вопросу (У-781): частые неверные ответы среди студентов.
 *
 * Отдельный модуль, чтобы не растить `features-api.ts` (он ровно в лимите
 * 600 строк) и не добавлять новых групп endpoint'ов в замыкание страниц.
 * Путь берётся из реестра: `endpoints.tests.questionTraps`.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";

export type QuestionTrapItem = {
  /** Позиция варианта в текущем вопросе; null — ответ не сопоставлен с вариантом. */
  option_index: number | null;
  option_key: string | null;
  option_label: string | null;
  /** Подпись варианта (или сам ответ, если варианта не нашли). */
  answer_text: string;
  wrong_count: number;
  /** Доля от всех ответивших, 0..1. */
  share: number;
};

export type QuestionTraps = {
  question_id: string;
  answered: number;
  wrong_total: number;
  /** answered >= 5: только тогда список ловушек не пуст. */
  enough: boolean;
  traps: QuestionTrapItem[];
};

export async function getQuestionTraps(questionId: string) {
  return api<QuestionTraps>(endpoints.tests.questionTraps(questionId));
}
