/**
 * Алиас /gigachat/oauth: в docs/DEPLOY-LAYERO.md базовый URL прокси одно время
 * записывали как https://<app>.layero.app/gigachat. Оба варианта ведут в один
 * и тот же обработчик; канонический — POST /oauth.
 */
import { createRelay } from "../../../lib/relay.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return createRelay().oauth(request);
}
