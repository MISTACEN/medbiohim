/**
 * Библиотека группы: личные получатели (shares), соуправляющие (managers) и запреты (blocks).
 * Вынесено из `routes/group-library.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import {
  MAX_BLOCKED,
  MAX_CO_MANAGERS,
  MAX_PERSONAL_RECIPIENTS,
  applyAccessRules,
  canManageAccess,
  canManageMaterial,
  canViewMaterial,
  planPersonalShare,
  type GroupLibraryMaterial,
} from "../../lib/group-library-rules";
import { UUID } from "../materials/shared";
import {
  allUuid,
  failJson,
  loadViewer,
  mapMaterial,
  materialJson,
  readBlockedIds,
  readJson,
  readMaterialRow,
  recipientGroupsFor,
  rejectionStatus,
  requestedUserIds,
} from "./shared";
import type { GroupLibraryRouter } from "./types";

export function registerAccessRoutes(groupLibrary: GroupLibraryRouter) {
  /** POST /:id/shares — личные получатели (стр. 84). */
  groupLibrary.post("/:id/shares", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    const body = await readJson(c);
    if (!body) return failJson(c, "VALIDATION_ERROR", "Ожидается JSON-объект получателя", 422, rid);
    const recipients = requestedUserIds(
      body,
      ["recipient_ids", "recipient_user_ids", "recipientUserIds", "user_ids"],
      ["user_id", "recipient_id", "recipientId"],
    );
    if (recipients === null || !allUuid(recipients)) {
      return failJson(c, "VALIDATION_ERROR", "Укажите корректный ID получателя", 422, rid);
    }
    if (recipients.length > MAX_PERSONAL_RECIPIENTS) {
      return failJson(
        c,
        "TOO_MANY_RECIPIENTS",
        `За один раз — не больше ${MAX_PERSONAL_RECIPIENTS} получателей`,
        422,
        rid,
      );
    }
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      let planMaterial = material;
      if (!canManageAccess(viewer, material)) {
        const blockedUserIds = await readBlockedIds(c, db, id);
        planMaterial = { ...material, access: { ...material.access, blockedUserIds } };
      }
      const recipientGroupIds = await recipientGroupsFor(c, db, recipients);
      const plan = planPersonalShare({ viewer, material: planMaterial, recipientIds: recipients, recipientGroupIds });
      if (!plan.ok) {
        const first = plan.rejections.find((item) => item.code === "NOT_A_MANAGER") ?? plan.rejections[0];
        return failJson(c, first.code, first.message, rejectionStatus(first.code), rid, { rejections: plan.rejections });
      }
      if (plan.addUserIds.length) {
        const { error } = await db.from("group_library_shares").insert(
          plan.addUserIds.map((recipientId) => ({ material_id: id, recipient_id: recipientId, shared_by: user.id })),
        );
        if (error) throw error;
      }
      const nextShared = [...new Set([...planMaterial.sharedWithUserIds, ...plan.addUserIds])];
      return c.json(
        ok(
          {
            added: plan.addUserIds,
            already: plan.alreadySharedUserIds,
            item: materialJson({ ...material, sharedWithUserIds: nextShared }),
          },
          rid,
        ),
      );
    } catch (error) {
      console.error("[group-library:shares:add]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось выдать личный доступ", 503, rid);
    }
  });

  /** DELETE /:id/shares/:userId — убрать личного получателя. */
  groupLibrary.delete("/:id/shares/:userId", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    const userId = String(c.req.param("userId") || "");
    if (!UUID.test(id) || !UUID.test(userId)) {
      return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала или получателя", 422, rid);
    }
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      if (!canManageMaterial(viewer, material)) {
        return failJson(c, "FORBIDDEN", "Убирать получателей может автор, староста его группы или преподаватель", 403, rid);
      }
      if (!material.sharedWithUserIds.includes(userId)) {
        return failJson(c, "SHARE_NOT_FOUND", "Получатель не найден в личном доступе", 404, rid);
      }
      const remaining = material.sharedWithUserIds.filter((item) => item !== userId);
      if (material.access.listing === "recipients" && remaining.length === 0) {
        return failJson(
          c,
          "RECIPIENTS_REQUIRED",
          "Режим «только получатели» требует хотя бы одного получателя",
          422,
          rid,
        );
      }
      const { error } = await db
        .from("group_library_shares")
        .delete()
        .eq("material_id", id)
        .eq("recipient_id", userId);
      if (error) throw error;
      return c.json(
        ok({ removed: true, item: materialJson({ ...material, sharedWithUserIds: remaining }) }, rid),
      );
    } catch (error) {
      console.error("[group-library:shares:remove]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось убрать личный доступ", 503, rid);
    }
  });

  /** POST /:id/managers — соуправляющие (стр. 87). */
  groupLibrary.post("/:id/managers", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    const body = await readJson(c);
    if (!body) return failJson(c, "VALIDATION_ERROR", "Ожидается JSON-объект соуправляющего", 422, rid);
    const managerIds = requestedUserIds(
      body,
      ["manager_ids", "co_manager_user_ids", "coManagerUserIds", "user_ids"],
      ["user_id", "manager_id", "managerId"],
    );
    if (managerIds === null || !allUuid(managerIds)) {
      return failJson(c, "VALIDATION_ERROR", "Укажите корректный ID соуправляющего", 422, rid);
    }
    if (!managerIds.length) return failJson(c, "VALIDATION_ERROR", "Не выбран соуправляющий", 422, rid);
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      if (!canManageAccess(viewer, material)) {
        return failJson(c, "FORBIDDEN", "Менять доступ к материалу может автор, староста его группы или преподаватель", 403, rid);
      }
      if (managerIds.includes(material.ownerId)) {
        return failJson(c, "OWNER_ALREADY_MANAGER", "Автор уже управляет материалом", 422, rid);
      }
      const blocked = managerIds.filter((userId) => material.access.blockedUserIds.includes(userId));
      if (blocked.length) {
        return failJson(c, "RECIPIENT_BLOCKED", "Заблокированный пользователь не может быть соуправляющим", 422, rid, {
          userIds: blocked,
        });
      }
      const merged = [...new Set([...material.access.coManagerUserIds, ...managerIds])];
      if (merged.length > MAX_CO_MANAGERS) {
        return failJson(c, "TOO_MANY_MANAGERS", `Соуправляющих — не больше ${MAX_CO_MANAGERS}`, 422, rid);
      }
      const check = applyAccessRules(viewer, material, { coManagerUserIds: merged });
      if (!check.ok) {
        return failJson(c, check.code, check.message, check.code === "NOT_A_MANAGER" ? 403 : 422, rid);
      }
      const added = check.access.coManagerUserIds.filter((userId) => !material.access.coManagerUserIds.includes(userId));
      if (added.length) {
        const { error } = await db
          .from("group_library_managers")
          .insert(added.map((userId) => ({ material_id: id, user_id: userId, granted_by: user.id })));
        if (error) throw error;
      }
      const nextMaterial: GroupLibraryMaterial = {
        ...material,
        access: { ...material.access, coManagerUserIds: check.access.coManagerUserIds, blockedUserIds: check.access.blockedUserIds },
      };
      return c.json(ok({ added, item: materialJson(nextMaterial) }, rid));
    } catch (error) {
      console.error("[group-library:managers:add]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось добавить соуправляющего", 503, rid);
    }
  });

  /** POST /:id/blocks — запрет доступа конкретному человеку (стр. 87). */
  groupLibrary.post("/:id/blocks", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const id = String(c.req.param("id") || "");
    if (!UUID.test(id)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID материала", 422, rid);
    const body = await readJson(c);
    if (!body) return failJson(c, "VALIDATION_ERROR", "Ожидается JSON-объект запрета", 422, rid);
    const blockIds = requestedUserIds(
      body,
      ["blocked_user_ids", "blockedUserIds", "user_ids"],
      ["user_id", "blocked_user_id", "blockedUserId"],
    );
    if (blockIds === null || !allUuid(blockIds)) {
      return failJson(c, "VALIDATION_ERROR", "Укажите корректный ID пользователя", 422, rid);
    }
    if (!blockIds.length) return failJson(c, "VALIDATION_ERROR", "Не выбран пользователь для запрета", 422, rid);
    try {
      const viewer = await loadViewer(db, user.id);
      const row = await readMaterialRow(db, id);
      if (!row) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      const material = mapMaterial(row);
      if (!canViewMaterial(viewer, material)) return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
      if (!canManageAccess(viewer, material)) {
        return failJson(c, "FORBIDDEN", "Менять доступ к материалу может автор, староста его группы или преподаватель", 403, rid);
      }
      const merged = [...new Set([...material.access.blockedUserIds, ...blockIds])];
      if (merged.length > MAX_BLOCKED) {
        return failJson(c, "TOO_MANY_BLOCKED", `В списке запрета — не больше ${MAX_BLOCKED}`, 422, rid);
      }
      const check = applyAccessRules(viewer, material, { blockedUserIds: merged });
      if (!check.ok) {
        return failJson(c, check.code, check.message, check.code === "NOT_A_MANAGER" ? 403 : 422, rid);
      }
      const added = check.access.blockedUserIds.filter((userId) => !material.access.blockedUserIds.includes(userId));
      if (added.length) {
        const { error } = await db
          .from("group_library_blocks")
          .insert(added.map((userId) => ({ material_id: id, user_id: userId, blocked_by: user.id })));
        if (error) throw error;
      }
      const nextMaterial: GroupLibraryMaterial = {
        ...material,
        access: { ...material.access, blockedUserIds: check.access.blockedUserIds, coManagerUserIds: check.access.coManagerUserIds },
      };
      return c.json(ok({ added, item: materialJson(nextMaterial) }, rid));
    } catch (error) {
      console.error("[group-library:blocks:add]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось запретить доступ", 503, rid);
    }
  });
}
