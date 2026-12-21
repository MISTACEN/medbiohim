import { insertItems, normalizeItems, UUID, MAX_PACK_ITEMS, MAX_TITLE } from "./shared";
import { auditReadDb, registerAuditRoutes } from "../../lib/content-audit";
import type { CardPacksRouter } from "./types";

/** Снимок пака для content_versions: метаданные + карточки (порядок = порядок показа). */
export function packSnapshot(pack: any, items: any[]): Record<string, unknown> {
  return {
    title: pack?.title ?? null,
    description: pack?.description ?? null,
    subject_slug: pack?.subject_slug ?? null,
    subject_id: pack?.subject_id ?? null,
    items: (Array.isArray(items) ? items : []).slice(0, MAX_PACK_ITEMS).map((item: any) => ({
      front: String(item?.front ?? ""),
      back: String(item?.back ?? ""),
      image_file_id: item?.image_file_id || null,
    })),
  };
}

export async function readPackItems(db: any, packId: string): Promise<any[]> {
  const { data, error } = await db
    .from("card_pack_items")
    .select("front,back,image_file_id,order_index")
    .eq("pack_id", packId)
    .order("order_index", { ascending: true })
    .limit(MAX_PACK_ITEMS);
  if (error) throw error;
  return data || [];
}

/**
 * OS-CAT-06: версии и сообщения об ошибках для карт-паков.
 *   GET  /card-packs/:id/versions              — история (владелец; staff — тоже)
 *   POST /card-packs/:id/versions/restore      — откат { version_no } (только владелец)
 *   POST /card-packs/:id/reports               — сообщить об ошибке { kind?, message }
 *                                                (владелец; чужой опубликованный пак — тоже)
 *   GET  /card-packs/reports                   — свои/о своих (staff — все)
 *
 * ВАЖНО: вызывать ДО registerListRoutes — иначе GET /:id перехватит GET /reports.
 */
export function registerPackAuditRoutes(cardPacks: CardPacksRouter) {
  registerAuditRoutes(cardPacks, {
    entity: "card_pack",
    resolve: async (c, id, userId) => {
      if (!UUID.test(id)) return { ok: false, status: 404, code: "NOT_FOUND", message: "Пак не найден" };
      const db = auditReadDb(c);
      const { data: pack, error } = await db
        .from("card_packs")
        .select("id,owner_id,is_published")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!pack) return { ok: false, status: 404, code: "NOT_FOUND", message: "Пак не найден" };
      const ownerId = String(pack.owner_id || "");
      if (ownerId !== String(userId) && pack.is_published !== true) {
        // Чужой черновик не раскрываем: для постороннего его просто нет.
        return { ok: false, status: 404, code: "NOT_FOUND", message: "Пак не найден" };
      }
      return { ok: true, ownerId, reportableForOthers: pack.is_published === true };
    },
    restore: async (c, id, snapshot) => {
      const db = auditReadDb(c);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof snapshot.title === "string" && snapshot.title.trim()) {
        patch.title = snapshot.title.trim().slice(0, MAX_TITLE);
      }
      if (typeof snapshot.description === "string") {
        patch.description = snapshot.description.trim().slice(0, 1000);
      }
      if (typeof snapshot.subject_slug === "string") {
        patch.subject_slug = snapshot.subject_slug.trim().slice(0, 64) || null;
      }
      if (snapshot.subject_id === null || typeof snapshot.subject_id === "string") {
        const subjectId = String(snapshot.subject_id ?? "").trim();
        if (subjectId && !UUID.test(subjectId)) {
          return { ok: false, status: 422, code: "INVALID_VERSION", message: "В снимке версии некорректный subject_id" };
        }
        patch.subject_id = subjectId || null;
      }
      let restoredItems: Array<{ front: string; back: string; image_file_id: string | null }> | null = null;
      if (Array.isArray(snapshot.items)) {
        restoredItems = normalizeItems(snapshot.items);
        if (!restoredItems) {
          return { ok: false, status: 422, code: "INVALID_VERSION", message: "В снимке версии некорректные карточки" };
        }
      }
      // is_published не откатываем: откат содержимого не меняет видимость пака.
      const { data: updated, error } = await db
        .from("card_packs")
        .update(patch)
        .eq("id", id)
        .select("id,title,description,subject_slug,subject_id,is_published")
        .maybeSingle();
      if (error) throw error;
      if (!updated) return { ok: false, status: 404, code: "NOT_FOUND", message: "Пак не найден" };
      if (restoredItems) {
        const { error: deleteError } = await db.from("card_pack_items").delete().eq("pack_id", id);
        if (deleteError) throw deleteError;
        if (restoredItems.length) await insertItems(db, id, restoredItems);
      }
      return { ok: true, item: { ...updated, card_count: restoredItems ? restoredItems.length : undefined } };
    },
    snapshot: async (c, id) => {
      const db = auditReadDb(c);
      const { data: pack, error } = await db
        .from("card_packs")
        .select("title,description,subject_slug,subject_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!pack) return null;
      return packSnapshot(pack, await readPackItems(db, id));
    },
    ownedIds: async (c, userId) => {
      const db = auditReadDb(c);
      const { data, error } = await db.from("card_packs").select("id").eq("owner_id", userId).limit(200);
      if (error) throw error;
      return (data || []).map((row: any) => String(row?.id || "")).filter(Boolean);
    },
  });
}
