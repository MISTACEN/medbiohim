import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { AGENT_ROLE_PRESETS, canEnableRole, loadRoleCodes, resolveActionDecision, roleDeniedMessage, validatePassport } from "../lib/agent-passport";
import { buildWeekPlan, deadlinesFromSchedule, mergeTopicStats, type TopicStat } from "../lib/week-plan";
import { PREP_KINDS } from "./study-prep";

/**
 * «Паспорт агента» (Том IV): явная договорённость студента со своим ИИ-агентом.
 *
 * Паспорт хранит, какие данные агенту разрешено читать (`allowed_data`) и какие
 * действия — выполнять (`allowed_actions`) в рамках профиля владельца. Все
 * операции — только свои: двойная страховка из RLS-политики и `owner_id`-фильтра
 * в каждом запросе. Вызовов моделей здесь нет — это чистый CRUD.
 */
const agents = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LIST_COLUMNS = "id,name,purpose,model,role,limits,allowed_data,allowed_actions,is_active,created_at";

agents.use("*", requireAuth);

// Свои паспорта: RLS уже ограничивает чужим, фильтр — для явности.
/**
 * Шаблоны ролей — для формы создания. Отдаём с сервера, чтобы шаблон был один:
 * словарь живёт в lib/agent-passport рядом с проверкой, а не копией в интерфейсе.
 */
agents.get("/presets", async (c) => {
  const rid = c.get("requestId");
  const db = c.get("supabase");
  // Шаблоны отдаём только те, что человек вправе включить: «Импортёр» — админу,
  // иначе кнопка в форме заведомо ведёт к отказу.
  const codes = await loadRoleCodes(db, c.get("user").id);
  const items = AGENT_ROLE_PRESETS.filter((preset) => canEnableRole(preset.key, codes));
  return c.json(ok({ items }, rid));
});

/**
 * План на неделю от роли «методист» (Том IV).
 *
 * Первая точка входа, которую открывает паспорт, кроме проверки ответов. Считаем
 * из моих же ответов и ошибок — без модели, поэтому план воспроизводим и не врёт.
 * Без паспорта методиста плана нет: это ровно то, что паспорт обещает.
 */
agents.get("/week-plan", async (c) => {
  const rid = c.get("requestId");
  const user = c.get("user");
  const db = c.get("supabase");

  // Предел и права решает один вход (resolveActionDecision): счётчик в маршруте
  // не забывается, потому что его там нет.
  const decision = await resolveActionDecision(db, user.id, {
    role: "methodist",
    actions: ["explain"],
    data: ["own_answers", "schedule"],
    roleLabel: "Методист",
    actionPhrase: "объяснять",
    dataPhrase: "вашим ответам и расписанию",
  });
  if (!decision.allowed) {
    const status = decision.reason === "limit" ? 429 : 403;
    const hint = decision.reason === "no_passport"
      ? "Включите паспорт «Методист» — он даёт доступ к вашим ошибкам и расписанию"
      : decision.message;
    const { body, status: responseStatus } = fail("PASSPORT_DENIED", hint, status, rid);
    return c.json(body, responseStatus as 403 | 429);
  }

  // Ошибки по темам: пять выборок вместо join'а — так проще читать и тестировать.
  const { data: attempts } = await db
    .from("test_attempts")
    .select("id")
    .eq("user_id", user.id)
    .order("finished_at", { ascending: false })
    .limit(400);
  const attemptIds = (attempts || []).map((row: any) => row.id).filter(Boolean);
  const stats: TopicStat[] = [];
  if (attemptIds.length) {
    const { data: answers } = await db
      .from("test_answers")
      .select("question_id,is_correct")
      .in("attempt_id", attemptIds);
    const byQuestion = new Map<string, { total: number; wrong: number }>();
    for (const answer of (answers || []) as any[]) {
      if (!answer?.question_id) continue;
      const current = byQuestion.get(answer.question_id) || { total: 0, wrong: 0 };
      current.total += 1;
      if (answer.is_correct === false) current.wrong += 1;
      byQuestion.set(answer.question_id, current);
    }
    const questionIds = [...byQuestion.keys()];
    if (questionIds.length) {
      const { data: questions } = await db.from("questions").select("id,topic_id").in("id", questionIds);
      const topicByQuestion = new Map<string, string>();
      for (const question of (questions || []) as any[]) {
        if (question?.topic_id) topicByQuestion.set(question.id, question.topic_id);
      }
      const topicIds = [...new Set(topicByQuestion.values())];
      const { data: topics } = topicIds.length
        ? await db.from("topics").select("id,title").in("id", topicIds)
        : { data: [] as any[] };
      const titleByTopic = new Map<string, string>();
      for (const topic of (topics || []) as any[]) titleByTopic.set(topic.id, topic.title || "Тема без названия");
      for (const [questionId, counts] of byQuestion) {
        const topicId = topicByQuestion.get(questionId);
        if (!topicId) continue;
        const existing = stats.find((item) => item.topicId === topicId);
        if (existing) {
          existing.total += counts.total;
          existing.wrong += counts.wrong;
        } else {
          stats.push({ topicId, title: titleByTopic.get(topicId) || "Тема без названия", total: counts.total, wrong: counts.wrong });
        }
      }
    }
  }

  // Профиль практики: тренировка пишет статус вопроса (completed = верно).
  // Сейчас он пуст — план это переживает, слияние добавляет темы, когда появятся.
  const { data: states } = await db
    .from("user_question_states")
    .select("question_id,status")
    .eq("user_id", user.id)
    .limit(2000);
  const practiceStats: TopicStat[] = [];
  const stateRows = (states || []) as Array<{ question_id: string; status: string }>;
  if (stateRows.length) {
    const ids = [...new Set(stateRows.map((row) => String(row.question_id)).filter(Boolean))];
    const { data: stateQuestions } = await db.from("questions").select("id,topic_id").in("id", ids.slice(0, 500));
    const topicOf = new Map<string, string>();
    for (const question of (stateQuestions || []) as any[]) if (question?.topic_id) topicOf.set(question.id, question.topic_id);
    const topicIds = [...new Set(topicOf.values())];
    const { data: practiceTopics } = topicIds.length
      ? await db.from("topics").select("id,title").in("id", topicIds)
      : { data: [] as any[] };
    const titleOf = new Map<string, string>();
    for (const topic of (practiceTopics || []) as any[]) titleOf.set(topic.id, topic.title || "Тема без названия");
    const byTopic = new Map<string, TopicStat>();
    for (const row of stateRows) {
      const topicId = topicOf.get(String(row.question_id));
      if (!topicId) continue;
      const current = byTopic.get(topicId) || { topicId, title: titleOf.get(topicId) || "Тема без названия", total: 0, wrong: 0 };
      current.total += 1;
      if (String(row.status) !== "completed") current.wrong += 1;
      byTopic.set(topicId, current);
    }
    practiceStats.push(...byTopic.values());
  }

  // Дедлайны — из расписания: аттестации и контрольные следующей недели. Без них
  // паспорт методиста обещал бы доступ к расписанию, а план его не использовал.
  const today = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { data: events } = await db
    .from("schedule_entries")
    .select("date,start_time,event_kind,subject_name,is_cancelled")
    .gte("date", today)
    .lte("date", horizon)
    .in("event_kind", [...PREP_KINDS])
    .order("date", { ascending: true })
    .limit(40);
  const deadlines = deadlinesFromSchedule(events);

  const plan = buildWeekPlan({ topics: mergeTopicStats(stats, practiceStats), deadlines });

  // Аудит прогона: по нему считается дневной предел паспорта.
  const run = (async () => {
    await db.from("agent_runs").insert({ user_id: user.id, passport_id: decision.passportId, kind: "plan" });
  })();
  try { c.executionCtx.waitUntil(run); } catch { void run; }

  return c.json(ok({ ...plan, limits: decision.limits, role: "methodist" }, rid));
});

agents.get("/", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const { data, error } = await db
    .from("agent_passports")
    .select(LIST_COLUMNS)
    .eq("owner_id", c.get("user").id)
    .order("created_at", { ascending: false });
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось прочитать паспорта агентов", 500, rid);
    return c.json(body, status as 500);
  }
  return c.json(ok({ items: data || [], count: (data || []).length }, rid));
});

// Новый паспорт: name 3..80, purpose 10..500, model опционально (<=80),
// allowed_data/allowed_actions — массивы строк (до 20 элементов).
agents.post("/", async (c) => {
  const rid = requestId();
  let payload: any;
  try {
    payload = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректное тело запроса", 422, rid);
    return c.json(body, status as 422);
  }

  // Единая проверка паспорта: роль, данные, действия и пределы — из словаря,
  // иначе через полгода в базе окажется «какие-то действия» (lib/agent-passport).
  const check = validatePassport(payload);
  if (!check.ok) {
    const { body, status } = fail("VALIDATION_ERROR", check.errors.join("; "), 422, rid);
    return c.json(body, status as 422);
  }
  const { name, purpose, model, role, limits, allowed_data: allowedData, allowed_actions: allowedActions } = check.value;

  const db = c.get("supabase");
  // Права: импортёр — только администратору (lib/agent-passport: canEnableRole).
  const codes = await loadRoleCodes(db, c.get("user").id);
  if (!canEnableRole(role, codes)) {
    const { body, status } = fail("FORBIDDEN", roleDeniedMessage(role), 403, rid);
    return c.json(body, status as 403);
  }
  const { data, error } = await db
    .from("agent_passports")
    .insert({
      owner_id: c.get("user").id,
      name,
      purpose,
      model,
      role,
      limits,
      allowed_data: allowedData,
      allowed_actions: allowedActions,
    })
    .select(LIST_COLUMNS)
    .single();
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось создать паспорт агента", 500, rid);
    return c.json(body, status as 500);
  }
  return c.json(ok(data, rid));
});

// Правка своего паспорта: name/purpose/is_active. Чужой id — как 404.
agents.patch("/:id", async (c) => {
  const rid = requestId();
  const id = c.req.param("id");
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный идентификатор паспорта", 422, rid);
    return c.json(body, status as 422);
  }

  let payload: any;
  try {
    payload = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректное тело запроса", 422, rid);
    return c.json(body, status as 422);
  }

  const patch: Record<string, unknown> = {};
  if (payload?.name !== undefined) {
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    if (name.length < 3 || name.length > 80) {
      const { body, status } = fail("VALIDATION_ERROR", "Название паспорта: от 3 до 80 символов", 422, rid);
      return c.json(body, status as 422);
    }
    patch.name = name;
  }
  if (payload?.purpose !== undefined) {
    const purpose = typeof payload.purpose === "string" ? payload.purpose.trim() : "";
    if (purpose.length < 10 || purpose.length > 500) {
      const { body, status } = fail("VALIDATION_ERROR", "Назначение: от 10 до 500 символов", 422, rid);
      return c.json(body, status as 422);
    }
    patch.purpose = purpose;
  }
  if (payload?.role !== undefined || payload?.limits !== undefined || payload?.allowed_data !== undefined || payload?.allowed_actions !== undefined || payload?.model !== undefined) {
    // Роль, пределы и словари проверяются той же функцией, что и создание:
    // частичная правка не должна протащить значение вне словаря.
    const check = validatePassport({
      name: payload?.name ?? "Паспорт агента",
      purpose: payload?.purpose ?? "Правка паспорта агента без смены назначения",
      role: payload?.role,
      limits: payload?.limits,
      model: payload?.model,
      allowed_data: payload?.allowed_data,
      allowed_actions: payload?.allowed_actions,
    });
    if (!check.ok) {
      const { body, status } = fail("VALIDATION_ERROR", check.errors.join("; "), 422, rid);
      return c.json(body, status as 422);
    }
    if (payload?.role !== undefined) {
      const codes = await loadRoleCodes(c.get("supabase"), c.get("user").id);
      if (!canEnableRole(check.value.role, codes)) {
        const { body, status } = fail("FORBIDDEN", roleDeniedMessage(check.value.role), 403, rid);
        return c.json(body, status as 403);
      }
      patch.role = check.value.role;
    }
    if (payload?.limits !== undefined) patch.limits = check.value.limits;
    if (payload?.model !== undefined) patch.model = check.value.model;
    if (payload?.allowed_data !== undefined) patch.allowed_data = check.value.allowed_data;
    if (payload?.allowed_actions !== undefined) patch.allowed_actions = check.value.allowed_actions;
  }
  if (payload?.is_active !== undefined) {
    if (typeof payload.is_active !== "boolean") {
      const { body, status } = fail("VALIDATION_ERROR", "is_active — boolean", 422, rid);
      return c.json(body, status as 422);
    }
    patch.is_active = payload.is_active;
  }
  if (Object.keys(patch).length === 0) {
    const { body, status } = fail("VALIDATION_ERROR", "Нет полей для обновления: name, purpose, is_active", 422, rid);
    return c.json(body, status as 422);
  }

  const db = c.get("supabase");
  const { data, error } = await db
    .from("agent_passports")
    .update(patch)
    .eq("id", id)
    .eq("owner_id", c.get("user").id)
    .select(LIST_COLUMNS)
    .maybeSingle();
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось обновить паспорт агента", 500, rid);
    return c.json(body, status as 500);
  }
  if (!data) {
    const { body, status } = fail("NOT_FOUND", "Паспорт агента не найден", 404, rid);
    return c.json(body, status as 404);
  }
  return c.json(ok(data, rid));
});

// Удаление своего паспорта: сначала проверяем владение, иначе 404.
agents.delete("/:id", async (c) => {
  const rid = requestId();
  const id = c.req.param("id");
  if (!UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный идентификатор паспорта", 422, rid);
    return c.json(body, status as 422);
  }

  const db = c.get("supabase");
  const { data: own, error: readError } = await db
    .from("agent_passports")
    .select("id")
    .eq("id", id)
    .eq("owner_id", c.get("user").id)
    .maybeSingle();
  if (readError) {
    const { body, status } = fail("INTERNAL", "Не удалось прочитать паспорт агента", 500, rid);
    return c.json(body, status as 500);
  }
  if (!own) {
    const { body, status } = fail("NOT_FOUND", "Паспорт агента не найден", 404, rid);
    return c.json(body, status as 404);
  }
  const { error } = await db.from("agent_passports").delete().eq("id", id);
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось удалить паспорт агента", 500, rid);
    return c.json(body, status as 500);
  }
  return c.json(ok({ id }, rid));
});

export default agents;
