/**
 * Библиотека группы: правка (PATCH /:id) и мягкое удаление (DELETE /:id) материала.
 * Вынесено из `routes/group-library.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import {
  MAX_PUBLISH_GROUPS,
  applyAccessRules,
  canDeleteMaterial,
  canEditMaterial,
  canManageMaterial,
  canViewMaterial,
  planPublication,
  type DownloadPolicy,
  type GroupLibraryMaterial,
  type MaterialListing,
} from "../../lib/group-library-rules";
import { UUID } from "../materials/shared";
import {
  allUuid,
  failJson,
  loadViewer,
  mapMaterial,
  materialJson,
  readIds,
  readJson,
  readMaterialRow,
  rejectionStatus,
} from "./shared";
import type { GroupLibraryRouter } from "./types";

export function registerItemRoutes(groupLibrary: GroupLibraryRouter) {
  /** PATCH /:id — правка управляющими: название, доступ, публикация в группы. */
  groupLibrary.patch("/:id", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    const body = await readJson(c);
    if (!body) return failJson(c, "VALIDATION_ERROR", "Ожидается JSON-объект изменений", 422, rid);

    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);

      const update: Record<string, unknown> = {};
      const titleProvided = body.title !== undefined;
      const listingProvided = body.listing !== undefined;
      const downloadProvided = body.download_policy !== undefined || body.downloadPolicy !== undefined;
      const groupsProvided = body.group_ids !== undefined || body.groupIds !== undefined;

      if (titleProvided) {
        const title = String(body.title ?? "").trim();
        if (!title || title.length > 240) {
          return failJson(c, "VALIDATION_ERROR", "Название материала — от 1 до 240 символов", 422, rid);
        }
        if (!canEditMaterial(viewer, material)) {
          return failJson(c, "FORBIDDEN", "Редактировать материал может автор, староста его группы или преподаватель", 403, rid);
        }
        update.title = title;
      }

      let listing = material.access.listing;
      let download = material.access.download;
      if (listingProvided || downloadProvided) {
        const accessCheck = applyAccessRules(viewer, material, {
          ...(listingProvided ? { listing: body.listing as MaterialListing } : {}),
          ...(downloadProvided ? { download: (body.download_policy ?? body.downloadPolicy) as DownloadPolicy } : {}),
        });
        if (!accessCheck.ok) {
          return failJson(c, accessCheck.code, accessCheck.message, accessCheck.code === "NOT_A_MANAGER" ? 403 : 422, rid);
        }
        listing = accessCheck.access.listing;
        download = accessCheck.access.download;
        update.listing = listing;
        update.download_policy = download;
      }

      let nextGroupIds: string[] | null = null;
      if (groupsProvided) {
        if (!canManageMaterial(viewer, material)) {
          return failJson(c, "FORBIDDEN", "Менять публикацию материала может автор, староста его группы или преподаватель", 403, rid);
        }
        const ids = readIds(body.group_ids ?? body.groupIds);
        if (ids === null || !allUuid(ids)) {
          return failJson(c, "VALIDATION_ERROR", "Укажите корректные ID групп", 422, rid);
        }
        if (ids.length > MAX_PUBLISH_GROUPS) {
          return failJson(c, "TOO_MANY_GROUPS", `За одну публикацию — не больше ${MAX_PUBLISH_GROUPS} групп`, 422, rid);
        }
        const additions = ids.filter((groupId) => !material.groupIds.includes(groupId));
        const removals = material.groupIds.filter((groupId) => !ids.includes(groupId));
        if (additions.length) {
          const publication = planPublication(viewer, material, additions);
          if (!publication.ok) {
            const first = publication.rejections[0];
            return failJson(c, first.code, first.message, rejectionStatus(first.code), rid, { rejections: publication.rejections });
          }
        }
        if (removals.length) {
          const { error: removeError } = await db
            .from("group_library_material_groups")
            .delete()
            .eq("material_id", id)
            .in("group_id", removals);
          if (removeError) throw removeError;
        }
        if (additions.length) {
          const { error: addError } = await db
            .from("group_library_material_groups")
            .insert(additions.map((groupId) => ({ material_id: id, group_id: groupId, published_by: user.id })));
          if (addError) throw addError;
        }
        nextGroupIds = ids;
      }

      if (!titleProvided && !listingProvided && !downloadProvided && !groupsProvided) {
        return failJson(c, "VALIDATION_ERROR", "Нет полей для изменения", 422, rid);
      }
      if (Object.keys(update).length) {
        const { data: updated, error: updateError } = await db
          .from("group_library_materials")
          .update(update)
          .eq("id", id)
          .is("deleted_at", null)
          .select("id,updated_at")
          .maybeSingle();
        if (updateError) throw updateError;
        if (!updated) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      }

      const nextMaterial: GroupLibraryMaterial = {
        ...material,
        ...(update.title !== undefined ? { title: String(update.title) } : {}),
        groupIds: nextGroupIds ?? material.groupIds,
        access: { ...material.access, listing, download },
      };
      return c.json(ok({ item: materialJson(nextMaterial) }, rid));
    } catch (error) {
      console.error("[group-library:patch]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось обновить материал библиотеки", 503, rid);
    }
  });

  /** DELETE /:id — мягкое удаление (автор, преподаватель, админ). */
  groupLibrary.delete("/:id", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      if (!canDeleteMaterial(viewer, material)) {
        return failJson(c, "FORBIDDEN", "Удалять материал может только автор, преподаватель или администратор", 403, rid);
      }
      const { error } = await db
        .from("group_library_materials")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id)
        .is("deleted_at", null);
      if (error) throw error;
      return c.json(ok({ deleted: true, id }, rid));
    } catch (error) {
      console.error("[group-library:delete]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось удалить материал библиотеки", 503, rid);
    }
  });
}
