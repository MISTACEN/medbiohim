"use client";

/**
 * «Объяснить с ИИ» — короткое объяснение вопроса под общим кэшем (У-772).
 *
 * Вынесено из `features-api.ts`: там файл уже на границе архитектурного
 * бюджета (600 строк), а этот вызов не относится к «фичам» банка.
 */
import { api } from "./api";

export type AiExplain = {
  text: string;
  /** Текст взят из общего кэша вопроса — модель не звали. */
  cached: boolean;
  key: string;
  stored?: boolean;
  /**
   * У-797: сколько обращений по этому вопросу уже сделано (с учётом текущего).
   * Клиент показывает рядом с кнопкой «осталось N из 3» и блокирует её на нуле.
   */
  used?: number;
  /** Предел обращений по вопросу. */
  limit?: number;
  /** Остаток обращений. */
  remaining?: number;
};

/**
 * Объяснение вопроса: промпт у всех одинаковый (вопрос + мой ответ + эталон),
 * поэтому второй студент получает готовый текст, а не новую генерацию.
 */
export async function aiExplain(input: { questionId: string; prompt: string; subjectName?: string | null }) {
  return api<AiExplain>("/ai/explain", {
    method: "POST",
    body: JSON.stringify({ question_id: input.questionId, prompt: input.prompt, subject_name: input.subjectName ?? null }),
    timeoutMs: 90000,
  });
}
