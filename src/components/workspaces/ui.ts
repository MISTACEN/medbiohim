/**
 * Рабочие пространства: мелкие помощники представления (OS-PERSONAL-SPACE, pack-276).
 *
 * Здесь только то, что нужно сразу нескольким компонентам: текст ошибки из
 * конверта `ApiResult` и классы бейджа типа пространства.
 */
import type { WorkspaceKind } from "@/lib/api/workspaces";

/**
 * Текст ошибки API: `message` из конверта или запасной текст.
 * Принимает любой результат (`ok: true | false`, `null`, `undefined`) — вызывать
 * можно и в ветке успеха, где `data` неожиданно пуста.
 */
export function errorMessage(
  result: { ok: boolean; error?: { message?: string; code?: string } } | null | undefined,
  fallback: string,
): string {
  return result?.error?.message || fallback;
}

/** Классы бейджа типа пространства (личное / учебное / групповое). */
export function kindChipClass(kind: WorkspaceKind): string {
  if (kind === "group") return "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]";
  if (kind === "subject") return "bg-[var(--primary-soft)] text-[var(--primary)]";
  return "bg-[var(--border)] text-[var(--muted)]";
}
