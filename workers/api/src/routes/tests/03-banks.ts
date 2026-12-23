import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { callerRoles, canAdminister, requireTeachingCapability } from "../../lib/permissions";
import { UUID, invalid, accessibleSubjectIds, recentAttemptTestIds, loadBankQuestionLinks } from "./shared";
import { isMultiAnswerQuestion, mayRevealTestAnswers } from "./answer-reveal";
import { applyAnswerStatusPolicy, normalizeAttemptMode, isStrictMode, NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE } from "./answer-status";
import { normalizeQuestion, publicOptions } from "../../../../../integrations/cloudflare-api/src/question-format.js";
import { createServiceClient } from "../../lib/supabase";

import type { TestsRouter } from "./types";
import { uniqueMedia, type MediaLike } from "../../lib/media-dedup";
import { matchRightChoices } from "./matching-payload";
import { assignmentVisibility, assignmentTimeLimit } from "./assignment-gate";

export function registerBankRoutes(tests: TestsRouter) {
tests.get("/preview/:id", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");
  // Колоночные гранты (20261209120000) закрывают answer/options/explanation для
  // `authenticated`, поэтому состав теста читаем сервисным клиентом. Это
  // безопасно: маршрут уже ограничен автором/админом выше, вопросы
  // перепроверяются на is_published/archived_at в map, а эталон здесь положен —
  // это author_preview, а не попытка студента.
  const readDb = createServiceClient(c.env) ?? db;
  if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID теста");
  if (!(await requireTeachingCapability(c, "teacher.content.manage"))) return c.res;
  try {
    const { data, error } = await db.from("tests")
      .select("id,title,subject_id,module_id,topic_id,time_limit_sec,max_attempts,is_published,created_by,created_at,source_key,order_index,variant_number,variant_total,subjects(name,slug)")
      .eq("id", id).is("archived_at", null).maybeSingle();
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Тест недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Тест не найден или не опубликован", 404, rid);
      return c.json(body, status as 404);
    }
    // Директива владельца 2026-11-08: превью — только автор теста или админ;
    // чужие тесты (в т.ч. каталогные) преподавателю больше не отдаются.
    const roles = await callerRoles(db, c.get("user").id);
    if (!canAdminister(roles) && String((data as any).created_by || "") !== c.get("user").id) {
      const { body, status } = fail("NOT_FOUND", "Тест не найден или не опубликован", 404, rid);
      return c.json(body, status as 404);
    }
    const { rows: links, error: linkError } = await loadBankQuestionLinks(readDb, id);
    if (linkError) {
      const { body, status } = fail("DB_UNAVAILABLE", "Состав теста временно недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    const subject = Array.isArray((data as any).subjects) ? (data as any).subjects[0] : (data as any).subjects;
    const test = {
      id: (data as any).id,
      title: (data as any).title,
      subject_id: (data as any).subject_id,
      subject_name: subject?.name || null,
      time_limit_sec: (data as any).time_limit_sec,
      max_attempts: (data as any).max_attempts,
      is_published: (data as any).is_published,
      // Ф9-15: номер варианта — часть идентичности теста («вариант 2 из 3»).
      variant_number: (data as any).variant_number,
      variant_total: (data as any).variant_total,
    };
    const questions = (links || []).flatMap((link: any) => {
      const q = Array.isArray(link.question) ? link.question[0] : link.question;
      if (!q || q.is_published !== true || q.archived_at != null) return [];
      const topic = Array.isArray(q.topic) ? q.topic[0] : q.topic;
      const normalized = normalizeQuestion({
        type: q.type,
        text: q.text,
        answer: q.answer,
        options: q.options,
      }, { extractTextOptions: true });
      // Эталон нужен автору всегда: это предпросмотр, а не попытка студента.
      return [{
        id: q.id,
        topic_title: topic?.title || null,
        type: normalized.type,
        text: normalized.text,
        is_closed: normalized.is_closed,
        options: publicOptions(normalized, true),
        option_count: normalized.options.length,
        allow_multiple: normalized.allow_multiple,
        requires_order: normalized.order_indexes.length > 0,
        difficulty: q.difficulty ?? null,
        media: uniqueMedia(q.media as MediaLike[] | null),
        answer: normalized.answer || null,
        answer_display: normalized.answer_display || "",
        answer_resolution: normalized.resolution,
        answer_indexes: normalized.correct_indexes,
        // Разбор кафедры: у банков архива он есть у большинства вопросов.
        explanation: q.explanation == null ? null : String(q.explanation),
      }];
    });
    return c.json(ok({ test, questions, mode: "author_preview" }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Тест недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/recommended", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user");
  try {
    const { data: progress, error: progressError } = await db
      .from("user_topic_progress")
      .select("topic_id,percent,status")
      .eq("user_id", user.id)
      .lt("percent", 60)
      .order("percent", { ascending: true })
      .limit(20);
    if (progressError) throw progressError;
    const weak = (progress || []).filter((row: any) => row.topic_id);
    if (!weak.length) return c.json(ok({ items: [], reason: "NO_PROGRESS" }, rid));
    const percentByTopic = new Map(weak.map((row: any) => [String(row.topic_id), Number(row.percent) || 0]));

    const { data: candidates, error: testsError } = await db
      .from("tests")
      .select("id,title,subject_id,topic_id,subjects(name,slug)")
      .eq("is_published", true)
      .is("archived_at", null)
      .in("topic_id", Array.from(percentByTopic.keys()))
      .limit(40);
    if (testsError) throw testsError;
    if (!candidates?.length) return c.json(ok({ items: [], reason: "NO_TESTS" }, rid));

    const allowed = await accessibleSubjectIds(db, user.id, candidates.map((row: any) => String(row.subject_id || "")));
    const recentIds = await recentAttemptTestIds(db, user.id, 3);

    const items = (candidates as any[])
      .filter((test) => !test.subject_id || allowed.has(String(test.subject_id)))
      .filter((test) => !recentIds.has(String(test.id)))
      .map((test) => {
        const percent = percentByTopic.get(String(test.topic_id)) ?? 0;
        const subject = Array.isArray(test.subjects) ? test.subjects[0] : test.subjects;
        return {
          test_id: String(test.id),
          title: String(test.title || "Тест"),
          subject_slug: subject?.slug ? String(subject.slug) : null,
          subject_name: subject?.name ? String(subject.name) : null,
          topic_id: String(test.topic_id || ""),
          percent: Math.round(percent),
          reason: `Тема освоена на ${Math.round(percent)}% — стоит закрепить`,
        };
      })
      .sort((a, b) => a.percent - b.percent)
      .slice(0, 3);

    return c.json(ok({ items, reason: items.length ? "OK" : "ALL_RECENT" }, rid));
  } catch (error) {
    console.error("[tests:recommended]", error);
    const { body, status } = fail("RECOMMENDED_UNAVAILABLE", "Не удалось подобрать практику", 503, rid);
    return c.json(body, status as 503);
  }
});

tests.get("/:id", requireAuth, async (c) => {
  const rid = requestId(), db = c.get("supabase"), user = c.get("user"), id = (c.req.param("id") ?? "");
  // Вопросы теста читаем сервисным клиентом: после колоночных грантов
  // (20261209120000) `authenticated` не видит answer/options/explanation, а
  // состав теста собирается на сервере. Безопасность держится на явных
  // фильтрах ниже (is_published/archived_at, publish-проверка теста) и на
  // `publicOptions(normalized, revealAnswers)`: ключи уходят только если
  // mayRevealTestAnswers разрешил показ.
  const readDb = createServiceClient(c.env) ?? db;
  if (!UUID.test(id)) return invalid(c, rid, "Некорректный ID теста");
  const bankView = c.req.query("view") === "bank";
  // B-109: режим попытки задаёт клиент. `control`/`exam` — вопросы без эталона
  // не выдаём; `solution` — помечаем `answer_status: "missing"`.
  const mode = normalizeAttemptMode(c.req.query("mode"));
  if (mode === null) return invalid(c, rid, "Неизвестный режим попытки: control, exam или solution");

  try {
    const { data, error } = await db.from("tests")
      .select("id,title,subject_id,module_id,topic_id,time_limit_sec,max_attempts,is_published,created_at,source_key,order_index,variant_number,variant_total")
      .eq("id", id).eq("is_published", true).is("archived_at", null).maybeSingle();
    if (error) {
      const { body, status } = fail("DB_UNAVAILABLE", "Тест недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Тест не найден или не опубликован", 404, rid);
      return c.json(body, status as 404);
    }
    // Ф9-13: тест, выданный другой группе, этой группе недоступен — 403.
    // Проверяем до темы и эталона, чтобы «доступно» не зависело от состава.
    const visibility = await assignmentVisibility(readDb, user.id, id);
    if (visibility === "denied") {
      const { body, status } = fail("FORBIDDEN", "Тест выдан другой группе", 403);
      return c.json(body, status as 403);
    }
    if (data.subject_id) {
      const allowed = await accessibleSubjectIds(db, user.id, [String(data.subject_id)]);
      if (!allowed.has(String(data.subject_id))) {
        const { body, status } = fail("FORBIDDEN", "Этот тест недоступен для вашей специальности", 403, rid);
        return c.json(body, status as 403);
      }
    }
    // Эталон в банке — только вне контрольного контекста: без незавершённой
    // попытки и без открытого назначения (ANSWER-FLAGS-LEAK-2026-12-05).
    const revealAnswers = await mayRevealTestAnswers(db, user.id, id, bankView);
    const { rows: links, error: linkError } = await loadBankQuestionLinks(readDb, id);
    if (linkError) {
      const { body, status } = fail("DB_UNAVAILABLE", "Состав теста временно недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    let questions = (links || []).flatMap((link: any) => {
      const q = Array.isArray(link.question) ? link.question[0] : link.question;
      if (!q || q.is_published !== true || q.archived_at != null) return [];
      const topic = Array.isArray(q.topic) ? q.topic[0] : q.topic;
      // Соответствия из методички держат в options обе колонки: правая помечена
      // `side:"right"`. Делим ДО нормализации — она оставляет только key/label и
      // иначе правые значения попали бы в строки вопроса.
      const rawOptions: any[] = Array.isArray(q.options) ? (q.options as any[]) : [];
      const rightOptions = rawOptions.filter((option) => String(option?.side ?? "") === "right");
      const leftOptions = rightOptions.length ? rawOptions.filter((option) => String(option?.side ?? "") !== "right") : rawOptions;
      // Любой исторический формат (0-based цифра, читаемый эталон, буква,
      // варианты внутри текста) превращаем в одинаковые key/label/correct.
      const normalized = normalizeQuestion({
        type: q.type,
        text: q.text,
        answer: q.answer,
        options: leftOptions,
      }, { extractTextOptions: true });
      // Правая колонка соответствий: значения методички (включая неверные),
      // перемешанные детерминированно по id, — порядок не выдаёт пары.
      const matchRight = matchRightChoices(normalized.type, q.id, normalized.answer, rightOptions);
      const item: Record<string, unknown> = {
        id: q.id,
        subject_id: q.subject_id,
        module_id: q.module_id,
        topic_id: q.topic_id,
        topic_title: topic?.title || null,
        type: normalized.type,
        text: normalized.text,
        body: normalized.text,
        is_closed: normalized.is_closed,
        closed: normalized.is_closed,
        options: publicOptions(normalized, revealAnswers),
        option_count: normalized.options.length,
        allow_multiple: normalized.allow_multiple,
        // Признак множественного выбора вместо флага correct: раннер рисует
        // чекбоксы, не зная, какие именно варианты правильные.
        multi: isMultiAnswerQuestion(normalized.type, normalized.allow_multiple),
        requires_order: normalized.order_indexes.length > 0,
        has_answer: Boolean(String(normalized.answer || "").trim()),
        ...(matchRight ? { match_right: matchRight } : {}),
        difficulty: q.difficulty ?? null,
        // Рисунки к вопросу: в банке они рендерятся компонентом QuestionMedia,
        // но без этого поля до клиента не доезжают вовсе. Повторы по url
        // схлопываем: в архиве один файл был приложен дважды с разными подписями.
        media: uniqueMedia(q.media as MediaLike[] | null),
      };
      // Answers/correct option markers are available only in the dedicated study bank view
      // and only while the test is not a control work for this student.
      if (revealAnswers) {
        item.answer = normalized.answer || null;
        item.answer_display = normalized.answer_display || "";
        item.answer_resolution = normalized.resolution;
        item.answer_indexes = normalized.correct_indexes;
        item.explanation = q.explanation == null ? null : String(q.explanation);
      }
      return [item];
    });
    // У-016: лимит времени назначения перекрывает лимит теста — студент видит
    // и отсчитывает то время, которое ему выдал преподаватель.
    const assignedLimit = await assignmentTimeLimit(readDb, user.id, id);
    const timeLimitSec = assignedLimit ?? data.time_limit_sec;
    const test = { ...data, time_limit_sec: timeLimitSec, duration_sec: timeLimitSec };
    // B-109: без эталона вопрос не оценивается — в контроле и экзамене его не
    // показываем вовсе, в решении оставляем с пометкой `answer_status: "missing"`.
    // Конверт ответа не меняем: его форма закреплена контрактным тестом.
    const beforePolicy = questions.length;
    questions = await applyAnswerStatusPolicy(db, questions, mode);
    // SELF-CHECK-GET-GUARD: тест из одних самопроверок в строгом режиме —
    // тот же 422, что и на старте попытки (`04-attempts.ts:116-122`): пустой
    // экран с `questions: []` студенту не отдаём, а отправляем его в режим
    // решения. Тест без единого опубликованного вопроса (`beforePolicy === 0`)
    // — не «одни самопроверки»: такая выдача прежняя (200, `questions: []`);
    // пустой тест отдельно отвергает старт попытки (`NO_QUESTIONS`).
    if (isStrictMode(mode) && beforePolicy > 0 && questions.length === 0) {
      const { body, status } = fail(NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE, 422, rid);
      return c.json(body, status as 422);
    }
    return c.json(ok({ test, questions, source: "db", view: bankView ? "bank" : "test" }, rid));
  } catch {
    const { body, status } = fail("DB_UNAVAILABLE", "Тест недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});
}
