/**
 * Изображение задания по id попытки.
 *
 * Зачем отдельный маршрут: задание уходит в браузер без `image_card_id`, потому
 * что по id карточки `/trainers/feed/:id` называет препарат — это и есть ответ
 * в режиме «определи препарат». Клиент знает только попытку, а карточку
 * (колонка `card_id`) читает сервер после проверки владельца.
 *
 * Байты проксируются, а не редиректятся: 302 выдал бы id карточки в `Location`,
 * и утечка вернулась бы через заголовок.
 */
import { Hono } from "hono";
import { fail, requestId } from "../../lib/response";
import { createServiceClient } from "../../lib/supabase";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import type { Env } from "../../env";
import { UUID_PATTERN, loadAttempt } from "./shared";
import { attemptImageVariant } from "./image-variant";

// `diagnosticum_attempts.card_id` — text, а не uuid: id карточек банка выглядят
// как `feed-prep-bonus-ct-hyaline-cartilage-01`. UUID-шаблон отверг бы все карточки.
const CARD_ID = /^[A-Za-z0-9._:-]{1,160}$/;

const attemptImage = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

attemptImage.get("/attempt/:id/image", requireAuth, async (c) => {
  const rid = requestId();
  const attemptId = String(c.req.param("id") || "");
  if (!UUID_PATTERN.test(attemptId)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректная попытка", 422, rid);
    return c.json(body, status as 422);
  }

  const service = createServiceClient(c.env);
  if (!service) {
    const { body, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
    return c.json(body, status as 503);
  }

  // Владение проверяется внутри loadAttempt: чужая попытка неотличима от несуществующей.
  const loaded = await loadAttempt(service, attemptId, c.get("user").id);
  if ("error" in loaded) {
    const notFound = loaded.error === "NOT_FOUND";
    const { body, status } = fail(
      notFound ? "NOT_FOUND" : "DB_UNAVAILABLE",
      "Попытка не найдена",
      notFound ? 404 : 503,
      rid,
    );
    return c.json(body, status as 404 | 503);
  }

  const cardId = String(loaded.row.card_id || "");
  if (!CARD_ID.test(cardId)) {
    const { body, status } = fail("NOT_FOUND", "У задания нет изображения", 404, rid);
    return c.json(body, status as 404);
  }

  // Внутренний запрос к публичному маршруту изображения того же воркера:
  // он умеет и статику сайта, и B2/blob, и студенческие снимки.
  const target = new URL(
    `/api/v1/trainers/feed/${encodeURIComponent(cardId)}/image`,
    c.req.url,
  );
  // До ответа — чистый скан без подписей, после — подписанный. Нет чистого —
  // апстрим отдаст подписанный, поэтому отдельная проверка наличия не нужна.
  const variant = attemptImageVariant(loaded.row.answered_at);
  if (variant) target.searchParams.set("variant", variant);
  // Внутренний маршрут изображения закрыт тем же гейтом, что и остальной
  // раздел `trainers/feed`. Раньше self-fetch шёл без авторизации: воркер
  // отвечал 401, студент видел 404 «Изображение недоступно» (B-123).
  // Пробрасываем ровно те креды, с которыми пришёл запрос.
  const forwarded: Record<string, string> = { accept: "image/*" };
  const authorization = c.req.header("authorization");
  const cookie = c.req.header("cookie");
  if (authorization) forwarded.authorization = authorization;
  if (cookie) forwarded.cookie = cookie;

  const upstream = await fetch(target.toString(), {
    headers: forwarded,
    redirect: "follow",
  });
  if (!upstream.ok || !upstream.body) {
    const { body, status } = fail("NOT_FOUND", "Изображение недоступно", 404, rid);
    return c.json(body, status as 404);
  }
  return new Response(upstream.body, {
    status: 200,
    headers: {
      "content-type": upstream.headers.get("content-type") || "image/jpeg",
      // Приватно и без кеша: ответ зависит от `answered_at`, поэтому
      // закешированный «чистый» скан показывался бы и после ответа.
      "cache-control": "private, no-store",
    },
  });
});

export default attemptImage;
