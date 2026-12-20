import { Hono } from "hono";
import { BlobError } from "@upstash/blob";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { getStorageBackend } from "../lib/b2";
import { fetchWithTimeout } from "../lib/fetch-with-timeout";
import {
  MAX_BLOCKED,
  MAX_CO_MANAGERS,
  MAX_PERSONAL_RECIPIENTS,
  MAX_PUBLISH_GROUPS,
  applyAccessRules,
  canDeleteMaterial,
  canDownloadMaterial,
  canEditMaterial,
  canManageAccess,
  canManageMaterial,
  canViewMaterial,
  planPersonalShare,
  planPublication,
  recipientGroupsFromRows,
  viewerFromRows,
  visibleGroupMaterials,
  type DownloadPolicy,
  type GroupLibraryMaterial,
  type MaterialListing,
  type PlatformRole,
  type Viewer,
} from "../lib/group-library-rules";
import { UUID, fetchBlobObject, getBlobBucket, safeObjectKey } from "./materials/shared";

/**
 * /api/v1/group-library — библиотека группы (OS-CAT-02, стр. 83–87).
 *
 * Источник правды — `src/lib/group-library-rules.ts` (тот же модуль, что
 * проверяет клиент). RLS таблиц `group_library_*` из миграции
 * 20261217120000_group_library.sql остаётся вторым контуром: все запросы идут
 * клиентом пользователя (кроме служебного чтения членства получателей, которое
 * RLS скрывает от рядового автора).
 *
 * Контракт ответов — как у остальных маршрутов воркера:
 * `{ ok: true, data: { items | item }, requestId }`.
 */
const groupLibrary = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const MATERIAL_SELECT =
  "id,owner_id,file_id,title,listing,download_policy,created_at,updated_at,deleted_at," +
  "group_library_material_groups(group_id),group_library_shares(recipient_id)," +
  "group_library_managers(user_id),group_library_blocks(user_id)";

function failJson(c: any, code: string, message: string, status: number, rid: string, details?: unknown) {
  const { body, status: st } = fail(code, message, status, rid, details);
  return c.json(body, st as any);
}

async function readJson(c: any): Promise<Record<string, unknown> | null> {
  try {
    const value = await c.req.json();
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function relList(value: unknown): Array<Record<string, any>> {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, any> => Boolean(item) && typeof item === "object");
  if (value && typeof value === "object") return [value as Record<string, any>];
  return [];
}

function uniqIds(values: unknown): string[] {
  const out: string[] = [];
  const source = Array.isArray(values) ? values : values && typeof values === "object" ? [values] : [];
  for (const raw of source) {
    let id = "";
    if (raw && typeof raw === "object") {
      const item = raw as Record<string, unknown>;
      id = String(item.user_id ?? item.group_id ?? item.recipient_id ?? "").trim();
    } else {
      id = String(raw ?? "").trim();
    }
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function mapMaterial(row: any): GroupLibraryMaterial {
  const groupIds = uniqIds(relList(row.group_library_material_groups).map((item) => item.group_id));
  const sharedWithUserIds = uniqIds(relList(row.group_library_shares).map((item) => item.recipient_id));
  const coManagerUserIds = uniqIds(relList(row.group_library_managers).map((item) => item.user_id));
  const blockedUserIds = uniqIds(relList(row.group_library_blocks).map((item) => item.user_id));
  const listing: MaterialListing = row.listing === "recipients" ? "recipients" : "group";
  const download: DownloadPolicy = row.download_policy === "managers" ? "managers" : "viewers";
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    ownerId: String(row.owner_id ?? ""),
    fileId: row.file_id ? String(row.file_id) : null,
    groupIds,
    sharedWithUserIds,
    access: { listing, download, coManagerUserIds, blockedUserIds },
    uploadedAt: String(row.created_at ?? ""),
  };
}

/** Строка БД с вложенными связями → camelCase-вид правил + поля, которых ждёт UI. */
function materialJson(material: GroupLibraryMaterial) {
  return { ...material, description: null as string | null, externalUrl: null as string | null };
}

function roleCodesFromRows(rows: unknown): string[] {
  const out = new Set<string>();
  if (!Array.isArray(rows)) return [];
  for (const row of rows) {
    const related = Array.isArray((row as any)?.roles) ? (row as any).roles : [(row as any)?.roles];
    for (const role of related) {
      const code = String((role as any)?.code || role || "").trim().toLowerCase();
      if (code === "admin" || code === "teacher" || code === "moderator" || code === "student") out.add(code);
    }
  }
  return [...out];
}

function platformRoleFromCodes(codes: readonly string[]): PlatformRole {
  if (codes.includes("admin")) return "admin";
  if (codes.includes("teacher")) return "teacher";
  if (codes.includes("moderator")) return "moderator";
  return "student";
}

async function loadViewer(db: any, userId: string): Promise<Viewer> {
  const [rolesResult, membershipsResult] = await Promise.all([
    db.from("user_roles").select("roles(code)").eq("user_id", userId).limit(25),
    db
      .from("group_memberships")
      .select("group_id,role_in_group,is_active,groups(is_active)")
      .eq("user_id", userId)
      .eq("is_active", true)
      .limit(100),
  ]);
  if (rolesResult?.error) throw rolesResult.error;
  if (membershipsResult?.error) throw membershipsResult.error;
  return viewerFromRows({
    userId,
    platformRole: platformRoleFromCodes(roleCodesFromRows(rolesResult?.data)),
    rows: membershipsResult?.data,
  });
}

async function readMaterialRow(db: any, id: string): Promise<any | null> {
  const { data, error } = await db
    .from("group_library_materials")
    .select(MATERIAL_SELECT)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

function readIds(value: unknown): string[] | null {
  if (value === undefined || value === null || value === "") return [];
  if (typeof value === "string") {
    const out: string[] = [];
    for (const part of value.split(/[\s,;]+/)) {
      const id = part.trim();
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      const id = String(item ?? "").trim();
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  }
  return null;
}

function requestedUserIds(body: Record<string, unknown>, arrayKeys: string[], singleKeys: string[]): string[] | null {
  for (const key of arrayKeys) {
    if (body[key] !== undefined) return readIds(body[key]);
  }
  for (const key of singleKeys) {
    if (body[key] !== undefined) return readIds(body[key]);
  }
  return [];
}

function allUuid(ids: readonly string[]): boolean {
  return ids.every((id) => UUID.test(id));
}

/** Служебное чтение: RLS group_memberships видит только своё членство. */
async function recipientGroupsFor(c: any, db: any, userIds: readonly string[]) {
  if (!userIds.length) return {};
  const reader = createServiceClient(c.env) || db;
  const { data, error } = await reader
    .from("group_memberships")
    .select("user_id,group_id,is_active")
    .in("user_id", [...userIds])
    .eq("is_active", true)
    .limit(5000);
  if (error) throw error;
  return recipientGroupsFromRows(data);
}

/** Полный список запретов нужен соуправляющему, которому RLS его не отдаёт. */
async function readBlockedIds(c: any, db: any, materialId: string): Promise<string[]> {
  const reader = createServiceClient(c.env) || db;
  const { data, error } = await reader
    .from("group_library_blocks")
    .select("user_id")
    .eq("material_id", materialId)
    .limit(200);
  if (error) throw error;
  return uniqIds(data);
}

function rejectionStatus(code: string): number {
  return code === "NOT_A_MANAGER" || code === "NOT_ALLOWED" ? 403 : 422;
}

/** Разбор параметра-предмета: UUID subject_id либо slug через `materials.file_id`. */
async function subjectFileIds(db: any, value: string): Promise<Set<string> | null> {
  const raw = value.trim();
  if (!raw) return null;
  let subjectIds: string[] = [];
  if (UUID.test(raw)) {
    subjectIds = [raw];
  } else {
    const { data, error } = await db.from("subjects").select("id").eq("slug", raw).maybeSingle();
    if (error) throw error;
    if (data?.id) subjectIds = [String(data.id)];
  }
  if (!subjectIds.length) return new Set();
  const { data: links, error: linksError } = await db
    .from("materials")
    .select("file_id")
    .in("subject_id", subjectIds)
    .limit(2000);
  if (linksError) throw linksError;
  const ids = new Set<string>();
  for (const row of links || []) {
    const fileId = String((row as any)?.file_id || "").trim();
    if (fileId) ids.add(fileId);
  }
  return ids;
}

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

/** GET /:id/download — выдача файла по can_view + download_policy. */
groupLibrary.get("/:id/download", requireAuth, async (c) => {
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
    if (!canViewMaterial(viewer, material)) {
      return failJson(c, "NOT_FOUND", "Материал не найден", 404, rid);
    }
    if (!canDownloadMaterial(viewer, material)) {
      return failJson(c, "DOWNLOAD_FORBIDDEN", "Скачивание доступно только управляющим материала", 403, rid);
    }
    if (!material.fileId) {
      return failJson(c, "FILE_NOT_LINKED", "У материала нет прикреплённого файла", 404, rid);
    }
    const fileReader = createServiceClient(c.env) || db;
    const { data: file, error: fileError } = await fileReader
      .from("files")
      .select("id,original_name,mime_type,size_bytes,object_key,status")
      .eq("id", material.fileId)
      .maybeSingle();
    if (fileError) throw fileError;
    if (!file || (file.status && file.status !== "active")) {
      return failJson(c, "FILE_NOT_LINKED", "Файл материала не найден", 404, rid);
    }
    const objectKey = safeObjectKey(file.object_key);
    if (!objectKey) return failJson(c, "FILE_NOT_LINKED", "У файла материала нет пути в хранилище", 404, rid);

    const name = String(file.original_name || material.title || "material")
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/["\\;]/g, "_");
    const headers = (resolver: string, contentType: string, extra: Record<string, string> = {}) => ({
      "content-type": contentType,
      "content-disposition": `inline; filename="${name}"`,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
      "x-request-id": rid,
      "x-mbh-file-resolver": resolver,
      ...extra,
    });
    const declaredType = String(file.mime_type || "application/octet-stream");
    const publicBlobBase = (c.env.UPSTASH_BLOB_PUBLIC_BASE_URL || "https://b8a4f9f853fa.blob.upstash.io")
      .trim()
      .replace(/\/+$/, "");
    const publicUrl = `${publicBlobBase}/${objectKey.split("/").map((part) => encodeURIComponent(part)).join("/")}`;
    try {
      const publicResponse = await fetchWithTimeout(publicUrl, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(15_000),
      });
      if (publicResponse.ok && publicResponse.body) {
        const upstreamType = publicResponse.headers.get("content-type") || "";
        const contentType =
          !upstreamType || upstreamType === "application/octet-stream" ? declaredType : upstreamType;
        return new Response(publicResponse.body, {
          status: 200,
          headers: headers("group-library-public-v1", contentType, { "x-mbh-blob-key": encodeURI(objectKey) }),
        });
      }
    } catch (publicError) {
      console.warn("[group-library:download:public]", publicError instanceof Error ? publicError.message : String(publicError));
    }

    // Приватный SDK (Upstash) — как в materials/02-file.ts.
    try {
      const bucket = getBlobBucket(c.env);
      const hit = bucket ? await fetchBlobObject(bucket, [objectKey]) : null;
      if (hit) {
        return new Response(hit.object.body as any, {
          status: 200,
          headers: headers("group-library-v1", declaredType || hit.object.contentType || "application/octet-stream", {
            "x-mbh-blob-key": encodeURI(hit.key),
          }),
        });
      }
    } catch (blobError) {
      console.warn("[group-library:download:blob]", blobError instanceof Error ? blobError.message : String(blobError));
    }

    // Бэкенд загрузок /files/upload (B2/Upstash) — подписанная ссылка на чтение.
    try {
      const backend = getStorageBackend(c.env);
      if (backend) {
        const signed = await backend.signedReadUrl(objectKey);
        const signedResponse = await fetchWithTimeout(signed.url, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        if (signedResponse.ok && signedResponse.body) {
          return new Response(signedResponse.body, {
            status: 200,
            headers: headers(`group-library-${backend.provider}-v1`, declaredType),
          });
        }
      }
    } catch (backendError) {
      console.warn("[group-library:download:backend]", backendError instanceof Error ? backendError.message : String(backendError));
    }

    return failJson(c, "FILE_NOT_FOUND", "Файл не найден в хранилище.", 404, rid);
  } catch (error) {
    if (BlobError.is(error) && (error as { code?: string }).code === "not_found") {
      return failJson(c, "FILE_NOT_FOUND", "Файл не найден в хранилище.", 404, rid);
    }
    console.error("[group-library:download]", error);
    return failJson(c, "FILE_UNAVAILABLE", "Не удалось загрузить файл материала", 503, rid);
  }
});

export default groupLibrary;
