"use client";

/**
 * URL снимка текущей попытки диагностикума.
 *
 * Картинка берётся по id попытки, а не карточки: задание больше не отдаёт
 * `image_card_id` (по нему /trainers/feed/:id называл препарат, то есть ответ
 * до ответа). Владение и саму карточку проверяет сервер в
 * `/diagnosticum/attempt/:id/image`, поэтому дополнительный fetch не нужен:
 * путь можно ставить в `src` сразу.
 */
export function useDiagnosticumImage(attemptId: string | null | undefined): string | null {
  if (!attemptId) return null;
  return `/api/v1/diagnosticum/attempt/${encodeURIComponent(attemptId)}/image`;
}
