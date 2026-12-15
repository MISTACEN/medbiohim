import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAdmin, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { AI_DAILY_LIMITS } from "../lib/ai-usage";
import { explainHelpfulness } from "../lib/ai-help";

/**
 * Админская сводка журнала ИИ (миграция `20261115_ai_call_log.sql`).
 *
 * Считает не воркер: агрегаты по дням, функциям, провайдерам, моделям и
 * маршрутам собирает SQL-функция, иначе пришлось бы тянуть тысячи строк.
 * Журнал закрыт RLS без политик, поэтому читаем сервисным клиентом, а доступ
 * к маршруту дополнительно ограничен ролью admin.
 */
const adminAiUsage = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/**
 * Строки для метрики полезности: объяснения из журнала и ответы по тем же
 * вопросам. Сбой любого из двух запросов не ломает сводку — метрика необязательна.
 */
async function explainHelpfulnessSince(service: any, days: number) {
  try {
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const { data: calls, error } = await service
      .from("ai_call_log")
      .select("user_id,created_at,metadata")
      .eq("route", "POST /ai/explain")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) {
      console.error("[admin:ai-usage:help]", error.message || error);
      return null;
    }
    const rows = ((calls || []) as any[])
      .map((row) => ({
        user_id: row.user_id,
        question_id: row.metadata?.question_id ?? null,
        created_at: row.created_at,
      }))
      .filter((row) => row.question_id);
    if (!rows.length) return { calls: 0, helped: 0, checked: 0, rate: null };

    const questionIds = [...new Set(rows.map((row) => String(row.question_id)))];
    const userIds = [...new Set(rows.map((row) => String(row.user_id)).filter(Boolean))];
    // Ответы приходят из двух мест: попытки тестов (там есть is_correct) и
    // практикум (там верность видна по уровню уверенности: «воспроизвожу» и
    // «применяю» ставятся только верным ответом). Без практикума метрика
    // пропускала бы все ответы в тренажёре.
    const users = userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"];
    const [testAnswers, practiceRows] = await Promise.all([
      service
        .from("test_preparation_results")
        .select("user_id,question_id,is_correct,answered_at")
        .in("question_id", questionIds)
        .in("user_id", users)
        .not("answered_at", "is", null)
        .limit(20000),
      service
        .from("user_question_states")
        .select("user_id,question_id,confidence,confidence_updated_at")
        .in("question_id", questionIds)
        .in("user_id", users)
        .not("confidence_updated_at", "is", null)
        .limit(20000),
    ]);
    if (testAnswers.error) {
      console.error("[admin:ai-usage:help:answers]", testAnswers.error.message || testAnswers.error);
      return null;
    }
    const answers = [
      ...((testAnswers.data || []) as any[]),
      ...((practiceRows.data || []) as any[]).map((row) => ({
        user_id: row.user_id,
        question_id: row.question_id,
        is_correct: row.confidence === "reproduce" || row.confidence === "apply",
        answered_at: row.confidence_updated_at,
      })),
    ];
    return explainHelpfulness(rows, answers);
  } catch (error) {
    console.error("[admin:ai-usage:help]", error instanceof Error ? error.message : String(error));
    return null;
  }
}

adminAiUsage.get("/ai-usage", requireAdmin, async (c) => {
  const rid = requestId();
  const requested = Number(c.req.query("days") || 7);
  const days = Number.isFinite(requested) ? Math.min(90, Math.max(1, Math.round(requested))) : 7;
  const service = createServiceClient(c.env);
  if (!service) {
    const { body, status } = fail(
      "AI_USAGE_UNAVAILABLE",
      "Журнал ИИ-вызовов требует SUPABASE_SERVICE_ROLE_KEY",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
  try {
    const { data, error } = await service.rpc("medbiohim_ai_call_stats", { p_days: days });
    if (error) throw error;
    // Том III (MVP): помогает ли разбор — «открыл совет → ответил верно после».
    // Считаем по журналу объяснений и ответам тех же студентов по тем же вопросам.
    const help = await explainHelpfulnessSince(service, days);
    return c.json(ok({ days, limits: AI_DAILY_LIMITS, stats: data ?? null, explain_help: help }, rid));
  } catch (error) {
    console.error("[admin:ai-usage]", error instanceof Error ? error.message : String(error));
    const { body, status } = fail("AI_USAGE_UNAVAILABLE", "Не удалось прочитать журнал ИИ-вызовов", 503, rid);
    return c.json(body, status as 503);
  }
});

export default adminAiUsage;
