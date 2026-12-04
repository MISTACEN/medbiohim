/**
 * POST /chat/completions — прокси чата GigaChat (docs/DEPLOY-LAYERO.md, C1).
 *
 * Воркер присылает Authorization: Bearer ... и JSON-тело; прокси требует
 * x-relay-secret, пересылает на gigachat.devices.sberbank.ru/api/v1 и
 * возвращает тело и код Сбера без изменений.
 */
import { createRelay } from "../../../lib/relay.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return createRelay().chat(request);
}
