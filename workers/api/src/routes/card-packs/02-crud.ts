import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { auditReadDb, auditService, recordVersionBestEffort } from "../../lib/content-audit";
import { UUID, MAX_TITLE, normalizeItems, filterAllowedImageFiles, insertItems, err, packIdempotencyKey, savePackAtomic } from "./shared";
import { packSnapshot, readPackItems } from "./05-audit";
import { guardVersion } from "../../lib/version-conflict";

import type { CardPacksRouter } from "./types";

export function registerCrudRoutes(cardPacks: CardPacksRouter) {
cardPacks.post("/", requireAuth, async (c) => {
  const rid = requestId();
  let input: any = {};
  try { input = await c.req.json(); } catch { return err(c, rid, 400, "VALIDATION_ERROR", "Некорректный JSON"); }
  const title = String(input?.title || "").trim();
  if (!title || title.length > MAX_TITLE) return err(c, rid, 422, "VALIDATION_ERROR", "Нужен заголовок пака (до 200 символов)");
  const description = String(input?.description || "").trim().slice(0, 1000);
  const subjectSlug = String(input?.subject_slug || "").trim().slice(0, 64) || null;
  // OS-CAT-04: предмет (позиция плана) — необязательный UUID subjects.id.
  const subjectIdRaw = String(input?.subject_id ?? "").trim();
  if (subjectIdRaw && !UUID.test(subjectIdRaw)) return err(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
  const subjectId = subjectIdRaw || null;
  const source = input?.source === "ai" ? "ai" : "user";
  const isPublished = input?.is_published === true;
    const items = normalizeItems(input?.items);
    if (!items || !items.length) return err(c, rid, 422, "VALIDATION_ERROR", "Нужны карточки (front/back), до 100 на пак");

    const db = c.get("supabase");
    try {
      const allowedItems = await filterAllowedImageFiles(db, c.get("user").id, items);
      // DATA-003: атомарно (pack + items + версия 1) через service-role RPC, если
      // сервисный ключ настроен; без ключа — прежний неатомарный путь ниже.
      const atomic = await savePackAtomic(
        c,
        {
          title,
          description,
          subject_slug: subjectSlug,
          subject_id: subjectId,
          source,
          is_published: isPublished,
          idempotency_key: packIdempotencyKey(c, input),
        },
        allowedItems,
        "create",
      );
      if (atomic) {
        return c.json(ok({ pack: atomic.pack, card_count: atomic.card_count }, rid), 201);
      }
      const { data: pack, error: packError } = await db
      .from("card_packs")
      .insert({
        owner_id: c.get("user").id,
        title,
        description,
        subject_slug: subjectSlug,
        subject_id: subjectId,
        source,
        is_published: isPublished,
        published_at: isPublished ? new Date().toISOString() : null,
      })
      .select("id,title,description,subject_slug,subject_id,source,is_published")
      .single();
    if (packError) throw packError;
    await insertItems(db, pack.id, allowedItems);
    // OS-CAT-06: версия 1 — сразу при создании пака.
    await recordVersionBestEffort(c, "card_pack", pack.id, packSnapshot(pack, allowedItems), "create");
    return c.json(ok({ pack, card_count: allowedItems.length }, rid), 201);
  } catch (createError) {
    console.error("[card-packs:create]", createError);
    return err(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить пак");
  }
});

cardPacks.patch("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") || "");
  if (!UUID.test(id)) return err(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID пака");
  let input: any = {};
  try { input = await c.req.json(); } catch { return err(c, rid, 400, "VALIDATION_ERROR", "Некорректный JSON"); }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof input?.title === "string" && input.title.trim()) patch.title = input.title.trim().slice(0, MAX_TITLE);
  if (typeof input?.description === "string") patch.description = input.description.trim().slice(0, 1000);
  if (input?.is_published === true || input?.is_published === false) {
    patch.is_published = input.is_published;
    patch.published_at = input.is_published ? new Date().toISOString() : null;
  }
  if (input?.subject_id !== undefined) {
    const subjectIdRaw = String(input.subject_id ?? "").trim();
    if (subjectIdRaw && !UUID.test(subjectIdRaw)) return err(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
    patch.subject_id = subjectIdRaw || null;
  }
  const db = c.get("supabase");
  try {
    // OS-STORAGE-SYNC-2-GUARD: правка поверх изменившейся версии — 409 VERSION_CONFLICT.
    const { data: currentRow, error: currentError } = await db
      .from("card_packs")
      .select("id,updated_at")
      .eq("id", id).eq("owner_id", c.get("user").id)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!currentRow) return err(c, rid, 404, "NOT_FOUND", "Пак не найден или не ваш");
    const conflict = guardVersion({ headers: c.req.raw.headers, body: input }, currentRow, rid);
    if (conflict) return c.json(conflict.body, conflict.status as 409);
    const { data, error } = await db
      .from("card_packs")
      .update(patch)
      .eq("id", id).eq("owner_id", c.get("user").id)
      .select("id,title,description,subject_slug,subject_id,is_published")
      .maybeSingle();
    if (error) throw error;
    if (!data) return err(c, rid, 404, "NOT_FOUND", "Пак не найден или не ваш");
    // OS-CAT-06: снимок после правки. Правка пака не меняет карточки, но снимок
    // хранит их состав — откат метаданных не должен опираться на «текущие» карточки.
    if (auditService(c)) {
      try {
        const cardItems = await readPackItems(auditReadDb(c), id);
        await recordVersionBestEffort(c, "card_pack", id, packSnapshot(data, cardItems), "update", input?.note);
      } catch (auditError: any) {
        console.error("[card-packs:patch:version]", auditError?.message);
      }
    }
    return c.json(ok({ pack: data }, rid));
  } catch (patchError) {
    console.error("[card-packs:patch]", patchError);
    return err(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить пак");
  }
});

cardPacks.delete("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") || "");
  if (!UUID.test(id)) return err(c, rid, 422, "VALIDATION_ERROR", "Некорректный ID пака");
  const db = c.get("supabase");
  try {
    const { data, error } = await db
      .from("card_packs")
      .delete()
      .eq("id", id).eq("owner_id", c.get("user").id)
      .select("id").maybeSingle();
    if (error) throw error;
    if (!data) return err(c, rid, 404, "NOT_FOUND", "Пак не найден или не ваш");
    return c.json(ok({ deleted: true }, rid));
  } catch (deleteError) {
    console.error("[card-packs:delete]", deleteError);
    return err(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить пак");
  }
});
}
