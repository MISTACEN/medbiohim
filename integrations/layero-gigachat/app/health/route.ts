/** GET /health — живость прокси. Секретов и состояния upstream не раскрывает. */
import { createRelay } from "../../lib/relay.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Response {
  return createRelay().health();
}
