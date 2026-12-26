/**
 * GET /api/v1/progress/mastery?subject=<id|slug>&limit=50
 *
 * Мастерство по вопросам после последнего завершённого полного теста + очередь
 * отработки + входные данные для плана (почему тема в плане и что делать).
 * Только чтение: попытки и ответы пользователя, вопросы и темы.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { loadMastery, loadAttempts } from "../lib/mastery-source";
import { pickSourceAttempt, type AttemptInput } from "../lib/mastery";

const progressMastery = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Сколько последних попыток читать только для выбора предмета (без фильтра). */
const SUBJECT_DISCOVERY_ATTEMPTS = 30;

progressMastery.get("/mastery", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  // У authenticated нет SELECT на test_attempts (42501 на проде) — историю
  // попыток читает серверный клиент, но всегда с фильтром user_id из JWT.
  const readDb = createServiceClient(c.env) ?? supabase;
  const subjectParam = String(c.req.query("subject") || "").trim();
  const rawLimit = Number(c.req.query("limit"));
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.trunc(rawLimit))) : 50;
  const now = new Date().toISOString();
  try {
    let subject: { id: string; slug: string | null; name: string | null } | null = null;
    if (subjectParam) {
      const base = supabase.from("subjects").select("id,slug,name");
      const byId = UUID.test(subjectParam);
      const { data, error } = await (byId ? base.eq("id", subjectParam) : base.eq("slug", subjectParam)).maybeSingle();
      if (error) throw error;
      if (!data) {
        const { body, status } = fail("SUBJECT_NOT_FOUND", "Предмет не найден", 404, rid);
        return c.json(body, status as 404);
      }
      subject = { id: String(data.id), slug: data.slug ?? null, name: data.name ?? null };
    }

    // Без явного предмета берём предмет последнего полного теста: смешивать
    // мастерство разных дисциплин в одном ответе было бы враньём.
    let recentAttempts: AttemptInput[] | null = null;
    if (!subject) {
      recentAttempts = await loadAttempts(readDb, user.id, { attemptsLimit: SUBJECT_DISCOVERY_ATTEMPTS });
      const picked = pickSourceAttempt(recentAttempts);
      // Предмет берём у выбранной попытки: и полный тест, и запасная последняя
      // попытка привязаны к предмету через tests.subject_id.
      const pickedSubjectId = picked?.attempt.subject_id ?? null;
      if (pickedSubjectId) {
        const { data } = await supabase.from("subjects").select("id,slug,name").eq("id", pickedSubjectId).maybeSingle();
        subject = data ? { id: String(data.id), slug: data.slug ?? null, name: data.name ?? null } : null;
      }
    }

    // loadMastery исторически читает попытки с фильтром по предмету и лимитом
    // по умолчанию (60), а не 30 последних без фильтра, нужных лишь для выбора
    // предмета выше. Если первое чтение вернуло меньше лимита, в нём лежит вся
    // история пользователя — фильтруем её в памяти и второй раз test_attempts
    // не читаем; иначе добираем ровно тот набор, что loadMastery читал сам.
    const subjectId = subject?.id ?? null;
    const attempts = recentAttempts && recentAttempts.length < SUBJECT_DISCOVERY_ATTEMPTS
      ? (subjectId ? recentAttempts.filter((attempt) => attempt.subject_id === subjectId) : recentAttempts)
      : await loadAttempts(readDb, user.id, { subjectId });
    const mastery = await loadMastery(readDb, user.id, { subjectId, limit, now, attempts });
    return c.json(ok({
      generated_at: now,
      subject,
      source_attempt_id: mastery.source.attempt_id,
      since: mastery.source.since,
      source_kind: mastery.source.kind,
      source_test: {
        id: mastery.source.test_id,
        title: mastery.source.test_title,
        percent: mastery.source.percent,
        questions: mastery.source.questions,
      },
      summary: mastery.summary,
      topics: mastery.topics,
      plan: mastery.plan,
      queue: mastery.queue,
    }, rid));
  } catch (error) {
    console.error("[progress:mastery]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Мастерство недоступно", 503, rid);
    return c.json(body, status as 503);
  }
});

export default progressMastery;
