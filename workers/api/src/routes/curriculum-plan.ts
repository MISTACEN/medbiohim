import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { slugVariants } from "./subjects";

/**
 * Каталог по учебному плану (CURR-02).
 *
 * Отдаёт позиции `public.curriculum_plan` — в отличие от `GET /subjects`:
 *  - не требует `subjects.is_active` (97 позиций плана лежат на неактивных строках);
 *  - не режет позиции без слага (фильтр `!slug` из subjects.ts);
 *  - не склеивает дубли по слагу/названию (одна дисциплина бывает в 2–5 семестрах);
 *  - возвращает пустые позиции (`subject_id = null` или контейнер без контента).
 *
 * Статус наполнения (`content_status`) считается по контейнеру `subject_id`:
 *  - `empty`   — нет ни тестов, ни материалов, ни лекций, ни экзаменационных вопросов
 *                (или контейнера нет вовсе);
 *  - `full`    — есть все три ядра каталога: опубликованные тесты, материалы и лекции;
 *  - `partial` — есть что-то одно/два из перечисленного.
 * Всё считается четырьмя агрегатными выборками (не N+1): tests, materials,
 * exam_questions, histology_lectures.
 */

const curriculumPlan = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const PLAN_COLS =
  "id,specialty_slug,stream,course_number,semester,position_key,name,control_type,lecture_hours,practice_hours,self_study_hours,total_hours,credits,order_index,is_active,subject_id";
const SUBJECT_COLS = "id,name,slug,is_active,color_hex";

const SLUG_RE = /^[A-Za-z0-9_.-]{1,100}$/;
const STREAM_COMMON = new Set(["null", "common", "none", "shared", "all"]);

type StreamFilter = { mode: "any" } | { mode: "null" } | { mode: "eq"; value: string };

function parseBoundedInt(raw: string | undefined, min: number, max: number): number | null | "invalid" {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < min || value > max) return "invalid";
  return value;
}

function inc(map: Map<string, number>, key: unknown) {
  const k = String(key ?? "").trim();
  if (!k) return;
  map.set(k, (map.get(k) ?? 0) + 1);
}

function contentStatus(tests: number, materials: number, lectures: number, examQuestions: number) {
  const hasContent = tests + materials + lectures + examQuestions > 0;
  if (!hasContent) return { has_content: false, content_status: "empty" as const };
  if (tests > 0 && materials > 0 && lectures > 0) return { has_content: true, content_status: "full" as const };
  return { has_content: true, content_status: "partial" as const };
}

curriculumPlan.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");

  const courseRaw = c.req.query("course");
  const semesterRaw = c.req.query("semester");
  const specialtyRaw = c.req.query("specialty");
  const streamRaw = c.req.query("stream");

  const course = parseBoundedInt(courseRaw, 1, 6);
  if (course === "invalid") {
    const { body, status } = fail("VALIDATION_ERROR", "course must be an integer 1..6", 422, rid);
    return c.json(body, status as 422);
  }
  const semester = parseBoundedInt(semesterRaw, 1, 12);
  if (semester === "invalid") {
    const { body, status } = fail("VALIDATION_ERROR", "semester must be an integer 1..12", 422, rid);
    return c.json(body, status as 422);
  }

  const specialty = String(specialtyRaw ?? "").trim();
  if (specialty && !SLUG_RE.test(specialty)) {
    const { body, status } = fail("VALIDATION_ERROR", "specialty must be a slug", 422, rid);
    return c.json(body, status as 422);
  }

  let streamFilter: StreamFilter = { mode: "any" };
  const streamText = String(streamRaw ?? "").trim();
  if (streamText) {
    if (STREAM_COMMON.has(streamText.toLowerCase())) streamFilter = { mode: "null" };
    else if (SLUG_RE.test(streamText)) streamFilter = { mode: "eq", value: streamText };
    else {
      const { body, status } = fail("VALIDATION_ERROR", "stream must be a slug or 'common'", 422, rid);
      return c.json(body, status as 422);
    }
  }

  let planRows: any[];
  try {
    let q = db
      .from("curriculum_plan")
      .select(PLAN_COLS)
      .eq("is_active", true)
      .order("course_number", { ascending: true })
      .order("semester", { ascending: true })
      .order("order_index", { ascending: true })
      .limit(500);
    if (course != null) q = q.eq("course_number", course);
    if (semester != null) q = q.eq("semester", semester);
    if (specialty) q = q.eq("specialty_slug", specialty);
    if (streamFilter.mode === "null") q = q.is("stream", null);
    else if (streamFilter.mode === "eq") q = q.eq("stream", streamFilter.value);
    const { data, error } = await q;
    if (error) throw new Error(error.message || "curriculum_plan unavailable");
    planRows = data || [];
  } catch (err) {
    console.error("[curriculum-plan]", err instanceof Error ? err.message : String(err));
    const { body, status } = fail("DB_UNAVAILABLE", "Curriculum plan unavailable", 503, rid);
    return c.json(body, status as 503);
  }

  const subjectIds = [...new Set(planRows.map((row) => String(row?.subject_id || "")).filter(Boolean))];

  const subjectsById = new Map<string, any>();
  let degraded = false;
  const testsBySubject = new Map<string, number>();
  const materialsBySubject = new Map<string, number>();
  const examQuestionsBySubject = new Map<string, number>();
  const lecturesBySlug = new Map<string, number>();

  try {
    if (subjectIds.length) {
      const { data: subjectRows, error } = await db.from("subjects").select(SUBJECT_COLS).in("id", subjectIds).limit(500);
      if (error) throw new Error(error.message || "subjects unavailable");
      for (const row of subjectRows || []) subjectsById.set(String(row.id), row);
    }

    const [testsRes, materialsRes, examRes, lecturesRes] = await Promise.all([
      db.from("tests").select("subject_id").eq("is_published", true).is("archived_at", null).limit(5000),
      db.from("materials").select("subject_id").eq("is_published", true).limit(5000),
      db.from("exam_questions").select("subject_id").eq("is_published", true).limit(5000),
      db.from("histology_lectures").select("subject_slug").eq("is_published", true).limit(2000),
    ]);

    // Счётчики контента — вспомогательные: сбой одной выборки не роняет
    // каталог плана, но честно помечается флагом degraded.
    if (testsRes?.error || materialsRes?.error || examRes?.error || lecturesRes?.error) {
      degraded = true;
      console.error("[curriculum-plan:counts]", {
        tests: testsRes?.error?.message,
        materials: materialsRes?.error?.message,
        exam_questions: examRes?.error?.message,
        lectures: lecturesRes?.error?.message,
      });
    }
    for (const row of testsRes?.data || []) inc(testsBySubject, row.subject_id);
    for (const row of materialsRes?.data || []) inc(materialsBySubject, row.subject_id);
    for (const row of examRes?.data || []) inc(examQuestionsBySubject, row.subject_id);
    for (const row of lecturesRes?.data || []) inc(lecturesBySlug, row.subject_slug);
  } catch (err) {
    degraded = true;
    console.error("[curriculum-plan:counts]", err instanceof Error ? err.message : String(err));
  }

  const items = planRows.map((row) => {
    const subjectId = row.subject_id ? String(row.subject_id) : null;
    const subject = subjectId ? subjectsById.get(subjectId) || null : null;
    const subjectSlug = String(subject?.slug || "").trim();
    const tests = subjectId ? testsBySubject.get(subjectId) || 0 : 0;
    const materials = subjectId ? materialsBySubject.get(subjectId) || 0 : 0;
    const examQuestions = subjectId ? examQuestionsBySubject.get(subjectId) || 0 : 0;
    // Лекции кафедры лежат в histology_lectures по слагу дисциплины (`organic_chemistry`
    // — алиас к `chemistry_organic_physical`), поэтому берём все варианты слага.
    const lectures = subjectSlug
      ? slugVariants(subjectSlug).reduce((sum, slug) => sum + (lecturesBySlug.get(slug) || 0), 0)
      : 0;
    const status = contentStatus(tests, materials, lectures, examQuestions);
    return {
      plan_id: String(row.id),
      position_key: row.position_key ?? null,
      specialty_slug: row.specialty_slug ?? null,
      stream: row.stream ?? null,
      course_number: row.course_number ?? null,
      semester: row.semester ?? null,
      name: row.name ?? "",
      control_type: row.control_type ?? null,
      lecture_hours: row.lecture_hours ?? null,
      practice_hours: row.practice_hours ?? null,
      self_study_hours: row.self_study_hours ?? null,
      total_hours: row.total_hours ?? null,
      credits: row.credits != null ? Number(row.credits) : null,
      order_index: row.order_index ?? null,
      subject_id: subjectId,
      subject: subject
        ? {
            id: String(subject.id),
            name: subject.name ?? "",
            slug: subject.slug ?? null,
            is_active: subject.is_active !== false,
            color_hex: subject.color_hex ?? null,
          }
        : null,
      ...status,
      tests_count: tests,
      materials_count: materials,
      lectures_count: lectures,
      exam_questions_count: examQuestions,
    };
  });

  const summary = {
    total: items.length,
    empty: items.filter((item) => item.content_status === "empty").length,
    partial: items.filter((item) => item.content_status === "partial").length,
    full: items.filter((item) => item.content_status === "full").length,
  };

  return c.json(
    ok(
      {
        items,
        count: items.length,
        summary,
        filters: {
          specialty: specialty || null,
          stream: streamFilter.mode === "eq" ? streamFilter.value : streamFilter.mode === "null" ? "common" : null,
          stream_mode: streamFilter.mode,
          course: course ?? null,
          semester: semester ?? null,
        },
        content_counts_degraded: degraded,
      },
      rid,
    ),
  );
});

export default curriculumPlan;
