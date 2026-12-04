/**
 * POST /oauth — прокси OAuth GigaChat (docs/DEPLOY-LAYERO.md, C1).
 *
 * Воркер присылает те же заголовки (Authorization: Basic, RqUID) и form-тело
 * scope=..., что отправил бы в Сбер сам. Прокси требует x-relay-secret и
 * пересылает запрос на ngw.devices.sberbank.ru:9443, возвращая ответ Сбера
 * как есть (включая access_token и expires_at).
 */
import { createRelay } from "../../lib/relay.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return createRelay().oauth(request);
}
