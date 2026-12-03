/**
 * Версия снимка попытки диагностикума.
 *
 * До ответа студент видит чистый скан без подписей (`preparation.imageCleanUrl`),
 * после ответа — подписанный (`preparation.imageUrl`), чтобы эталон можно было
 * сверить с картинкой. Если чистого скана у карточки нет, публичный маршрут
 * `trainers/feed/:id/image` сам отдаст подписанный: `variant=clean` — это
 * предпочтение, а не требование.
 */
export function attemptImageVariant(answeredAt: string | null | undefined): "clean" | null {
  return answeredAt ? null : "clean";
}
