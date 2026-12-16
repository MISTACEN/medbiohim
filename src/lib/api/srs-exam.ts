/**
 * Exam Scheduler для SRS (У-799): отдельным модулем, чтобы не растить
 * features-api.ts (он ровно в лимите 600 строк) и не добавлять групп endpoint'ов
 * в замыкание чужих страниц.
 */
import { api } from "./client";

export type SrsExamPlan = {
  date: string;
  subject_slug?: string | null;
  days: number;
  total: number;
  to_move: number;
  moved?: number;
  per_day: number;
  max_per_day: number;
};

export async function srsExamPlanPreview(date: string, subjectSlug?: string) {
  const q = new URLSearchParams({ date });
  if (subjectSlug) q.set("subject_slug", subjectSlug);
  return api<SrsExamPlan>(`/srs/exam-plan?${q.toString()}`);
}

export async function srsExamPlanApply(date: string, subjectSlug?: string) {
  return api<SrsExamPlan>("/srs/exam-plan", {
    method: "POST",
    body: JSON.stringify(subjectSlug ? { date, subject_slug: subjectSlug } : { date }),
  });
}
