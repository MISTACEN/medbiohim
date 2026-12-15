/**
 * GET /study-prep/summary — дневная сводка для виджета на /study:
 * серия дней, цель по вопросам и XP за сегодня.
 *
 * Источники — только существующие таблицы:
 *   test_attempts   — попытка теста делает день учебным;
 *   activity_events — повторение карточки SRS делает день учебным;
 *   test_answers    — отвеченные сегодня вопросы, вердикт и XP;
 *   user_preferences — выбранная цель (10/20/40), отдельной таблицы нет.
 *
 * PATCH /study-prep/goal — сменить цель. Пишем в preferences.daily_goal_questions,
 * остальные настройки сохраняем: upsert не должен затирать чужие ключи.
 */
import { Hono } from "hono";
import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import {
  DAILY_GOAL_OPTIONS,
  STREAK_HISTORY_DAYS,
  activeDaysFrom,
  computeStreak,
  dailyGoalOrDefault,
  dailyProgress,
  dayKey,
  dayStartIso,
  normalizeDailyGoal,
  shiftDay,
  summarizeAnswers,
  weekStartDay,
} from "../../lib/study-daily";

const dailyGoal = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const ANSWERS_LIMIT = 3000;

dailyGoal.get("/summary", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  // Ответы незавершённой попытки RLS прячет от пользователя (политика
  // *_owner_after_submit), поэтому сводку читаем служебным клиентом: наружу
  // уходят только агрегаты по своим строкам, содержимое ответов — нет.
  const reader = createServiceClient(c.env) || db;
  const now = new Date();
  const today = dayKey(now);
  const weekStart = weekStartDay(now);
  const historyStart = shiftDay(today, -STREAK_HISTORY_DAYS);
  try {
    const [attemptsResult, eventsResult, prefsResult, answersResult] = await Promise.all([
      db
        .from("test_attempts")
        .select("started_at,max_score")
        .eq("user_id", user.id)
        .gte("started_at", dayStartIso(historyStart))
        .limit(4000),
      // День засчитывается по повторению карточки; kind пишется только
      // service_role (см. lib/activity.ts), подделать его клиент не может.
      db
        .from("activity_events")
        .select("kind,created_at")
        .eq("user_id", user.id)
        .eq("kind", "srs_review")
        .gte("created_at", dayStartIso(historyStart))
        .limit(5000),
      db.from("user_preferences").select("preferences").eq("user_id", user.id).maybeSingle(),
      // В test_answers нет created_at: ответ фиксируется graded_at при проверке.
      // Незавершённые (pending) ответы в цель не входят — их ещё не проверили.
      reader
        .from("test_answers")
        .select("attempt_id,question_id,answer_text,is_correct,grading_status,graded_at,test_attempts!inner(user_id)")
        .eq("test_attempts.user_id", user.id)
        .gte("graded_at", dayStartIso(weekStart))
        .limit(ANSWERS_LIMIT),
    ]);

    const failure = attemptsResult.error || eventsResult.error || prefsResult.error || answersResult.error;
    if (failure) throw failure;

    const activeDays = activeDaysFrom(attemptsResult.data || [], eventsResult.data || []);
    const streak = computeStreak(activeDays, today);

    const weekRows = (answersResult.data || []).filter((row: any) => Boolean(row?.graded_at));
    const todayRows = weekRows.filter((row: any) => String(row.graded_at) >= dayStartIso(today));
    const todayStats = summarizeAnswers(todayRows);
    const weekStats = summarizeAnswers(weekRows);

    const preferences = (prefsResult.data?.preferences && typeof prefsResult.data.preferences === "object")
      ? prefsResult.data.preferences
      : {};
    const target = dailyGoalOrDefault(preferences.daily_goal_questions);
    const progress = dailyProgress(todayStats.answered, target);

    return c.json(
      ok(
        {
          date: today,
          timezone: "UTC",
          streak: {
            current: streak.current,
            longest: streak.longest,
            today_active: streak.today_active,
            last_active: streak.last_active,
          },
          goal: {
            target: progress.target,
            options: DAILY_GOAL_OPTIONS,
            answered: progress.answered,
            correct: todayStats.correct,
            counted: progress.counted,
            remaining: progress.remaining,
            percent: progress.percent,
            met: progress.met,
          },
          xp: {
            today: todayStats.xp,
            week: weekStats.xp,
            correct_today: todayStats.correct,
            wrong_today: todayStats.wrong,
          },
        },
        rid,
      ),
    );
  } catch (error) {
    console.error("[study-prep:summary]", error);
    const { body, status } = fail("SUMMARY_ERROR", "Не удалось собрать дневную сводку", 503, rid);
    return c.json(body, status as 503);
  }
});

dailyGoal.patch("/goal", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  let body: any = {};
  try {
    body = await c.req.json();
  } catch {
    // пустое тело ниже даст 422 — это ожидаемый путь ошибки, не падение
  }
  const target = normalizeDailyGoal(body?.goal ?? body?.daily_goal_questions);
  if (!target) {
    const { body: errBody, status } = fail(
      "VALIDATION_ERROR",
      `Цель дня — одно из значений: ${DAILY_GOAL_OPTIONS.join(", ")} вопросов`,
      422,
      rid,
    );
    return c.json(errBody, status as 422);
  }
  try {
    const { data: current, error: readError } = await db
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) throw readError;
    const existing = (current?.preferences && typeof current.preferences === "object") ? current.preferences : {};
    const { error: writeError } = await db.from("user_preferences").upsert(
      {
        user_id: user.id,
        preferences: { ...existing, daily_goal_questions: target },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (writeError) throw writeError;
    return c.json(ok({ goal: target, options: DAILY_GOAL_OPTIONS }, rid));
  } catch (error) {
    console.error("[study-prep:goal]", error);
    const { body: errBody, status } = fail("GOAL_SAVE_ERROR", "Не удалось сохранить цель дня", 503, rid);
    return c.json(errBody, status as 503);
  }
});

export default dailyGoal;
