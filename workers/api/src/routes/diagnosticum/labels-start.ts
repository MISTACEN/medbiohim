/**
 * Запись попытки режима «Подписи (выбор)».
 *
 * Вынесено из `index.ts`, чтобы маршрутный файл оставался в бюджете: сам
 * маршрут решает, какую карточку показывать, а здесь — только вставка строки
 * попытки с ключом ответа (в браузер ключ не уходит).
 */
import type { AuthVariables } from "../../middleware/auth";
import { isConstraintViolation, isMissingTable } from "./shared";
import type { LabelsQuestion } from "./labels";

type Client = AuthVariables["supabase"];

export type StartLabelsResult =
  | { ok: true; attempt_id?: string; created_at?: string }
  | { ok: false; code: "NOT_MIGRATED" | "DB_UNAVAILABLE"; message: string };

/** Вставляет попытку; миграционные ошибки отдаются отдельным кодом, а не «БД лежит». */
export async function startLabelsAttempt(
  client: Client,
  userId: string,
  built: LabelsQuestion,
): Promise<StartLabelsResult> {
  const insert = await client
    .from("diagnosticum_attempts")
    .insert({
      user_id: userId,
      mode: "labels",
      section: built.section,
      guide_key: built.guideKey,
      card_id: built.question.image_card_id,
      question: built.question,
      answers: built.answers,
    })
    .select("id,created_at")
    .single();

  if (insert.error) {
    if (isMissingTable(insert.error)) {
      return {
        ok: false,
        code: "NOT_MIGRATED",
        message: "Диагностикум ещё не подключён: нужна миграция попыток",
      };
    }
    // 23514: ограничение режимов ещё не расширено миграцией.
    if (isConstraintViolation(insert.error)) {
      return {
        ok: false,
        code: "NOT_MIGRATED",
        message: "Новый режим ещё не включён: нужна миграция режимов диагностикума",
      };
    }
    return { ok: false, code: "DB_UNAVAILABLE", message: "Не удалось начать задание" };
  }

  return { ok: true, attempt_id: insert.data?.id, created_at: insert.data?.created_at };
}
