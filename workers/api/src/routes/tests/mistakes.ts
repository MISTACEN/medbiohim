/**
 * У-752: дневник ошибок — журнал всех неверных ответов студента.
 *
 * GET /tests/mistakes?subject_id=&from=&to=&limit=&offset=
 *
 * Источник — `test_answers` (неверный вердикт `is_correct = false`) вместе с
 * `test_attempts` (владелец и тест) и `questions` (текст вопроса). Читаем
 * сервисным клиентом с явным фильтром `test_attempts.user_id = текущий`:
 * у роли authenticated нет SELECT на `test_attempts`, а чужие ответы не должны
 * выбираться вовсе. Наружу отдаём только свои строки и без эталона.
 *
 * Фильтры серверные: предмет (`subject_id`), даты (`from`/`to`, ГГГГ-ММ-ДД по
 * UTC) и страницы (`limit` ≤ 100, `offset`). Ответ — как у соседних маршрутов:
 * `ok({ items, total, limit, offset, has_more, subjects })`.
 */
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { UUID, invalid } from "./shared";

import type { TestsRouter } from "./types";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type AnyRow = Record<string, any>;

function nested(value: any): AnyRow | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value && typeof value === "object" ? value : null;
}

/** Проверяет, что строка — настоящая календарная дата (2026-02-31 отвергаем). */
function validDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function registerMistakesRoutes(tests: TestsRouter) {
  tests.get("/mistakes", requireAuth, async (c) => {
    const rid = requestId();
    const user = c.get("user");
    const readDb = createServiceClient(c.env) ?? c.get("supabase");
    const subjectId = String(c.req.query("subject_id") || "").trim();
    const from = String(c.req.query("from") || "").trim();
    const to = String(c.req.query("to") || "").trim();

    let limit = DEFAULT_LIMIT;
    const rawLimit = c.req.query("limit");
    if (rawLimit !== undefined && rawLimit !== "") {
      const value = Number(rawLimit);
      if (!Number.isInteger(value) || value < 1) return invalid(c, rid, "limit должен быть целым числом от 1");
      limit = Math.min(value, MAX_LIMIT);
    }
    let offset = 0;
    const rawOffset = c.req.query("offset");
    if (rawOffset !== undefined && rawOffset !== "") {
      const value = Number(rawOffset);
      if (!Number.isInteger(value) || value < 0) return invalid(c, rid, "offset должен быть неотрицательным целым числом");
      offset = value;
    }
    if (subjectId && !UUID.test(subjectId)) return invalid(c, rid, "Некорректный ID предмета");
    if (from && !validDate(from)) return invalid(c, rid, "Дата «с» должна быть в формате ГГГГ-ММ-ДД");
    if (to && !validDate(to)) return invalid(c, rid, "Дата «по» должна быть в формате ГГГГ-ММ-ДД");
    if (from && to && from > to) return invalid(c, rid, "Дата «с» не может быть позже даты «по»");

    try {
      let query: any = readDb
        .from("test_answers")
        .select(
          "id,attempt_id,question_id,answer_text,is_correct,score,grading_status,graded_at,"
          + "test_attempts!inner(id,user_id,test_id,started_at,finished_at,"
          + "tests!inner(id,title,subject_id,subjects(name)))",
          { count: "exact" },
        )
        .eq("test_attempts.user_id", user.id)
        .eq("is_correct", false);
      if (subjectId) query = query.eq("test_attempts.tests.subject_id", subjectId);
      // В test_answers нет created_at: время ответа — graded_at (может быть null
      // у ручной проверки; такие строки без дат не выкидываем, просто идут в конце).
      if (from) query = query.gte("graded_at", `${from}T00:00:00.000Z`);
      if (to) query = query.lte("graded_at", `${to}T23:59:59.999Z`);
      query = query
        .order("graded_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(offset, offset + limit - 1);

      const { data, error, count } = await query;
      if (error) throw error;
      const rows: AnyRow[] = Array.isArray(data) ? data : [];

      // Текст вопроса — вторым запросом: в снимке попытки он может быть старее
      // банка, но для журнала ошибок нужен читаемый текст, а не только id.
      const questionIds = [...new Set(rows.map((row) => String(row.question_id || "")).filter((id) => UUID.test(id)))];
      const questionById = new Map<string, AnyRow>();
      if (questionIds.length) {
        try {
          const { data: questions } = await readDb
            .from("questions")
            .select("id,text,type,is_published,archived_at")
            .in("id", questionIds)
            .limit(questionIds.length);
          for (const question of (questions || []) as AnyRow[]) {
            questionById.set(String(question.id), question);
          }
        } catch {
          // Без текста журнал всё равно отдаёт ошибку — только с пустым prompt.
        }
      }

      const items = rows.map((row) => {
        const attempt = nested(row.test_attempts);
        const test = nested(attempt?.tests);
        const subject = nested(test?.subjects);
        const question = questionById.get(String(row.question_id || ""));
        // Черновой (is_published=false) и архивный вопрос не отдают формулировку
        // студенту: запись журнала остаётся (свой неверный ответ и тест видны),
        // но текст вопроса пустой.
        const hiddenQuestion = Boolean(question) && (question?.is_published === false || Boolean(question?.archived_at));
        return {
          id: String(row.id || ""),
          attempt_id: String(row.attempt_id || attempt?.id || ""),
          question_id: String(row.question_id || ""),
          question_text: hiddenQuestion ? "" : String(question?.text || ""),
          question_type: question?.type ? String(question.type) : null,
          answer_text: row.answer_text == null ? "" : String(row.answer_text),
          score: row.score == null ? null : Number(row.score),
          grading_status: row.grading_status == null ? null : String(row.grading_status),
          graded_at: row.graded_at ?? null,
          test_id: String(attempt?.test_id || test?.id || ""),
          test_title: String(test?.title || ""),
          subject_id: test?.subject_id ? String(test.subject_id) : null,
          subject_name: String(subject?.name || ""),
          attempt_started_at: attempt?.started_at ?? null,
          attempt_finished_at: attempt?.finished_at ?? null,
        };
      });

      const total = typeof count === "number" ? count : items.length;
      const subjectMap = new Map<string, string>();
      for (const item of items) {
        if (item.subject_id && !subjectMap.has(item.subject_id)) {
          subjectMap.set(item.subject_id, item.subject_name || "Предмет");
        }
      }
      const subjects = Array.from(subjectMap, ([id, name]) => ({ id, name }));

      return c.json(ok({
        items,
        total,
        limit,
        offset,
        has_more: offset + items.length < total,
        subjects,
      }, rid));
    } catch (error) {
      console.error("[tests:mistakes]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "Дневник ошибок временно недоступен", 503, rid);
      return c.json(body, status as 503);
    }
  });
}
