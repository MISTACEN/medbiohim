/**
 * Наборы диагностикума в админке: чтение и сохранение состава.
 *
 * Состав «Первой диагностики» раньше жил в `sets.ts` — любое изменение требовало
 * правки кода и деплоя. Теперь админ правит набор здесь, а обзор диагностикума
 * читает его из базы (`sets-store.ts`) с фолбэком на код.
 *
 * Ключи проверяются по `preparation_guides`: позиция без методички в набор не
 * попадёт — иначе раздел показывал бы «N из M» и студент видел бы пропуск.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";
import { STRICT_ADMINS, bodyJson, error, gate, type AdminApp } from "./shared";

const MAX_ITEMS = 60;
const MAX_TITLE = 120;
const SET_ID = /^[a-z0-9_-]{1,40}$/;

type SetItem = { exam: string; key: string };

export function normalizeItems(value: unknown): SetItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: SetItem[] = [];
  const seen = new Set<string>();
  for (const raw of value.slice(0, MAX_ITEMS)) {
    const entry = raw as { exam?: unknown; key?: unknown };
    const key = String(entry?.key ?? "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push({ exam: String(entry?.exam ?? "").slice(0, 16), key });
  }
  return items;
}

export function registerDiagnosticumSets(admin: AdminApp) {
  admin.get("/diagnosticum-sets", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c, STRICT_ADMINS))) return;
    const service = createServiceClient(c.env);
    if (!service) return error(c, rid, 503, "DB_UNAVAILABLE", "База недоступна");

    const { data, error: dbError } = await service
      .from("diagnosticum_sets")
      .select("id,title,items,is_active,updated_at")
      .order("id");
    if (dbError) {
      console.error("[admin:diagnosticum-sets:list]", dbError.message);
      return error(c, rid, 503, "DB_UNAVAILABLE", "Наборы недоступны");
    }
    return c.json(ok({ items: data || [] }, rid));
  });

  admin.put("/diagnosticum-sets/:id", requireAuth, async (c) => {
    const rid = requestId();
    if (!(await gate(c, STRICT_ADMINS))) return;
    const id = String(c.req.param("id") || "");
    if (!SET_ID.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный id набора");

    const service = createServiceClient(c.env);
    if (!service) return error(c, rid, 503, "DB_UNAVAILABLE", "База недоступна");

    const body = (await bodyJson(c)) as { title?: unknown; items?: unknown } | null;
    const title = String(body?.title ?? "").trim().slice(0, MAX_TITLE);
    if (title.length < 3) return error(c, rid, 422, "VALIDATION_ERROR", "Название набора слишком короткое");

    const items = normalizeItems(body?.items);
    if (!items || !items.length) {
      return error(c, rid, 422, "VALIDATION_ERROR", "В наборе нет ни одной позиции");
    }

    // Все ключи должны существовать: иначе набор тихо станет короче банка.
    const { data: guides, error: guidesError } = await service
      .from("preparation_guides")
      .select("key")
      .in("key", items.map((item) => item.key));
    if (guidesError) {
      console.error("[admin:diagnosticum-sets:guides]", guidesError.message);
      return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось проверить позиции");
    }
    const known = new Set((guides || []).map((row) => String((row as { key?: string }).key || "")));
    const unknown = items.filter((item) => !known.has(item.key)).map((item) => item.key);
    if (unknown.length) {
      return error(c, rid, 422, "VALIDATION_ERROR", `Нет методички для: ${unknown.slice(0, 5).join(", ")}`);
    }

    const { data, error: saveError } = await service
      .from("diagnosticum_sets")
      .upsert(
        {
          id,
          title,
          items,
          is_active: true,
          updated_at: new Date().toISOString(),
          updated_by: c.get("user").id,
        },
        { onConflict: "id" },
      )
      .select("id,title,items,is_active,updated_at")
      .single();
    if (saveError) {
      console.error("[admin:diagnosticum-sets:save]", saveError.message);
      const missing = String(saveError.code || "") === "42P01";
      return error(
        c,
        rid,
        missing ? 503 : 503,
        missing ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        missing ? "Сначала примените миграцию наборов" : "Не удалось сохранить набор",
      );
    }
    return c.json(ok({ item: data }, rid));
  });
}
