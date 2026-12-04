/**
 * Алиас /gigachat/chat/completions (совместимость со старым примером
 * GIGACHAT_FALLBACK_BASE_URL в docs/DEPLOY-LAYERO.md). Канонический маршрут —
 * POST /chat/completions.
 */
import { createRelay } from "../../../../lib/relay.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return createRelay().chat(request);
}
