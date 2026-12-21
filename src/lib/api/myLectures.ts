/** Авторские занятия: обычный пользователь работает только со своими лекциями. */
import { api } from "./client";
import { endpoints } from "../endpoints";

export async function listMyLectures(subjectId?: string): Promise<any> {
  const base = endpoints.content.myLectures();
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  return api(base + query) as any;
}

export async function createMyLecture(payload: Record<string, unknown>): Promise<any> {
  return api(endpoints.content.myLectures(), { method: "POST", body: JSON.stringify(payload) }) as any;
}

export async function updateMyLecture(id: string, payload: Record<string, unknown>): Promise<any> {
  return api(endpoints.content.myLecture(id), { method: "PATCH", body: JSON.stringify(payload) }) as any;
}

export async function deleteMyLecture(id: string): Promise<any> { return api(endpoints.content.myLectureDelete(id), { method: "DELETE" }); }

export async function publishMyLecture(id: string): Promise<any> {
  return api(endpoints.content.myLecturePublish(id), { method: "POST", body: "{}" }) as any;
}

// ── OS-CAT-06: версии и сообщения об ошибках ────────────────────────────────

/** История версий своей лекции (свежие сверху). */
export async function listMyLectureVersions(id: string, full = false): Promise<any> {
  const path = endpoints.content.myLectureVersions(id) + (full ? "?full=1" : "");
  return api(path) as any;
}

/** Откатить лекцию к версии version_no (только автор). */
export async function restoreMyLectureVersion(id: string, versionNo: number): Promise<any> {
  return api(endpoints.content.myLectureVersionRestore(id), { method: "POST", body: JSON.stringify({ version_no: versionNo }) }) as any;
}

/** Сообщить об ошибке в своей лекции: { kind?: "error"|"outdated"|"duplicate"|"abuse"|"other", message }. */
export async function reportMyLecture(id: string, payload: { kind?: string; message: string }): Promise<any> {
  return api(endpoints.content.myLectureReport(id), { method: "POST", body: JSON.stringify(payload) }) as any;
}

/** Свои сообщения об ошибках (staff видит все). */
export async function listMyLectureReports(): Promise<any> {
  return api(endpoints.content.myLectureReports()) as any;
}
