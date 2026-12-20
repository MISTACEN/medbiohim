import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Пределы max_output_tokens: ниже 1 модель ничего не скажет, выше 8192 — обрезка/отказ. */
const MAX_OUTPUT_TOKENS_MIN = 1;
const MAX_OUTPUT_TOKENS_MAX = 8192;
const MAX_OUTPUT_TOKENS_DEFAULT = 2048;

/**
 * `body.max_tokens` (контракт воркера) главнее env: Vision просит 8000,
 * проверка ответа — 32, и раньше прокси резал всё до 2048. Значение вне
 * диапазона прижимается к 1..8192, отсутствие/мусор — GEMINI_MAX_OUTPUT_TOKENS
 * или 2048.
 */
function resolveMaxOutputTokens(bodyValue: unknown, envValue: string | undefined): number {
  const raw =
    typeof bodyValue === "number"
      ? bodyValue
      : typeof bodyValue === "string" && bodyValue.trim()
        ? Number(bodyValue)
        : NaN;
  if (Number.isFinite(raw)) {
    return Math.max(MAX_OUTPUT_TOKENS_MIN, Math.min(MAX_OUTPUT_TOKENS_MAX, Math.floor(raw)));
  }
  const fromEnv = Number(envValue);
  const base = Number.isFinite(fromEnv) && fromEnv > 0 ? Math.floor(fromEnv) : MAX_OUTPUT_TOKENS_DEFAULT;
  return Math.max(MAX_OUTPUT_TOKENS_MIN, Math.min(MAX_OUTPUT_TOKENS_MAX, base));
}

export async function POST(req: NextRequest) {
  const expected = process.env.GEMINI_VERCEL_PROXY_SECRET || "";
  const auth = req.headers.get("authorization") || "";
  if (!expected || auth !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const key = process.env.GEMINI_API_KEY || "";
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY is not configured on Vercel" }, { status: 503 });

  const body = await req.json().catch(() => null) as any;
  if (!body || !Array.isArray(body.messages)) {
    return NextResponse.json({ error: "messages required" }, { status: 422 });
  }

  const model = String(body.model || process.env.GEMINI_MODEL || "gemini-3.6-flash");
  const temperature = Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.4;
  const maxOutputTokens = resolveMaxOutputTokens(body.max_tokens, process.env.GEMINI_MAX_OUTPUT_TOKENS);
  let system = "";
  const input: any[] = [];
  for (const m of body.messages) {
    const role = String(m?.role || "user");
    const raw = m?.content;
    if (role === "system") {
      system += (system ? "\n" : "") + (typeof raw === "string" ? raw : "");
      continue;
    }

    // Accept both plain text and multimodal content parts.
    // This must be an explicit async loop: Array.flatMap() does not await async callbacks.
    const parts: any[] = [];

    if (Array.isArray(raw)) {
      for (const part of raw) {
        if (part?.type === "text") {
          parts.push({ type: "text", text: String(part.text || "") });
          continue;
        }

        if (part?.type === "image_url") {
          const url =
            typeof part?.image_url === "string"
              ? part.image_url
              : String(part?.image_url?.url || "");

          if (url.startsWith("data:")) {
            const match = url.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              parts.push({
                type: "image",
                mime_type: match[1],
                data: match[2],
              });
            }
            continue;
          }

          if (url) {
            try {
              const imageResponse = await fetch(url);
              if (imageResponse.ok) {
                const mime =
                  imageResponse.headers.get("content-type") || "image/jpeg";
                const bytes = Buffer.from(await imageResponse.arrayBuffer());

                parts.push({
                  type: "image",
                  mime_type: mime,
                  data: bytes.toString("base64"),
                });
              }
            } catch {
              // Ignore an unreachable remote image and continue processing the message.
            }
          }
        }
      }
    } else {
      parts.push({ type: "text", text: String(raw || "") });
    }

    input.push({
      type: role === "assistant" ? "model_output" : "user_input",
      content: parts,
    });
  }

  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input,
      store: false,
      generation_config: { temperature, max_output_tokens: maxOutputTokens },
      ...(system ? { system_instruction: system } : {}),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) return NextResponse.json({ error: data?.error || data }, { status: response.status });

  let text = "";
  for (const step of Array.isArray(data?.steps) ? data.steps : []) {
    if (step?.type !== "model_output") continue;
    for (const part of Array.isArray(step?.content) ? step.content : []) {
      if (part?.type === "text") text += String(part.text || "");
    }
  }
  if (!text.trim()) return NextResponse.json({ error: "Gemini returned empty content" }, { status: 502 });
  return NextResponse.json({ text: text.trim(), model });
}
