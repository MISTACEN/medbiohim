/**
 * Библиотека группы — серверные правила доступа (стр. 83–87).
 *
 * Зеркало `src/lib/groupLibrary.ts`: те же функции и те же ответы, чтобы
 * кнопка в интерфейсе и проверка в Worker'е не расходились. Тест
 * `src/lib/__tests__/group-library.test.ts` сверяет совпадение обоих модулей
 * на общей матрице случаев, поэтому правку правил нужно вносить в оба файла.
 *
 * Модуль без импортов: его можно проверять и из фронтового vitest, и из
 * `node --test` воркера. Таблиц под групповую библиотеку в БД пока нет —
 * черновик миграции: `database/migrations/20261217120000_group_library.sql`.
 */

export type GroupRole = "student" | "starosta";

export type PlatformRole = "student" | "teacher" | "moderator" | "admin";

export type GroupMembership = {
  groupId: string;
  role: GroupRole;
  isActive: boolean;
};

export type Viewer = {
  userId: string;
  platformRole: PlatformRole;
  memberships: GroupMembership[];
};

export type MaterialListing = "group" | "recipients";

export type DownloadPolicy = "viewers" | "managers";

export type MaterialAccessRules = {
  listing: MaterialListing;
  download: DownloadPolicy;
  coManagerUserIds: string[];
  blockedUserIds: string[];
};

export type GroupLibraryMaterial = {
  id: string;
  title: string;
  ownerId: string;
  fileId: string | null;
  groupIds: string[];
  sharedWithUserIds: string[];
  access: MaterialAccessRules;
  uploadedAt: string;
};

export type MaterialPermission =
  | "view"
  | "download"
  | "edit"
  | "delete"
  | "share"
  | "publish"
  | "manage_access";

export const MAX_PUBLISH_GROUPS = 20;
export const MAX_PERSONAL_RECIPIENTS = 200;
export const MAX_CO_MANAGERS = 20;
export const MAX_BLOCKED = 50;

function cleanIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const id = String(item ?? "").trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function normalizeViewer(viewer: Viewer | null | undefined): Viewer {
  if (!viewer || !viewer.userId) return { userId: "", platformRole: "student", memberships: [] };
  return {
    userId: String(viewer.userId).trim(),
    platformRole: viewer.platformRole,
    memberships: Array.isArray(viewer.memberships) ? viewer.memberships : [],
  };
}

export function isStaff(viewer: Viewer | null | undefined): boolean {
  const role = viewer?.platformRole;
  return role === "admin" || role === "teacher";
}

export function membershipIn(viewer: Viewer | null | undefined, groupId: string): GroupMembership | null {
  const id = String(groupId ?? "").trim();
  if (!viewer?.userId || !id) return null;
  return (viewer.memberships || []).find((m) => m && m.isActive && m.groupId === id) ?? null;
}

export function isGroupMember(viewer: Viewer | null | undefined, groupId: string): boolean {
  return Boolean(membershipIn(viewer, groupId));
}

export function isGroupStarosta(viewer: Viewer | null | undefined, groupId: string): boolean {
  return membershipIn(viewer, groupId)?.role === "starosta";
}

/** стр. 83: любой активный участник группы (и староста, и студент) загружает материалы. */
export function canUploadToGroup(viewer: Viewer | null | undefined, groupId: string): boolean {
  if (!viewer?.userId) return false;
  const id = String(groupId ?? "").trim();
  if (!id) return false;
  if (isStaff(viewer)) return true;
  return isGroupMember(viewer, id);
}

function isBlocked(viewer: Viewer, material: GroupLibraryMaterial): boolean {
  if (!viewer.userId || viewer.userId === material.ownerId) return false;
  return cleanIds(material.access.blockedUserIds).includes(viewer.userId);
}

export function canManageMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  if (isStaff(v)) return true;
  if (isBlocked(v, material)) return false;
  if (cleanIds(material.access.coManagerUserIds).includes(v.userId)) return true;
  return cleanIds(material.groupIds).some((groupId) => isGroupStarosta(v, groupId));
}

export function canManageAccess(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  if (isStaff(v)) return true;
  if (isBlocked(v, material)) return false;
  return cleanIds(material.groupIds).some((groupId) => isGroupStarosta(v, groupId));
}

export function canViewMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  if (isBlocked(v, material)) return false;
  if (isStaff(v)) return true;
  if (canManageMaterial(v, material)) return true;
  if (cleanIds(material.sharedWithUserIds).includes(v.userId)) return true;
  if (material.access.listing === "recipients") return false;
  return cleanIds(material.groupIds).some((groupId) => isGroupMember(v, groupId));
}

export function canDownloadMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  if (!canViewMaterial(viewer, material) || !material) return false;
  if (material.access.download === "managers") return canManageMaterial(viewer, material);
  return true;
}

export function canEditMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  return canManageMaterial(viewer, material);
}

export function canDeleteMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  return isStaff(v);
}

export function canShareMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  return canManageMaterial(viewer, material);
}

export function materialPermissionMatrix(
  viewer: Viewer | null | undefined,
  material: GroupLibraryMaterial | null | undefined,
): Record<MaterialPermission, boolean> {
  return {
    view: canViewMaterial(viewer, material),
    download: canDownloadMaterial(viewer, material),
    edit: canEditMaterial(viewer, material),
    delete: canDeleteMaterial(viewer, material),
    share: canShareMaterial(viewer, material),
    publish: canManageMaterial(viewer, material),
    manage_access: canManageAccess(viewer, material),
  };
}

export function visibleGroupMaterials<T extends GroupLibraryMaterial>(
  viewer: Viewer | null | undefined,
  materials: readonly T[],
): T[] {
  if (!Array.isArray(materials)) return [];
  return materials.filter((material) => canViewMaterial(viewer, material));
}

export type PublicationRejectionCode = "EMPTY_TARGETS" | "TOO_MANY_GROUPS" | "NOT_A_MANAGER" | "NOT_ALLOWED";

export type PublicationRejection = {
  groupId: string;
  code: PublicationRejectionCode;
  message: string;
};

export type PublicationPlan =
  | { ok: true; publishGroupIds: string[]; alreadyPublishedGroupIds: string[] }
  | { ok: false; rejections: PublicationRejection[] };

/** стр. 85 и 86: публикация в одну группу или сразу в несколько — атомарно. */
export function planPublication(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  targetGroupIds: readonly string[],
): PublicationPlan {
  const v = normalizeViewer(viewer);
  const targets = cleanIds(targetGroupIds);
  const rejections: PublicationRejection[] = [];

  if (!targets.length) {
    rejections.push({ groupId: "", code: "EMPTY_TARGETS", message: "Выберите хотя бы одну группу" });
  }
  if (targets.length > MAX_PUBLISH_GROUPS) {
    rejections.push({ groupId: "", code: "TOO_MANY_GROUPS", message: `За одну публикацию — не больше ${MAX_PUBLISH_GROUPS} групп` });
  }
  if (material && !canManageMaterial(v, material as GroupLibraryMaterial)) {
    rejections.push({ groupId: "", code: "NOT_A_MANAGER", message: "Материалом управляет только автор, староста его группы или преподаватель" });
  }

  const current = material ? cleanIds(material.groupIds) : [];
  const already: string[] = [];
  const publish: string[] = [];
  for (const groupId of targets) {
    if (!canUploadToGroup(v, groupId)) {
      rejections.push({ groupId, code: "NOT_ALLOWED", message: "Публиковать в группу может только её участник или преподаватель" });
      continue;
    }
    if (current.includes(groupId)) already.push(groupId);
    else publish.push(groupId);
  }

  if (rejections.length) return { ok: false, rejections };
  return { ok: true, publishGroupIds: publish, alreadyPublishedGroupIds: already };
}

export function planPublicationToGroup(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  groupId: string,
): PublicationPlan {
  return planPublication(viewer, material, [String(groupId ?? "").trim()]);
}

export function planPublicationToGroups(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  groupIds: readonly string[],
): PublicationPlan {
  return planPublication(viewer, material, groupIds);
}

export type ShareRejectionCode =
  | "NO_RECIPIENTS"
  | "TOO_MANY_RECIPIENTS"
  | "NOT_A_MANAGER"
  | "SELF_SHARE"
  | "RECIPIENT_BLOCKED"
  | "RECIPIENT_NOT_IN_GROUP";

export type ShareRejection = {
  userId: string;
  code: ShareRejectionCode;
  message: string;
};

export type SharePlan =
  | { ok: true; addUserIds: string[]; alreadySharedUserIds: string[] }
  | { ok: false; rejections: ShareRejection[] };

/** стр. 84: личное распространение конкретным людям из групп материала. */
export function planPersonalShare(input: {
  viewer: Viewer | null | undefined;
  material: GroupLibraryMaterial | null | undefined;
  recipientIds: readonly string[];
  recipientGroupIds?: Record<string, readonly string[]>;
}): SharePlan {
  const v = normalizeViewer(input.viewer);
  const material = input.material;
  const recipients = cleanIds(input.recipientIds);
  const rejections: ShareRejection[] = [];

  if (!material || !canManageMaterial(v, material)) {
    rejections.push({ userId: "", code: "NOT_A_MANAGER", message: "Распространять материал может автор, староста его группы или преподаватель" });
  }
  if (!recipients.length) {
    rejections.push({ userId: "", code: "NO_RECIPIENTS", message: "Не выбран ни один получатель" });
  }
  if (recipients.length > MAX_PERSONAL_RECIPIENTS) {
    rejections.push({ userId: "", code: "TOO_MANY_RECIPIENTS", message: `За один раз — не больше ${MAX_PERSONAL_RECIPIENTS} получателей` });
  }
  if (!material) return { ok: false, rejections };

  const materialGroups = cleanIds(material.groupIds);
  const blocked = cleanIds(material.access.blockedUserIds);
  const alreadyShared = cleanIds(material.sharedWithUserIds);
  const add: string[] = [];
  const already: string[] = [];
  const staff = isStaff(v);

  for (const userId of recipients) {
    if (userId === v.userId) {
      rejections.push({ userId, code: "SELF_SHARE", message: "Нельзя поделиться материалом с самим собой" });
      continue;
    }
    if (userId === material.ownerId) {
      already.push(userId);
      continue;
    }
    if (blocked.includes(userId)) {
      rejections.push({ userId, code: "RECIPIENT_BLOCKED", message: "Получатель в списке запрета материала" });
      continue;
    }
    const sharedGroups = cleanIds(input.recipientGroupIds?.[userId]);
    const sameGroup = materialGroups.some((groupId) => sharedGroups.includes(groupId));
    if (!sameGroup && !(staff && materialGroups.length === 0)) {
      rejections.push({ userId, code: "RECIPIENT_NOT_IN_GROUP", message: "Получатель не учится ни в одной из групп материала" });
      continue;
    }
    if (alreadyShared.includes(userId)) already.push(userId);
    else add.push(userId);
  }

  if (rejections.length) return { ok: false, rejections };
  return { ok: true, addUserIds: add, alreadySharedUserIds: already };
}

export type AccessChangeCode =
  | "NOT_A_MANAGER"
  | "OWNER_BLOCKED"
  | "RECIPIENTS_REQUIRED"
  | "INVALID_DOWNLOAD_POLICY"
  | "INVALID_LISTING";

export type AccessChangeResult =
  | { ok: true; access: MaterialAccessRules; changed: boolean }
  | { ok: false; code: AccessChangeCode; message: string };

/** стр. 87: правка правил доступа с проверкой инвариантов. */
export function applyAccessRules(
  viewer: Viewer | null | undefined,
  material: GroupLibraryMaterial | null | undefined,
  patch: Partial<Pick<MaterialAccessRules, "listing" | "download" | "coManagerUserIds" | "blockedUserIds">> | null | undefined,
): AccessChangeResult {
  if (!material || !canManageAccess(viewer, material)) {
    return { ok: false, code: "NOT_A_MANAGER", message: "Менять доступ к материалу может автор, староста его группы или преподаватель" };
  }
  const current: MaterialAccessRules = {
    listing: material.access.listing === "recipients" ? "recipients" : "group",
    download: material.access.download === "managers" ? "managers" : "viewers",
    coManagerUserIds: cleanIds(material.access.coManagerUserIds),
    blockedUserIds: cleanIds(material.access.blockedUserIds),
  };
  const p = patch ?? {};

  if (p.listing !== undefined && p.listing !== "group" && p.listing !== "recipients") {
    return { ok: false, code: "INVALID_LISTING", message: "Видимость бывает «вся группа» или «только получатели»" };
  }
  if (p.download !== undefined && p.download !== "viewers" && p.download !== "managers") {
    return { ok: false, code: "INVALID_DOWNLOAD_POLICY", message: "Скачивание бывает «всем, кому видно» или «только управляющим»" };
  }

  const next: MaterialAccessRules = {
    listing: p.listing ?? current.listing,
    download: p.download ?? current.download,
    coManagerUserIds: p.coManagerUserIds !== undefined ? cleanIds(p.coManagerUserIds).slice(0, MAX_CO_MANAGERS) : current.coManagerUserIds,
    blockedUserIds: p.blockedUserIds !== undefined ? cleanIds(p.blockedUserIds).slice(0, MAX_BLOCKED) : current.blockedUserIds,
  };

  if (next.blockedUserIds.includes(material.ownerId)) {
    return { ok: false, code: "OWNER_BLOCKED", message: "Автора нельзя добавить в список запрета" };
  }
  next.coManagerUserIds = next.coManagerUserIds.filter(
    (userId) => userId !== material.ownerId && !next.blockedUserIds.includes(userId),
  );
  if (next.listing === "recipients" && cleanIds(material.sharedWithUserIds).length === 0) {
    return { ok: false, code: "RECIPIENTS_REQUIRED", message: "Режим «только получатели» требует хотя бы одного получателя" };
  }

  const changed = JSON.stringify(next) !== JSON.stringify(current);
  return { ok: true, access: next, changed };
}

/* —— Адаптеры строк БД (group_memberships + groups) —— */

function relation(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return (value[0] as Record<string, unknown>) ?? null;
  if (value && typeof value === "object") return value as Record<string, unknown>;
  return null;
}

/**
 * Собирает Viewer из строк `group_memberships`:
 * `{ group_id, role_in_group, is_active, groups: { is_active } }`.
 * Неактивное членство и неактивная группа отбрасываются.
 */
export function viewerFromRows(input: {
  userId: string;
  platformRole: PlatformRole;
  rows: unknown;
}): Viewer {
  const memberships: GroupMembership[] = [];
  const list = Array.isArray(input.rows) ? input.rows : [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const groupId = String(row.group_id ?? "").trim();
    if (!groupId) continue;
    if (row.is_active === false) continue;
    const group = relation(row.groups);
    if (group && group.is_active === false) continue;
    memberships.push({
      groupId,
      role: String(row.role_in_group ?? "").trim() === "starosta" ? "starosta" : "student",
      isActive: true,
    });
  }
  return { userId: String(input.userId ?? "").trim(), platformRole: input.platformRole, memberships };
}

/** Активные группы получателей из строк `group_memberships` (для личного распространения). */
export function recipientGroupsFromRows(rows: unknown): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const list = Array.isArray(rows) ? rows : [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    if (row.is_active === false) continue;
    const userId = String(row.user_id ?? "").trim();
    const groupId = String(row.group_id ?? "").trim();
    if (!userId || !groupId) continue;
    (map[userId] ||= []).push(groupId);
  }
  return map;
}
