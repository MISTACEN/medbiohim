import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { getCallerRoles } from "../../lib/caller-roles";
import { isValidCardImageUrl } from "./image-url";
import { UUID } from "./shared";
import type { SrsRouter } from "./types";

export function registerAdminImageRoutes(srs: SrsRouter) {
  srs.get("/admin/images", requireAuth, async (c) => {
    const rid = requestId();
    const user = c.get("user");
    const supabase = c.get("supabase");
    try {
      const roles = await getCallerRoles(supabase, user.id);
      if (!roles.includes("admin") && !roles.includes("teacher")) {
        const { body, status } = fail("FORBIDDEN", "Требуются права администратора или преподавателя", 403, rid);
        return c.json(body, status as 403);
      }

      const { data: cards, error: cardsError } = await supabase
        .from("srs_cards")
        .select("id,user_id,source_type,source_id,source_key,front,back,subject_id,subject_slug,topic,image_url,created_at")
        .is("image_url", null)
        .order("created_at", { ascending: false })
        .limit(200);

      if (cardsError) throw cardsError;

      const { data: feedCards, error: feedError } = await supabase
        .from("trainer_feed_cards")
        .select("id,preparation")
        .eq("is_published", true)
        .limit(500);

      if (feedError) throw feedError;

      const preparations = (feedCards || []).map((row: any) => {
        const prep = row.preparation || {};
        return {
          id: row.id,
          name: String(prep.name || "").trim(),
          image_url: String(prep.imageUrl || prep.imagePath || "").trim(),
        };
      }).filter((p: any) => p.name && p.image_url);

      return c.json(ok({ cards: cards || [], preparations }, rid));
    } catch (error) {
      console.error("[srs:admin-images]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось загрузить карточки и препараты", 503, rid);
      return c.json(body, status as 503);
    }
  });

  srs.post("/cards/:id/image", requireAuth, async (c) => {
    const rid = requestId();
    const user = c.get("user");
    const supabase = c.get("supabase");
    const id = String(c.req.param("id") || "");

    if (!UUID.test(id)) {
      const { body, status } = fail("VALIDATION_ERROR", "Некорректный ID карточки", 422, rid);
      return c.json(body, status as 422);
    }

    try {
      const roles = await getCallerRoles(supabase, user.id);
      if (!roles.includes("admin") && !roles.includes("teacher")) {
        const { body, status } = fail("FORBIDDEN", "Требуются права администратора или преподавателя", 403, rid);
        return c.json(body, status as 403);
      }

      let payload: any = {};
      try {
        payload = await c.req.json();
      } catch {}

      const imageUrl = String(payload?.image_url || "").trim();
      if (!isValidCardImageUrl(imageUrl)) {
        const { body, status } = fail(
          "VALIDATION_ERROR",
          "Неверный URL изображения (требуется https://, /content/… или ключ бакета content/…, library/…, study/…, длина < 500)",
          400,
          rid,
        );
        return c.json(body, status as 400);
      }

      const { data, error } = await supabase
        .from("srs_cards")
        .update({
          image_url: imageUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("id,image_url")
        .single();

      if (error) throw error;
      if (!data) {
        const { body, status } = fail("NOT_FOUND", "Карточка не найдена", 404, rid);
        return c.json(body, status as 404);
      }

      return c.json(ok({ updated: true, card: data }, rid));
    } catch (error) {
      console.error("[srs:card-image-update]", error);
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось обновить изображение карточки", 503, rid);
      return c.json(body, status as 503);
    }
  });
}
