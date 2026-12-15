import { describe, expect, it, vi } from "vitest";

/**
 * Журнал ИИ-вызовов обязан сохранять контекст вызова.
 *
 * Регрессия: на успешном вызове `metadata` затиралась метаданными ответа
 * провайдера (обычно `undefined`), поэтому `question_id` из контекста не попадал
 * в журнал — и метрика «открыл совет → ответил верно» видела только кэш.
 */
const rows: any[] = [];

vi.mock("../src/lib/supabase", () => ({
  createServiceClient: (env: any) => env.__client,
}));

import { withAiCall } from "../src/lib/ai-usage";

function client() {
  return {
    from: () => ({
      // `logAiCall` либо ждёт insert, либо достраивает `.select()` — фейк обязан
      // поддерживать оба пути, иначе проверка ошибки падает не по делу.
      insert: (row: any) => {
        rows.push(row);
        const chain = Promise.resolve({ data: null, error: null }) as any;
        chain.select = () => ({ maybeSingle: async () => ({ data: null, error: null }) });
        return chain;
      },
    }),
  };
}

const env = { __client: client() } as any;
const usage = { route: "POST /ai/explain", feature: "explain" as const, userId: "u1", metadata: { question_id: "q1" } };

describe("журнал ИИ: метаданные вызова", () => {
  it("question_id из контекста доживает до журнала при успехе", async () => {
    rows.length = 0;
    await withAiCall(env, usage, async () => ({ text: "ответ", provider: "groq", model: "llama" }));
    const meta = rows[0]?.metadata;
    expect(meta?.question_id).toBe("q1");
  });

  it("метаданные ответа дополняют, а не затирают контекст", async () => {
    rows.length = 0;
    await withAiCall(env, usage, async () => ({ text: "x", provider: "groq", metadata: { cache_hit: false } }));
    expect(rows[0]?.metadata).toMatchObject({ question_id: "q1", cache_hit: false });
  });

  it("провайдер и модель записываются рядом", async () => {
    rows.length = 0;
    await withAiCall(env, usage, async () => ({ text: "x", provider: "groq", model: "llama" }));
    expect(rows[0]).toMatchObject({ provider: "groq", model: "llama", outcome: "ok" });
  });

  it("ошибка по-прежнему пишется с кодом", async () => {
    rows.length = 0;
    await expect(
      withAiCall(env, usage, async () => {
        throw Object.assign(new Error("нет провайдера"), { code: "no_provider_configured" });
      }),
    ).rejects.toThrow("нет провайдера");
    // В таблицу код уходит колонкой `error_code`, а не полем `errorCode`.
    expect(rows[0]).toMatchObject({ outcome: "error", error_code: "no_provider_configured" });
  });
});
