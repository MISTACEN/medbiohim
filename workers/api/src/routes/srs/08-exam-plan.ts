import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { loadCards } from "./shared";
import type { SrsRouter } from "./types";

/**
 * Exam Scheduler для SRS (У-799): подтянуть очередь повторов к дате экзамена
 * или коллоквиума.
 *
 * Правило: карточки, чей повтор назначен ПОСЛЕ экзамена, переносятся в окно
 * «сейчас → за 12 часов до экзамена», равномерно по дням, но не больше
 * EXAM_MAX_PER_DAY в день. Если карточек больше, чем вмещает окно при таком
 * лимите, хвост встаёт на последний день перед экзаменом — нагрузка не растёт
 * бесконечно. История не удаляется: меняется только `due_at`, попытки, ease,
 * interval и lapses остаются.
 *
 * Пересчёт при смене даты: POST повторяется с новой датой — уже перенесённые
 * карточки (due_at ≤ новый экзамен) не трогаются, а те, что снова оказались
 * после экзамена, подтягиваются заново.
 */
export const EXAM_MAX_PER_DAY = 25;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const RESERVE_BEFORE_EXAM_MS = 12 * 60 * 60 * 1000;

export type ExamPlanChange = { id: string; due_at: string };
export type ExamPlanResult = {
  days: number;
  total: number;
  to_move: number;
  per_day: number;
  changes: ExamPlanChange[];
};

/** Чистый расчёт плана: тестируется без базы. */
export function buildExamPlan(
  cards: Array<{ id?: string | null; due_at?: string | null }>,
  examDate: string,
  nowMs: number = Date.now(),
  maxPerDay: number = EXAM_MAX_PER_DAY,
): ExamPlanResult {
  const examEnd = Date.parse(examDate + "T23:59:59.000Z");
  const days = Number.isFinite(examEnd) ? Math.max(1, Math.ceil((examEnd - nowMs) / DAY_MS)) : 1;
  const after = cards
    .filter((card) => card.id && Number.isFinite(Date.parse(String(card.due_at || ""))))
    .filter((card) => Date.parse(String(card.due_at)) > examEnd)
    .sort((a, b) => Date.parse(String(a.due_at)) - Date.parse(String(b.due_at)));
  if (!after.length) return { days, total: cards.length, to_move: 0, per_day: 0, changes: [] };
  const perDay = Math.min(maxPerDay, Math.max(1, Math.ceil(after.length / days)));
  const windowEnd = examEnd - RESERVE_BEFORE_EXAM_MS;
  const span = Math.max(1, windowEnd - nowMs);
  const changes: ExamPlanChange[] = after.slice(0, 1000).map((card, index) => {
    const day = Math.min(Math.floor(index / perDay), days - 1);
    const at = new Date(nowMs + (span * (day + 1)) / days);
    return { id: String(card.id), due_at: at.toISOString() };
  });
  return { days, total: cards.length, to_move: after.length, per_day: perDay, changes };
}

async function readJson(c: any) {
  try {
    const value = await c.req.raw.clone().json();
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

async function savePlanPreference(supabase: any, userId: string, plan: Record<string, unknown>) {
  try {
    const { data } = await supabase.from("user_preferences").select("preferences").eq("user_id", userId).maybeSingle();
    const base = data?.preferences && typeof data.preferences === "object" ? data.preferences : {};
    const preferences = { ...base, srs_exam_plan: plan };
    await supabase.from("user_preferences").upsert({ user_id: userId, preferences, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  } catch (error) {
    // Настройка плана — вспомогательная: сбой записи не отменяет перенос due_at.
    console.warn("[srs:exam-plan] preference", error instanceof Error ? error.message : String(error));
  }
}

export function registerExamPlanRoutes(srs: SrsRouter) {
  srs.get("/exam-plan", requireAuth, async (c) => {
    const rid = requestId();
    const supabase = c.get("supabase");
    const date = String(c.req.query("date") || "").trim();
    const subjectSlug = String(c.req.query("subject_slug") || "").trim();
    if (!DATE_RE.test(date)) {
      const { body, status } = fail("VALIDATION_ERROR", "Укажите дату экзамена в формате ГГГГ-ММ-ДД", 422, rid);
      return c.json(body, status as 422);
    }
    if (Date.parse(date + "T23:59:59.000Z") <= Date.now()) {
      const { body, status } = fail("VALIDATION_ERROR", "Дата экзамена уже прошла", 422, rid);
      return c.json(body, status as 422);
    }
    try {
      const rows = await loadCards(supabase, c.get("user").id, 5000);
      const scoped = subjectSlug ? rows.filter((row) => String(row.subject_slug || "") === subjectSlug) : rows;
      const plan = buildExamPlan(scoped, date);
      return c.json(ok({ date, subject_slug: subjectSlug || null, days: plan.days, total: plan.total, to_move: plan.to_move, per_day: plan.per_day, max_per_day: EXAM_MAX_PER_DAY }, rid));
    } catch (error) {
      console.error("[srs:exam-plan:preview]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "SRS недоступен", 503, rid);
      return c.json(body, status as 503);
    }
  });

  srs.post("/exam-plan", requireAuth, async (c) => {
    const rid = requestId();
    const supabase = c.get("supabase");
    const userId = c.get("user").id;
    const input = await readJson(c);
    const date = String(input?.date || "").trim();
    const subjectSlug = String(input?.subject_slug || "").trim();
    if (!DATE_RE.test(date)) {
      const { body, status } = fail("VALIDATION_ERROR", "Укажите дату экзамена в формате ГГГГ-ММ-ДД", 422, rid);
      return c.json(body, status as 422);
    }
    if (Date.parse(date + "T23:59:59.000Z") <= Date.now()) {
      const { body, status } = fail("VALIDATION_ERROR", "Дата экзамена уже прошла", 422, rid);
      return c.json(body, status as 422);
    }
    try {
      const rows = await loadCards(supabase, userId, 5000);
      const scoped = subjectSlug ? rows.filter((row) => String(row.subject_slug || "") === subjectSlug) : rows;
      const plan = buildExamPlan(scoped, date);
      let moved = 0;
      for (const change of plan.changes) {
        const { error } = await supabase
          .from("srs_cards")
          .update({ due_at: change.due_at, updated_at: new Date().toISOString() })
          .eq("id", change.id)
          .eq("user_id", userId);
        if (!error) moved += 1;
      }
      await savePlanPreference(supabase, userId, { date, subject_slug: subjectSlug || null, moved, per_day: plan.per_day, max_per_day: EXAM_MAX_PER_DAY, updated_at: new Date().toISOString() });
      return c.json(ok({ date, subject_slug: subjectSlug || null, days: plan.days, total: plan.total, to_move: plan.to_move, moved, per_day: plan.per_day, max_per_day: EXAM_MAX_PER_DAY }, rid));
    } catch (error) {
      console.error("[srs:exam-plan:apply]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось пересчитать план", 503, rid);
      return c.json(body, status as 503);
    }
  });
}
