import type { Env } from "../env";
import { createServiceClient } from "./supabase";

/**
 * Сколько вопросов темы студент уже закрыл верно.
 *
 * Считается SQL-функцией `questions_topic_progress` (миграция
 * 20261213160000): она джойнит `user_question_states` с `questions` и
 * группирует по теме. Ошибку глушим и возвращаем null — «не посчитали»
 * честнее, чем ноль, который в интерфейсе читается как «ничего не решено».
 *
 * SEC-004 (26.12): RPC вызывается только сервисным клиентом
 * (`createServiceClient`), без fallback на user-клиент. Нет сервисного
 * ключа — fail-closed: null, как при ошибке RPC.
 */
export async function topicProgressBySubject(
  env: Env,
  subjectId: string,
  userId: string,
): Promise<Map<string, number> | null> {
  const db = createServiceClient(env);
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("questions_topic_progress", {
      p_subject: subjectId,
      p_user: userId,
    });
    if (error) {
      console.error("[questions:topics:progress]", error);
      return null;
    }
    return new Map<string, number>(
      ((data || []) as any[]).map((row: any) => [String(row.topic_id), Number(row.solved) || 0]),
    );
  } catch (error) {
    console.error("[questions:topics:progress]", error);
    return null;
  }
}
