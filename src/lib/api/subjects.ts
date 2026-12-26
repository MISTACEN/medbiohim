/**
 * Предметы, группы, темы и учебные планы (TECH-AUDIT-PLAN-2026-10-27 §6, D5).
 */
import { api } from "./client";
import { apiCached } from "./cache";
import { filterSafe, isSubjectCard } from "@/lib/guards";
import { endpoints } from "../endpoints";
import type { SubjectListData } from "./types";

export async function listSubjects(course?: number, semester?: number, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (course != null) q.set("course", String(course));
  if (semester != null) q.set("semester", String(semester));
  const r = await apiCached<SubjectListData>(endpoints.subjects.list(q.toString() || undefined), options);
  if (r?.ok && r.data) r.data = { ...r.data, items: filterSafe(r.data?.items, isSubjectCard) };
  return r;
}
export async function listGroups(includeInactive = false) { return api<any>(endpoints.subjects.groups(includeInactive ? "include_inactive=1" : undefined)); }
/** CURR-API-UI: позиции учебного плана (pack-213). Ответ — `{ positions: [...] }`. */
export async function listCurriculumPlan(course?: number, semester?: number, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (course != null) q.set("course", String(course));
  if (semester != null) q.set("semester", String(semester));
  return apiCached<any>(endpoints.subjects.curriculumPlan(q.toString() || undefined), options);
}
/** Админский справочник предметов: с архивными строками (для восстановления). */
export async function listSubjectsAdmin() { return api<any>(endpoints.subjects.list("include_inactive=1")); }
export async function groupMembers(id: string) { return api<any>(endpoints.subjects.groupMembers(id)) as any; }
export async function addGroupMember(id: string, payload: { email?: string; user_id?: string }) { return api<any>(endpoints.subjects.groupMembers(id), { method: "POST", body: JSON.stringify(payload) }) as any; }
export async function removeGroupMember(id: string, userId: string) { return api<any>(endpoints.subjects.groupMember(id, userId), { method: "DELETE" }) as any; }
/** Полное управление группой: название, код, курс, год поступления, поток, семестр, активность. */
export async function patchGroup(id: string, payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.groupDetail(id), { method: "PATCH", body: JSON.stringify(payload) }) as any; }
/** Участник группы: роль (student/starosta), подгруппа, персональная заморозка курса. */
export async function patchGroupMember(id: string, userId: string, payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.groupMember(id, userId), { method: "PATCH", body: JSON.stringify(payload) }) as any; }
export async function getSubject(id: string, options: RequestInit = {}) { return apiCached<any>(endpoints.subjects.detail(id), options); }
/** План предмета с личным прогрессом по темам: статус, счётчики тестов/вопросов, даты занятий. */
export async function getSubjectPlanProgress(id: string, options: RequestInit = {}) {
  const clean = String(id ?? "").trim();
  if (!clean) return { ok: false as const, error: { code: "VALIDATION_ERROR", message: "subject id required" }, requestId: "client" };
  return apiCached<any>(endpoints.subjects.planProgress(clean), options);
}
/** Личная отметка по теме: status (pending/in_progress/passed/failed/retake_needed), grade, note, attempts. */
export async function setTopicProgress(topicId: string, patch: { status?: string; grade?: string | null; note?: string | null; attempts?: number }, options: RequestInit = {}) {
  const clean = String(topicId ?? "").trim();
  if (!clean) return { ok: false as const, error: { code: "VALIDATION_ERROR", message: "topic id required" }, requestId: "client" };
  return api<any>(endpoints.subjects.topicProgress(clean), { ...options, method: "PATCH", body: JSON.stringify(patch) });
}
export async function getCurriculum() { return api<any>(endpoints.subjects.curriculum()); }
export async function getSubjectGradebook(id: string, options: RequestInit = {}): Promise<any> {
  const clean = String(id ?? "").trim();
  if (!clean) return { ok: false, error: { code: "VALIDATION_ERROR", message: "subject id required" }, requestId: "client" };
  return api(endpoints.subjects.gradebook(clean), options) as any;
}
export async function getSubjectPlan(slug: string, course?: number | null, semester?: number | null, options: RequestInit = {}): Promise<any> {
  const clean = String(slug ?? "").trim();
  if (!clean) return { ok: false, error: { code: "VALIDATION_ERROR", message: "subject slug required" }, requestId: "client" };
  const q = new URLSearchParams();
  if (course != null) q.set("course", String(course));
  if (semester != null) q.set("semester", String(semester));
  return apiCached(endpoints.subjects.subjectPlan(clean, q.toString() || undefined), options) as any;
}

/**
 * У-387: планы нескольких предметов одним запросом (главная: вместо N вызовов
 * одиночного эндпоинта плана). Курс и семестр едут с каждым слагом, потому что у
 * предметов дня они могут различаться. Ответ — `items: [{ slug, plan, ... }]`.
 */
export async function getSubjectPlansBulk(
  targets: Array<{ slug?: string | null; course?: number | null; semester?: number | null }>,
  options: RequestInit = {},
): Promise<any> {
  const specs = [...new Set(
    targets
      .filter((target) => String(target?.slug || "").trim())
      .map((target) => {
        const slug = String(target.slug).trim().toLowerCase();
        if (target.course == null && target.semester == null) return slug;
        return `${slug}:${target.course ?? ""}:${target.semester ?? ""}`;
      }),
  )].slice(0, 8);
  if (!specs.length) return { ok: true as const, data: { items: [] }, requestId: "client" };
  return apiCached(endpoints.subjects.subjectPlansBulk(specs), options) as any;
}
/**
 * Каталог предметов для селектов и подсказок.
 *
 * У-388: каталог предметов и общий список предметов отдавали почти одно и то же,
 * поэтому главная и каталог делали два запроса за одним списком. Каталог теперь
 * производная от общего списка — один запрос на страницу, плюс он попадает в
 * общий `apiCached` и in-flight склейку. Форма ответа сохранена: `items` с
 * `name`/`slug` и добавленными `title`/`course`.
 */
export async function listSubjectsCatalog(..._args: any[]): Promise<any> {
  const options = (_args[0] as RequestInit | undefined) ?? {};
  const result: any = await listSubjects(undefined, undefined, options);
  if (!result?.ok) return result;
  const items = Array.isArray(result.data?.items) ? result.data.items : [];
  return {
    ...result,
    data: {
      ...result.data,
      items: items.map((item: any) => ({
        ...item,
        title: item.short_name || item.name || "",
        course: item.course_number ?? null,
      })),
    },
  };
}
export async function createGroup(payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.groups(), { method: "POST", body: JSON.stringify(payload) }) as any; }
export async function createSubject(payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.list(), { method: "POST", body: JSON.stringify(payload) }) as any; }
export async function updateGroup(id: string, payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.groupDetail(id), { method: "PATCH", body: JSON.stringify(payload) }) as any; }
export async function updateSubject(id: string, payload: Record<string, unknown>): Promise<any> { return api(endpoints.subjects.detail(id), { method: "PATCH", body: JSON.stringify(payload) }) as any; }
export async function deleteGroup(id: string): Promise<any> { return api(endpoints.subjects.groupDetail(id), { method: "DELETE" }) as any; }
export async function deleteSubject(id: string): Promise<any> { return api(endpoints.subjects.detail(id), { method: "DELETE" }) as any; }

/** Пирамида знаний: установка уровня темы (1/2/3/null) — только админ. */
export async function setTopicPyramid(topicId: string, level: number | null): Promise<any> {
  return api(endpoints.subjects.pyramid(topicId), { method: 'PATCH', body: JSON.stringify({ knowledge_level: level }) }) as any;
}
