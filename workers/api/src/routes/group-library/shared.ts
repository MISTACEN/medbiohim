/**
 * Библиотека группы: константы, разбор строк БД и служебные чтения.
 * Вынесено из `routes/group-library.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { fail } from "../../lib/response";
import { createServiceClient } from "../../lib/supabase";
import {
  recipientGroupsFromRows,
  viewerFromRows,
  type DownloadPolicy,
  type GroupLibraryMaterial,
  type MaterialListing,
  type PlatformRole,
  type Viewer,
} from "../../lib/group-library-rules";
import { UUID } from "../materials/shared";

export const MATERIAL_SELECT =
  "id,owner_id,file_id,title,listing,download_policy,created_at,updated_at,deleted_at," +
  "group_library_material_groups(group_id),group_library_shares(recipient_id)," +
  "group_library_managers(user_id),group_library_blocks(user_id)";

export function failJson(c: any, code: string, message: string, status: number, rid: string, details?: unknown) {
  const { body, status: st } = fail(code, message, status, rid, details);
  return c.json(body, st as any);
}

export async function readJson(c: any): Promise<Record<string, unknown> | null> {
  try {
    const value = await c.req.json();
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function relList(value: unknown): Array<Record<string, any>> {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, any> => Boolean(item) && typeof item === "object");
  if (value && typeof value === "object") return [value as Record<string, any>];
  return [];
}

export function uniqIds(values: unknown): string[] {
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

export function mapMaterial(row: any): GroupLibraryMaterial {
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
export function materialJson(material: GroupLibraryMaterial) {
  return { ...material, description: null as string | null, externalUrl: null as string | null };
}

export function roleCodesFromRows(rows: unknown): string[] {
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

export function platformRoleFromCodes(codes: readonly string[]): PlatformRole {
  if (codes.includes("admin")) return "admin";
  if (codes.includes("teacher")) return "teacher";
  if (codes.includes("moderator")) return "moderator";
  return "student";
}

export async function loadViewer(db: any, userId: string): Promise<Viewer> {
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

export async function readMaterialRow(db: any, id: string): Promise<any | null> {
  const { data, error } = await db
    .from("group_library_materials")
    .select(MATERIAL_SELECT)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export function readIds(value: unknown): string[] | null {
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

export function requestedUserIds(body: Record<string, unknown>, arrayKeys: string[], singleKeys: string[]): string[] | null {
  for (const key of arrayKeys) {
    if (body[key] !== undefined) return readIds(body[key]);
  }
  for (const key of singleKeys) {
    if (body[key] !== undefined) return readIds(body[key]);
  }
  return [];
}

export function allUuid(ids: readonly string[]): boolean {
  return ids.every((id) => UUID.test(id));
}

/** Служебное чтение: RLS group_memberships видит только своё членство. */
export async function recipientGroupsFor(c: any, db: any, userIds: readonly string[]) {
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
export async function readBlockedIds(c: any, db: any, materialId: string): Promise<string[]> {
  const reader = createServiceClient(c.env) || db;
  const { data, error } = await reader
    .from("group_library_blocks")
    .select("user_id")
    .eq("material_id", materialId)
    .limit(200);
  if (error) throw error;
  return uniqIds(data);
}

export function rejectionStatus(code: string): number {
  return code === "NOT_A_MANAGER" || code === "NOT_ALLOWED" ? 403 : 422;
}

/** Разбор параметра-предмета: UUID subject_id либо slug через `materials.file_id`. */
export async function subjectFileIds(db: any, value: string): Promise<Set<string> | null> {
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
