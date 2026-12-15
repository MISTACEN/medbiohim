/**
 * Ночной разбор событий AI-контура (Том III).
 *
 * Читает `ai_events` порцией, склеивает серии провалов с уже накопленными
 * подсказками (`user_question_hints`), пишет подсказки и помечает события
 * обработанными. Порция ограничена: cron не должен ни падать по таймауту, ни
 * съедать лимит запросов — что не влезло, разберётся в следующий раз.
 */
import type { Env } from "../env";
import { createServiceClient } from "../lib/supabase";
import { hintRows, wrongStreaks, type AiEventRow } from "../lib/ai-events";

const BATCH = 500;
const KEEP_PROCESSED_DAYS = 30;

export async function runAiEventSweep(env: Env): Promise<{
  pending: number;
  processed: number;
  hints: number;
  pruned: number;
}> {
  const db = createServiceClient(env);
  if (!db) return { pending: 0, processed: 0, hints: 0, pruned: 0 };

  const { data: events, error } = await db
    .from("ai_events")
    .select("id,kind,user_id,question_id,created_at")
    .is("processed_at", null)
    .order("created_at", { ascending: true })
    .limit(BATCH);
  if (error) {
    console.error("[ai-events-sweep]", error.message || error);
    return { pending: 0, processed: 0, hints: 0, pruned: 0 };
  }
  const rows = (events || []) as AiEventRow[];
  if (!rows.length) {
    const pruned = await pruneOldEvents(db);
    return { pending: 0, processed: 0, hints: 0, pruned };
  }

  // Накопленные серии по парам из этой порции: без них серия «2 подряд» не
  // соберётся, если первые провалы разобраны в предыдущий проход.
  const userIds = [...new Set(rows.map((row) => String(row.user_id)).filter(Boolean))];
  const questionIds = [...new Set(rows.map((row) => String(row.question_id)).filter(Boolean))];
  const initial: Record<string, number> = {};
  if (userIds.length && questionIds.length) {
    const { data: hints } = await db
      .from("user_question_hints")
      .select("user_id,question_id,wrong_streak")
      .in("user_id", userIds)
      .in("question_id", questionIds);
    for (const row of (hints || []) as any[]) {
      initial[`${row.user_id}|${row.question_id}`] = Number(row.wrong_streak) || 0;
    }
  }

  const streaks = wrongStreaks(rows, initial);
  const toWrite = hintRows(streaks);
  if (toWrite.length) {
    const { error: upsertError } = await db.from("user_question_hints").upsert(
      toWrite.map((row) => ({
        user_id: row.user_id,
        question_id: row.question_id,
        wrong_streak: row.wrong_streak,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "user_id,question_id" },
    );
    if (upsertError) console.error("[ai-events-sweep:hints]", upsertError.message || upsertError);
  }

  // Сбрасываем серию у тех, кого верный ответ обнулил: подсказка не должна
  // висеть после того, как студент разобрался.
  const cleared = [...streaks.values()].filter((row) => row.wrong_streak === 0);
  if (cleared.length) {
    const { error: clearError } = await db
      .from("user_question_hints")
      .delete()
      .in("user_id", [...new Set(cleared.map((row) => row.user_id))])
      .in("question_id", [...new Set(cleared.map((row) => row.question_id))]);
    if (clearError) console.error("[ai-events-sweep:clear]", clearError.message || clearError);
  }

  const ids = rows.map((row) => String(row.id)).filter(Boolean);
  if (ids.length) {
    const { error: markError } = await db
      .from("ai_events")
      .update({ processed_at: new Date().toISOString() })
      .in("id", ids);
    if (markError) console.error("[ai-events-sweep:mark]", markError.message || markError);
  }

  const pruned = await pruneOldEvents(db);
  return { pending: rows.length, processed: ids.length, hints: toWrite.length, pruned };
}

/** Очередь — телеметрия: старое разобранное не храним вечно. */
async function pruneOldEvents(db: any): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - KEEP_PROCESSED_DAYS * 86400000).toISOString();
    const { data, error } = await db
      .from("ai_events")
      .delete()
      .not("processed_at", "is", null)
      .lt("processed_at", cutoff)
      .select("id");
    if (error) {
      console.error("[ai-events-sweep:prune]", error.message || error);
      return 0;
    }
    return (data || []).length;
  } catch {
    return 0;
  }
}
