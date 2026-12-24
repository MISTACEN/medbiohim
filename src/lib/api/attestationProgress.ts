/**
 * S1-A — клиент серверного прогресса аттестаций.
 *
 * Прогресс живёт в `attestation_progress` (RLS owner-only): ключ — предмет +
 * слаг аттестации, состояние — тот же формат, что localStorage
 * (src/lib/attestation-storage.ts). Пока миграция не применена, API отвечает
 * 503 PROGRESS_NOT_MIGRATED — вызывающий код откатывается на localStorage.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { ApiResult } from "./types";

export type AttestationProgressState = {
  read?: string[];
  correct?: string[];
  tasks?: string[];
  checked?: string[];
  answers?: Record<string, number[]>;
  drafts?: Record<string, string>;
};

export function getAttestationProgress(
  subjectSlug: string,
  slug: string,
  options: RequestInit = {},
): Promise<ApiResult<{ state: AttestationProgressState; updated_at: string | null }>> {
  return api<{ state: AttestationProgressState; updated_at: string | null }>(
    endpoints.attestationProgress.get(subjectSlug, slug),
    options,
  );
}

export function saveAttestationProgress(
  subjectSlug: string,
  slug: string,
  state: AttestationProgressState,
): Promise<ApiResult<{ run: Record<string, unknown> }>> {
  return api<{ run: Record<string, unknown> }>(endpoints.attestationProgress.put(), {
    method: "PUT",
    body: JSON.stringify({ subject_slug: subjectSlug, slug, state }),
  });
}
