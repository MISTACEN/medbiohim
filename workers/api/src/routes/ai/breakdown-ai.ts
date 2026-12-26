/**
 * Один вызов модели для полного разбора.
 *
 * Вынесен отдельным модулем, чтобы тесты подменяли ровно этот край: поднимать
 * в node:test весь стек провайдеров (внешние API + Workers AI) незачем, а
 * считать вызовы модели нужно точно — «второй POST не должен тратить квоту».
 */
import type { Env } from "../../env";
import type { AiUsageContext } from "../../lib/ai-usage";
import { trackedGeneration } from "./helpers";
import type { ChatMessage } from "./helpers";

export type GeneratedBreakdown = {
  text: string;
  provider: string;
  model: string;
};

/** Разбор пишется один раз на вопрос: температура низкая, провайдер — авто. */
export const BREAKDOWN_TEMPERATURE = 0.25;

export async function generateBreakdown(
  env: Env,
  messages: ChatMessage[],
  usage: AiUsageContext,
  ctx?: ExecutionContext,
): Promise<GeneratedBreakdown> {
  const result = await trackedGeneration(env, messages, "auto", BREAKDOWN_TEMPERATURE, usage, undefined, undefined, undefined, undefined, ctx);
  return { text: String(result.text ?? ""), provider: String(result.provider ?? ""), model: String(result.model ?? "") };
}
