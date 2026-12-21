/** Личный банк вопросов: только свои вопросы, без модерации и публикации. */
import { api } from "./client";
import { endpoints } from "../endpoints";

export type MyBankQuestion = {
  id: string;
  text: string;
  kind: "single" | "multiple" | "open";
  options: string[];
  answer: string;
  explanation?: string;
  subject_slug?: string;
  topic?: string;
};

export async function listMyQuestions(subjectId?: string): Promise<any> {
  const base = endpoints.content.myQuestions();
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  return api(base + query) as any;
}

export async function createMyQuestion(payload: Record<string, unknown>): Promise<any> {
  return api(endpoints.content.myQuestions(), { method: "POST", body: JSON.stringify(payload) }) as any;
}

export async function updateMyQuestion(id: string, payload: Record<string, unknown>): Promise<any> {
  return api(endpoints.content.myQuestion(id), { method: "PATCH", body: JSON.stringify(payload) }) as any;
}

export async function deleteMyQuestion(id: string): Promise<any> {
  return api(endpoints.content.myQuestion(id), { method: "DELETE" }) as any;
}

// ── OS-CAT-06: версии и сообщения об ошибках ────────────────────────────────

export async function listMyQuestionVersions(id: string, full = false): Promise<any> {
  const path = endpoints.content.myQuestionVersions(id) + (full ? "?full=1" : "");
  return api(path) as any;
}

export async function restoreMyQuestionVersion(id: string, versionNo: number): Promise<any> {
  return api(endpoints.content.myQuestionVersionRestore(id), { method: "POST", body: JSON.stringify({ version_no: versionNo }) }) as any;
}

export async function reportMyQuestion(id: string, payload: { kind?: string; message: string }): Promise<any> {
  return api(endpoints.content.myQuestionReport(id), { method: "POST", body: JSON.stringify(payload) }) as any;
}

export async function listMyQuestionReports(): Promise<any> {
  return api(endpoints.content.myQuestionReports()) as any;
}
