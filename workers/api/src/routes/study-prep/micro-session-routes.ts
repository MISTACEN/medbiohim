/**
 * Микро-сессия дня (У-753): «5 вопросов» вместо цели «пройди 2 045».
 *
 * Настройки лежат в user_preferences.preferences.daily_micro_session
 * ({ enabled, size }) рядом с daily_goal_questions — отдельной таблицы нет.
 * Прогресс и серия считаются из test_answers (graded_at) по тем же правилам,
 * что и дневная цель (lib/study-daily): вопрос — это пара attempt_id:question_id,
 * пустой ответ (просмотр эталона) и непроверенные строки не считаются.
 *
 * GET   /study-prep/micro-session — прогресс за сегодня, серия и настройки
 * PATCH /study-prep/micro-session — включить/выключить и выбрать размер 3/5/10
 *
 * Ответы RLS прячет от пользователя для незавершённых попыток (политика
 * *_owner_after_submit), поэтому читаем их служебным клиентом — как /summary:
 * наружу уходят только счётчики по своим строкам, содержимое ответов — нет.
 */
import { Hono } from "hono";
import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import {
  STREAK_HISTORY_DAYS,
  computeStreak,
  dayKey,
  dayStartIso,
  shiftDay,
} from "../../lib/study-daily";

const microSession = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** Размер микро-сессии: три варианта, как 10/20/40 у дневной цели. */
export const MICRO_SESSION_OPTIONS = [3, 5, 10] as const;
export const DEFAULT_MICRO_SESSION_SIZE = 5;

const ANSWERS_LIMIT = 5000;

export type MicroSessionSettings = { enabled: boolean; size: number };

function optionOrNull(value: unknown): number | null {
  const numeric = Number(value);
  return (MICRO_SESSION_OPTIONS as readonly number[]).includes(numeric) ? numeric : null;
}

/** preferences.daily_micro_session → настройки; мусор и пустое — значения по умолчанию. */
export function normalizeMicroSession(value: unknown): MicroSessionSettings {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    enabled: raw.enabled !== false,
    // Строка "5" из старых настроек тоже годится: Number("5") === 5.
    size: optionOrNull(raw.size) ?? DEFAULT_MICRO_SESSION_SIZE,
  };
}

/** Размер из тела PATCH: только 3/5/10; null — невалидно. */
export function normalizeMicroSessionSize(value: unknown): number | null {
  return optionOrNull(value);
}

/** Ключ вопроса «попытка:вопрос»; пустой ответ (просмотр эталона) → "" — не считается. */
export function answerKeyOf(row: any): string {
  if (!row || !row.question_id) return "";
  const text = row.answer_text;
  const empty = typeof text === "string" ? text.trim().length === 0 : text === null || text === undefined;
  if (empty) return "";
  return `${String(row.attempt_id || "")}:${String(row.question_id)}`;
}

function gradedRows(data: any[] | null | undefined): any[] {
  return (data || []).filter((row: any) => Boolean(row?.graded_at));
}

function answeredKeys(rows: any[], day?: string): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) {
    const key = answerKeyOf(row);
    if (!key) continue;
    if (day && dayKey(row.graded_at) !== day) continue;
    keys.add(key);
  }
  return keys;
}

export type MicroProgress = {
  target: number;
  /** Сколько вопросов отвечено сегодня (может быть больше размера). */
  answered: number;
  remaining: number;
  percent: number;
  completed: boolean;
};

/** Прогресс микро-сессии: перевыполнение не даёт больше 100 %. */
export function microProgress(answered: number, size: number): MicroProgress {
  const target = optionOrNull(size) ?? DEFAULT_MICRO_SESSION_SIZE;
  const total = Math.max(0, Math.floor(Number(answered) || 0));
  const counted = Math.min(total, target);
  return {
    target,
    answered: total,
    remaining: Math.max(0, target - total),
    percent: target > 0 ? Math.round((counted / target) * 100) : 0,
    completed: total >= target,
  };
}

export type MicroStreak = {
  current: number;
  longest: number;
  /** Закрыта ли микро-сессия сегодня. */
  today_completed: boolean;
  last_completed: string | null;
  /** Сколько дней в окне закрыли микро-сессию. */
  completed_days: number;
};

/**
 * Серия микро-сессий: день засчитан, когда сегодня отвечено не меньше `size`
 * разных вопросов. Считается по всей истории окна (STREAK_HISTORY_DAYS), чтобы
 * «лучшая серия» не зависела от дня открытия карточки.
 */
export function microStreakFrom(rows: any[], size: number, today: string): MicroStreak {
  const target = optionOrNull(size) ?? DEFAULT_MICRO_SESSION_SIZE;
  const perDay = new Map<string, Set<string>>();
  for (const row of rows || []) {
    const day = dayKey(row?.graded_at);
    const key = answerKeyOf(row);
    if (!day || !key) continue;
    const bucket = perDay.get(day) || new Set<string>();
    bucket.add(key);
    perDay.set(day, bucket);
  }
  const completedDays = new Set<string>();
  for (const [day, keys] of perDay) {
    if (keys.size >= target) completedDays.add(day);
  }
  const streak = computeStreak(completedDays, today);
  const sorted = [...completedDays].sort();
  return {
    current: streak.current,
    longest: streak.longest,
    today_completed: streak.today_active,
    last_completed: sorted.length ? sorted[sorted.length - 1] : null,
    completed_days: completedDays.size,
  };
}

/** Общая часть ответа GET и PATCH: настройки + прогресс дня + серия. */
export function buildMicroPayload(rows: any[], settings: MicroSessionSettings, today: string) {
  const answered = answeredKeys(rows, today).size;
  return {
    enabled: settings.enabled,
    size: settings.size,
    options: [...MICRO_SESSION_OPTIONS],
    today: microProgress(answered, settings.size),
    streak: microStreakFrom(rows, settings.size, today),
  };
}

function readPreferences(data: any): Record<string, any> {
  return data?.preferences && typeof data.preferences === "object" ? data.preferences : {};
}

microSession.get("/micro-session", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  const reader = createServiceClient(c.env) || db;
  const today = dayKey(new Date());
  const historyStart = shiftDay(today, -STREAK_HISTORY_DAYS);
  try {
    const [prefsResult, answersResult] = await Promise.all([
      db.from("user_preferences").select("preferences").eq("user_id", user.id).maybeSingle(),
      reader
        .from("test_answers")
        .select("attempt_id,question_id,answer_text,graded_at,test_attempts!inner(user_id)")
        .eq("test_attempts.user_id", user.id)
        .gte("graded_at", dayStartIso(historyStart))
        .limit(ANSWERS_LIMIT),
    ]);
    const failure = prefsResult.error || answersResult.error;
    if (failure) throw failure;

    const preferences = readPreferences(prefsResult.data);
    const settings = normalizeMicroSession(preferences.daily_micro_session);
    const rows = gradedRows(answersResult.data);
    return c.json(
      ok({ date: today, timezone: "UTC", ...buildMicroPayload(rows, settings, today) }, rid),
    );
  } catch (error) {
    console.error("[study-prep:micro-session]", error);
    const { body, status } = fail(
      "MICRO_SESSION_ERROR",
      "Не удалось собрать микро-сессию",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
});

microSession.patch("/micro-session", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  const reader = createServiceClient(c.env) || db;
  let body: any = {};
  try {
    body = await c.req.json();
  } catch {
    // пустое тело ниже даст 422 — это ожидаемый путь ошибки, не падение
  }

  const hasSize = body?.size !== undefined;
  const hasEnabled = body?.enabled !== undefined;
  if (!hasSize && !hasEnabled) {
    const { body: errBody, status } = fail(
      "VALIDATION_ERROR",
      `Укажите size — одно из значений: ${MICRO_SESSION_OPTIONS.join(", ")} — или enabled (true/false)`,
      422,
      rid,
    );
    return c.json(errBody, status as 422);
  }

  let nextSize: number | null = null;
  if (hasSize) {
    nextSize = normalizeMicroSessionSize(body.size);
    if (nextSize === null) {
      const { body: errBody, status } = fail(
        "VALIDATION_ERROR",
        `Размер микро-сессии — одно из значений: ${MICRO_SESSION_OPTIONS.join(", ")} вопросов`,
        422,
        rid,
      );
      return c.json(errBody, status as 422);
    }
  }
  if (hasEnabled && typeof body.enabled !== "boolean") {
    const { body: errBody, status } = fail(
      "VALIDATION_ERROR",
      "Поле enabled — true или false",
      422,
      rid,
    );
    return c.json(errBody, status as 422);
  }

  const today = dayKey(new Date());
  const historyStart = shiftDay(today, -STREAK_HISTORY_DAYS);
  try {
    const { data: current, error: readError } = await db
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) throw readError;

    const existing = readPreferences(current);
    const previous = normalizeMicroSession(existing.daily_micro_session);
    const stored = existing.daily_micro_session && typeof existing.daily_micro_session === "object"
      ? existing.daily_micro_session
      : {};
    const next: MicroSessionSettings = {
      enabled: hasEnabled ? body.enabled === true : previous.enabled,
      size: nextSize !== null ? nextSize : previous.size,
    };
    const { error: writeError } = await db.from("user_preferences").upsert(
      {
        user_id: user.id,
        // Остальные ключи настроек сохраняем: upsert не должен затирать чужие поля.
        preferences: { ...existing, daily_micro_session: { ...stored, ...next } },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (writeError) throw writeError;

    const { data: answers, error: answersError } = await reader
      .from("test_answers")
      .select("attempt_id,question_id,answer_text,graded_at,test_attempts!inner(user_id)")
      .eq("test_attempts.user_id", user.id)
      .gte("graded_at", dayStartIso(historyStart))
      .limit(ANSWERS_LIMIT);
    if (answersError) throw answersError;

    const rows = gradedRows(answers);
    return c.json(
      ok({ date: today, timezone: "UTC", ...buildMicroPayload(rows, next, today) }, rid),
    );
  } catch (error) {
    console.error("[study-prep:micro-session:patch]", error);
    const { body: errBody, status } = fail(
      "MICRO_SESSION_SAVE_ERROR",
      "Не удалось сохранить микро-сессию",
      503,
      rid,
    );
    return c.json(errBody, status as 503);
  }
});

export default microSession;
