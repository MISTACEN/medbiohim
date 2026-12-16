/**
 * У-804: версии и откат учебного вопроса — клиент API админки.
 *
 * Отдельным модулем (как srs-exam.ts): страница редактора вопроса не обязана
 * импортировать весь @/lib/api, а запросы идут через реестр endpoints.admin.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { QuestionDiffRow } from "@/shared/questions/question-versions";

export type QuestionVersionItem = {
  id: string;
  version_no: number | null;
  source: string | null;
  actor_user_id?: string | null;
  actor_name?: string | null;
  created_at: string | null;
  note?: string | null;
  published: boolean;
  restorable: boolean;
  changes: QuestionDiffRow[];
};

export type QuestionVersionsData = {
  items: QuestionVersionItem[];
  total: number;
};

/** История версий одного вопроса: снимки журнала + diff «версия → сейчас». */
export function questionVersions(questionId: string) {
  return api<QuestionVersionsData>(endpoints.admin.questionVersions(questionId));
}

/** Восстановить вопрос из версии (существующий откат журнала, только админ). */
export function restoreQuestionVersion(versionId: string) {
  return api<{ rolled_back: boolean; id: string; version_id: string }>(endpoints.admin.dbAuditRollback(versionId), {
    method: "POST",
    body: "{}",
  });
}
