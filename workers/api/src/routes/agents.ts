import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";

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

const LIST_COLUMNS = "id,name,purpose,model,allowed_data,allowed_actions,is_active,created_at";
const MAX_ARRAY_ITEMS = 20;

/** Массив строк для allowed_data/allowed_actions: до 20 элементов, без пустых. */
function readStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_ARRAY_ITEMS) return null;
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (!trimmed) return null;
    items.push(trimmed);
  }
  return items;
}

agents.use("*", requireAuth);

// Свои паспорта: RLS уже ограничивает чужим, фильтр — для явности.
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

  const name = typeof payload?.name === "string" ? payload.name.trim() : "";
  const purpose = typeof payload?.purpose === "string" ? payload.purpose.trim() : "";
  if (name.length < 3 || name.length > 80) {
    const { body, status } = fail("VALIDATION_ERROR", "Название паспорта: от 3 до 80 символов", 422, rid);
    return c.json(body, status as 422);
  }
  if (purpose.length < 10 || purpose.length > 500) {
    const { body, status } = fail("VALIDATION_ERROR", "Назначение: от 10 до 500 символов", 422, rid);
    return c.json(body, status as 422);
  }

  let model: string | null = null;
  if (payload?.model !== undefined && payload?.model !== null && String(payload.model).trim() !== "") {
    model = String(payload.model).trim();
    if (model.length > 80) {
      const { body, status } = fail("VALIDATION_ERROR", "Модель: не более 80 символов", 422, rid);
      return c.json(body, status as 422);
    }
  }

  const allowedData = readStringArray(payload?.allowed_data ?? []);
  const allowedActions = readStringArray(payload?.allowed_actions ?? []);
  if (!allowedData || !allowedActions) {
    const { body, status } = fail(
      "VALIDATION_ERROR",
      `allowed_data и allowed_actions — массивы строк, до ${MAX_ARRAY_ITEMS} элементов`,
      422,
      rid
    );
    return c.json(body, status as 422);
  }

  const db = c.get("supabase");
  const { data, error } = await db
    .from("agent_passports")
    .insert({
      owner_id: c.get("user").id,
      name,
      purpose,
      model,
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
