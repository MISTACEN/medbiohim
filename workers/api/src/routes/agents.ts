import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { AGENT_ROLE_PRESETS, validatePassport } from "../lib/agent-passport";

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
  return c.json(ok({ items: AGENT_ROLE_PRESETS }, rid));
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
    if (payload?.role !== undefined) patch.role = check.value.role;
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
