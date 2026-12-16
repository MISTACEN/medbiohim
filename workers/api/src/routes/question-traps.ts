/**
 * «Ловушки» по вопросу (У-781): какие неверные варианты студенты выбирают
 * чаще всего и какую долю от всех ответивших это составляет.
 *
 * GET /questions/:id/traps → { question_id, answered, wrong_total, enough, traps }
 *
 * Границы:
 * - только авторизованные (`requireAuth`), как и остальные вопросные маршруты;
 * - никаких персональных данных: читаем только `answer_text` и `is_correct`
 *   из `test_answers`, агрегаты считает `lib/question-traps.ts`;
 * - статистика показывается при `answered >= 5`, иначе `enough: false` и
 *   пустой список (У-806: не считать проценты по двум ответам);
 * - у вопроса без вариантов (свободный ответ, сопоставление, порядок) ловушек
 *   нет: `traps: []`, счётчики отдаём честно;
 * - ответы читаем сервисным клиентом: RLS `test_answers` пускает только свои
 *   строки, а доля считается по всем студентам; наружу уходят только суммы.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";
import { buildQuestionTraps, type TrapAnswerRow, type TrapsOption } from "../lib/question-traps";

const questionTraps = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** PostgREST отдаёт не больше 1000 строк за запрос — читаем страницами. */
const PAGE = 1000;
/** Потолок чтения: популярный вопрос может иметь десятки тысяч ответов. */
const MAX_PAGES = 10;
/**
 * Где «ловушка» — это неверный вариант выбора. Порядок, соответствие и
 * пропуски в тексте вариантами ответа не являются: там ловушек не считаем.
 */
const NON_CHOICE_TYPES = new Set(["match", "matching", "cloze", "fill_blanks", "fill-blanks", "ordering"]);

questionTraps.get("/:id/traps", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") || "").trim();
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID вопроса", 422, rid);
    return c.json(body, status as 422);
  }
  const readDb = createServiceClient(c.env) ?? c.get("supabase");
  try {
    // options/answer закрыты для роли authenticated колоночными грантами —
    // читаем сервисным клиентом, фильтры is_published/archived_at явные.
    const { data: question, error: questionError } = await readDb
      .from("questions")
      .select("id,type,options")
      .eq("id", id)
      .eq("is_published", true)
      .is("archived_at", null)
      .maybeSingle();
    if (questionError) throw questionError;
    if (!question) {
      const { body, status } = fail("NOT_FOUND", "Вопрос не найден", 404, rid);
      return c.json(body, status as 404);
    }

    const normalized = normalizeQuestion(
      { type: (question as any).type, text: "", answer: "", options: (question as any).options },
      { extractTextOptions: true },
    );
    const options = publicOptions(normalized, false) as TrapsOption[];

    // Свободный ответ (и прочие вопросы без вариантов): ловушек нет, но
    // счётчики отвечавших отдаём — преподавателю видно, что данные есть.
    if (!normalized.is_closed || normalized.requires_order || options.length < 2 || NON_CHOICE_TYPES.has(normalized.type)) {
      const { count: answeredCount, error: answeredError } = await readDb
        .from("test_answers")
        .select("id", { count: "exact", head: true })
        .eq("question_id", id)
        .not("answer_text", "is", null)
        .neq("answer_text", "");
      if (answeredError) throw answeredError;
      const { count: wrongCount, error: wrongError } = await readDb
        .from("test_answers")
        .select("id", { count: "exact", head: true })
        .eq("question_id", id)
        .eq("is_correct", false)
        .not("answer_text", "is", null)
        .neq("answer_text", "");
      if (wrongError) throw wrongError;
      const answered = Number(answeredCount || 0);
      return c.json(ok({
        question_id: id,
        answered,
        wrong_total: Number(wrongCount || 0),
        enough: false,
        traps: [],
      }, rid));
    }

    const rows: TrapAnswerRow[] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const from = page * PAGE;
      const { data, error } = await readDb
        .from("test_answers")
        .select("answer_text,is_correct")
        .eq("question_id", id)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      const chunk = (data || []) as TrapAnswerRow[];
      rows.push(...chunk);
      if (chunk.length < PAGE) break;
    }

    const summary = buildQuestionTraps(rows, options);
    return c.json(ok({ question_id: id, ...summary }, rid));
  } catch (error) {
    console.error("[questions:traps]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Статистика по вопросу недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

export default questionTraps;
