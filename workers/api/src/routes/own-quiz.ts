/**
 * «Свой документ → тест» (идея из разбора Квизли).
 *
 * Студент приносит конспект (текст, вставленный или извлечённый из PDF на
 * клиенте) и получает 5–10 вопросов с эталоном. Генерация — на Workers AI:
 * ключей не нужно, воркер уже держит биндинг `AI`; Groq оставлен как
 * переопределение через AI_JSON_PROVIDER на случай, если модель в биндинге
 * начнёт отдавать прозу.
 *
 * Правило то же, что у card-packs: вопросы только по присланному тексту.
 * Иначе студент получает тест «по общим знаниям» и не может проверить себя
 * по своему конспекту.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { aiDailyQuota, aiQuotaMessage, logAiQuotaRejection } from "../lib/ai-usage";
import { createServiceClient } from "../lib/supabase";
// @ts-expect-error The integration module is plain JavaScript without type declarations.
import { generateAiCompletion } from "../../../../integrations/cloudflare-api/src/ai-chat.js";

const studyQuiz = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
studyQuiz.use("*", requireAuth);

const MAX_TEXT = 12000;
const MAX_QUESTIONS = 10;
/** OS-CAT-04: предмет (позиция плана) у своего теста. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseSubjectId(raw: unknown): { ok: boolean; value: string | null } {
  if (raw === undefined || raw === null || String(raw).trim() === "") return { ok: true, value: null };
  const value = String(raw).trim();
  return UUID.test(value) ? { ok: true, value } : { ok: false, value: null };
}

import { parseQuizJson, type QuizQuestion } from "./own-quiz-parse";
function openPrompt(text: string, count: number): string {
  return [
    "Ты готовишь тест по конспекту студента.",
    "СТРОГОЕ ПРАВИЛО: каждый вопрос и эталон должны опираться ДОСЛОВНО на приведённый текст.",
    "Ничего не добавляй из общих знаний. Если в тексте мало фактов — сделай меньше вопросов.",
    `Сделай ${count} открытых вопросов: студент отвечает своими словами.`,
    "К каждому вопросу дай эталон — 2–4 предложения из текста, по которым можно сверить ответ.",
    "Формат — строго JSON без markdown-обёртки:",
    '{"questions":[{"text":"вопрос","reference":"эталон из текста","explanation":"где это в тексте"}]}',
    "Вопросы только утвердительные: без «НЕ», «какой из … не», «что не относится».",
    "Спрашивай только содержание: определения, механизмы, функции, классификации. Не спрашивай про даты, номера пунктов, названия файлов и оформление.",
    "Пиши по-русски, без английских слов.",
    "",
    "=== ТЕКСТ КОНСПЕКТА ===",
    text,
  ].join("\n");
}

function quizPrompt(text: string, count: number): string {
  return [
    "Ты готовишь тест по конспекту студента.",
    "СТРОГОЕ ПРАВИЛО: каждый вопрос и верный ответ должны опираться ДОСЛОВНО на приведённый текст.",
    "Ничего не добавляй из общих знаний. Если в тексте мало фактов — сделай меньше вопросов.",
    `Сделай ${count} вопросов с одним верным ответом и 3–4 неверными вариантами.`,
    "Формат — строго JSON без markdown-обёртки:",
    '{"questions":[{"text":"вопрос","options":[{"label":"вариант","correct":false},…],"explanation":"фраза из текста, где ответ"}]}',
    "Ровно один correct:true в каждом вопросе. Варианты короткие, как в тестах кафедры.",
    "Вопросы только утвердительные: без «НЕ», «какой из … не», «что не относится».",
    "Пиши по-русски, без английских слов и без транслитерации.",
    "Спрашивай только содержание: определения, механизмы, функции, классификации. Не спрашивай про даты, номера пунктов, названия файлов и оформление — по конспекту с таблицей расписания такие вопросы бессмысленны.",
    "",
    "=== ТЕКСТ КОНСПЕКТА ===",
    text,
  ].join("\n");
}

studyQuiz.post("/", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  let input: { text?: string; title?: string; count?: number; kind?: string; subject_id?: string | null } = {};
  try {
    input = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }

  const text = String(input?.text || "").replace(/\s+\n/g, "\n").trim();
  if (text.length < 300) {
    const { body, status } = fail("VALIDATION_ERROR", "Нужен текст конспекта — хотя бы 300 символов", 422, rid);
    return c.json(body, status as 422);
  }
  const sourceText = text.slice(0, MAX_TEXT);
  const count = Math.min(MAX_QUESTIONS, Math.max(3, Number(input?.count) || 5));
  // Квизли-паритет: закрытые варианты, открытые вопросы с эталоном или смесь.
  const kindRaw = String(input?.kind || "closed").trim().toLowerCase();
  const kind = kindRaw === "open" || kindRaw === "mixed" ? kindRaw : "closed";
  const title = String(input?.title || "").trim().slice(0, 120) || sourceText.split("\n")[0].slice(0, 80) || "Мой конспект";
  const subject = parseSubjectId(input?.subject_id);
  if (!subject.ok) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный subject_id", 422, rid);
    return c.json(body, status as 422);
  }

  const quota = await aiDailyQuota(c.env, "card_pack", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, { route: "POST /own-quiz", feature: "card_pack", userId: user.id, requestId: rid });
    const { body, status } = fail("AI_DAILY_LIMIT", aiQuotaMessage(quota, "card_pack"), 429, rid);
    return c.json(body, status as 429);
  }

  // Провайдер тот же, что у card-packs: «cloudflare» в этом модуле не
  // реализован (кандидаты собираются по API-ключам), и запрос с ним молча
  // возвращал пустой ответ. AI_JSON_PROVIDER переопределяет выбор.
  const provider = String((c.env as any).AI_JSON_PROVIDER || "groq").trim() || "groq";
  const allowOpen = kind !== "closed";
  let questions: QuizQuestion[] = [];
  let model = "";
  try {
    const first = await generateAiCompletion(
      c.env,
      [{ role: "user", content: (kind === "open" ? openPrompt : quizPrompt)(sourceText, count) }],
      provider,
      fetch,
      { temperature: 0.1 },
    );
    model = String((first as any)?.model || "");
    questions = parseQuizJson(String((first as any)?.content || ""), { allowOpen });
    if (!questions.length) {
      const retry = await generateAiCompletion(
        c.env,
        [
          { role: "user", content: (kind === "open" ? openPrompt : quizPrompt)(sourceText, count).slice(0, 8000) },
          { role: "assistant", content: String((first as any)?.content || "").slice(0, 3000) },
          {
            role: "user",
            content: kind === "open"
              ? 'Верни ТОЛЬКО валидный JSON вида {"questions":[{"text":"…","reference":"эталон из текста"}]}.'
              : 'Верни ТОЛЬКО валидный JSON вида {"questions":[{"text":"…","options":[{"label":"…","correct":true},…]}]}.',
          },
        ],
        provider,
        fetch,
        { temperature: 0 },
      );
      questions = parseQuizJson(String((retry as any)?.content || ""), { allowOpen });
    }
  } catch (error) {
    console.error("[own-quiz:generate]", error);
  }

  if (!questions.length) {
    const { body, status } = fail("AI_BAD_OUTPUT", "Не удалось собрать вопросы — попробуйте другой фрагмент", 502, rid);
    return c.json(body, status as 502);
  }

  // Пишем служебным клиентом: у студента нет INSERT-политики на эту таблицу
  // по замыслу (RLS = только чтение своих), а генерация — серверная операция.
  const writer = createServiceClient(c.env) ?? db;
  const { data, error } = await writer
    .from("own_quizzes")
    .insert({ user_id: user.id, title, source_chars: sourceText.length, questions, subject_id: subject.value })
    .select("id,title,source_chars,subject_id,questions,created_at")
    .single();
  if (error) {
    console.error("[own-quiz:insert]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось сохранить тест", 503, rid);
    return c.json(body, status as 503);
  }

  return c.json(ok({ quiz: data, model, questions: questions.length }, rid), 201);
});

studyQuiz.get("/", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const subjectQuery = String(c.req.query("subject_id") || "").trim();
  if (subjectQuery && !UUID.test(subjectQuery)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный subject_id", 422, rid);
    return c.json(body, status as 422);
  }
  let query = db
    .from("own_quizzes")
    .select("id,title,source_chars,subject_id,created_at,questions")
    .order("created_at", { ascending: false })
    .limit(20);
  if (subjectQuery) query = query.eq("subject_id", subjectQuery);
  const { data, error } = await query;
  if (error) {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось прочитать ваши тесты", 503, rid);
    return c.json(body, status as 503);
  }
  const items = (data || []).map((row: any) => ({ ...row, count: Array.isArray(row.questions) ? row.questions.length : 0, questions: undefined }));
  return c.json(ok({ items, count: items.length }, rid));
});

studyQuiz.get("/:id", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const { data, error } = await db
    .from("own_quizzes")
    .select("id,title,subject_id,questions,created_at")
    .eq("id", c.req.param("id"))
    .maybeSingle();
  if (error) {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось прочитать тест", 503, rid);
    return c.json(body, status as 503);
  }
  if (!data) {
    const { body, status } = fail("NOT_FOUND", "Тест не найден", 404, rid);
    return c.json(body, status as 404);
  }
  return c.json(ok(data, rid));
});

export default studyQuiz;
