/**
 * Библиотека группы: список (GET /) и создание материала (POST /).
 * Вынесено из `routes/group-library.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import {
  applyAccessRules,
  planPersonalShare,
  planPublication,
  visibleGroupMaterials,
  type DownloadPolicy,
  type GroupLibraryMaterial,
  type MaterialListing,
} from "../../lib/group-library-rules";
import { UUID } from "../materials/shared";
import {
  MATERIAL_SELECT,
  allUuid,
  failJson,
  loadViewer,
  mapMaterial,
  materialJson,
  readIds,
  readJson,
  recipientGroupsFor,
  rejectionStatus,
  subjectFileIds,
} from "./shared";
import type { GroupLibraryRouter } from "./types";

export function registerListCreateRoutes(groupLibrary: GroupLibraryRouter) {
  /** GET / — доступные материалы: свои + группы + личные получатели. */
  groupLibrary.get("/", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    try {
      const viewer = await loadViewer(db, user.id);
      const groupFilter = String(c.req.query("group_id") || c.req.query("groupId") || "").trim();
      if (groupFilter && !UUID.test(groupFilter)) {
        return failJson(c, "VALIDATION_ERROR", "Некорректный ID группы", 422, rid);
      }
      const subjectRaw = String(
        c.req.query("subject_id") || c.req.query("subject") || c.req.query("subject_slug") || c.req.query("subjectSlug") || "",
      ).trim();
      const searchRaw = String(c.req.query("q") || c.req.query("search") || "").trim().toLowerCase().slice(0, 120);
      const subjectFiles = subjectRaw ? await subjectFileIds(db, subjectRaw) : null;

      const { data, error } = await db
        .from("group_library_materials")
        .select(MATERIAL_SELECT)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      let items = visibleGroupMaterials(viewer, (data || []).map(mapMaterial));
      if (groupFilter) items = items.filter((item) => item.groupIds.includes(groupFilter));
      if (subjectFiles) items = items.filter((item) => Boolean(item.fileId) && subjectFiles.has(String(item.fileId)));
      if (searchRaw) items = items.filter((item) => item.title.toLowerCase().includes(searchRaw));
      return c.json(ok({ items: items.map(materialJson) }, rid));
    } catch (error) {
      console.error("[group-library:list]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось загрузить библиотеку группы", 503, rid);
    }
  });

  /** POST / — создание материала: автор = auth.uid, публикация в 1..N групп. */
  groupLibrary.post("/", requireAuth, async (c) => {
    const rid = requestId();
    const db: any = c.get("supabase");
    const user = c.get("user");
    const body = await readJson(c);
    if (!body) return failJson(c, "VALIDATION_ERROR", "Ожидается JSON-объект материала", 422, rid);

    const title = String(body.title ?? "").trim();
    if (!title || title.length > 240) {
      return failJson(c, "VALIDATION_ERROR", "Название материала — от 1 до 240 символов", 422, rid);
    }
    const rawFileId = body.file_id ?? body.fileId;
    let fileId: string | null = null;
    if (rawFileId !== undefined && rawFileId !== null && String(rawFileId).trim() !== "") {
      const value = String(rawFileId).trim();
      if (!UUID.test(value)) return failJson(c, "VALIDATION_ERROR", "Некорректный ID файла", 422, rid);
      fileId = value;
    }
    const groupIds = readIds(body.group_ids ?? body.groupIds ?? (body.group_id !== undefined ? [body.group_id] : []));
    if (groupIds === null || !allUuid(groupIds)) {
      return failJson(c, "VALIDATION_ERROR", "Укажите корректные ID групп", 422, rid);
    }
    const recipientIds = readIds(
      body.recipient_user_ids ?? body.recipientUserIds ?? body.shared_with_user_ids ?? [],
    );
    if (recipientIds === null || !allUuid(recipientIds)) {
      return failJson(c, "VALIDATION_ERROR", "Некорректный ID получателя", 422, rid);
    }

    try {
      const viewer = await loadViewer(db, user.id);
      const publication = planPublication(viewer, null, groupIds);
      if (!publication.ok) {
        const first = publication.rejections[0];
        return failJson(c, first.code, first.message, rejectionStatus(first.code), rid, { rejections: publication.rejections });
      }
      if (fileId) {
        const { data: fileRow, error: fileError } = await db.from("files").select("id").eq("id", fileId).maybeSingle();
        if (fileError) throw fileError;
        if (!fileRow) return failJson(c, "VALIDATION_ERROR", "Файл не найден", 422, rid);
      }

      const draft: GroupLibraryMaterial = {
        id: "draft",
        title,
        ownerId: user.id,
        fileId,
        groupIds,
        sharedWithUserIds: [],
        access: { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: [] },
        uploadedAt: "",
      };
      const accessCheck = applyAccessRules(viewer, { ...draft, sharedWithUserIds: recipientIds }, {
        listing: (body.listing ?? "group") as MaterialListing,
        download: (body.download_policy ?? body.downloadPolicy ?? "viewers") as DownloadPolicy,
      });
      if (!accessCheck.ok) {
        const status = accessCheck.code === "NOT_A_MANAGER" ? 403 : 422;
        return failJson(c, accessCheck.code, accessCheck.message, status, rid);
      }

      let sharePlan: ReturnType<typeof planPersonalShare> | null = null;
      if (recipientIds.length) {
        const recipientGroupIds = await recipientGroupsFor(c, db, recipientIds);
        sharePlan = planPersonalShare({ viewer, material: draft, recipientIds, recipientGroupIds });
        if (!sharePlan.ok) {
          const first = sharePlan.rejections.find((item) => item.code === "NOT_A_MANAGER") ?? sharePlan.rejections[0];
          return failJson(c, first.code, first.message, rejectionStatus(first.code), rid, { rejections: sharePlan.rejections });
        }
      }

      const { listing, download } = accessCheck.access;
      const { data: created, error: insertError } = await db
        .from("group_library_materials")
        .insert({ owner_id: user.id, file_id: fileId, title, listing, download_policy: download })
        .select("id,owner_id,file_id,title,listing,download_policy,created_at,updated_at,deleted_at")
        .single();
      if (insertError || !created) throw insertError || new Error("group_library_materials insert failed");
      const materialId = String(created.id);

      try {
        const { error: groupsError } = await db
          .from("group_library_material_groups")
          .insert(groupIds.map((groupId) => ({ material_id: materialId, group_id: groupId, published_by: user.id })));
        if (groupsError) throw groupsError;
        if (sharePlan && sharePlan.addUserIds.length) {
          const { error: sharesError } = await db
            .from("group_library_shares")
            .insert(sharePlan.addUserIds.map((recipientId) => ({ material_id: materialId, recipient_id: recipientId, shared_by: user.id })));
          if (sharesError) throw sharesError;
        }
      } catch (childError) {
        try {
          await db.from("group_library_materials").delete().eq("id", materialId);
        } catch {
          /* best-effort rollback */
        }
        throw childError;
      }

      const material: GroupLibraryMaterial = {
        id: materialId,
        title,
        ownerId: String(user.id),
        fileId,
        groupIds,
        sharedWithUserIds: sharePlan ? sharePlan.addUserIds : [],
        access: { listing, download, coManagerUserIds: [], blockedUserIds: [] },
        uploadedAt: String(created.created_at ?? ""),
      };
      return c.json(ok({ item: materialJson(material) }, rid), 201);
    } catch (error) {
      console.error("[group-library:create]", error);
      return failJson(c, "DB_UNAVAILABLE", "Не удалось создать материал библиотеки", 503, rid);
    }
  });
}
