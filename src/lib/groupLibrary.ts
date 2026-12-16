/**
 * Библиотека группы: загрузка (стр. 83), личное распространение (стр. 84),
 * публикация в выбранную группу (стр. 85), публикация сразу в несколько групп
 * (стр. 86), управление доступом и правами (стр. 87).
 *
 * Модуль чистый: без импортов, без обращений к сети и localStorage. Те же
 * решения принимает сервер (`workers/api/src/lib/group-library-rules.ts`);
 * тест сверяет совпадение обоих модулей, чтобы клиентская кнопка не обещала
 * то, что сервер потом запретит.
 *
 * Таблиц под групповую библиотеку в БД пока нет — черновик миграции лежит в
 * `database/migrations/20261217120000_group_library.sql` и НЕ применён.
 *
 * Модель прав (от сильного к слабому):
 *  1. автор материала и преподаватель/администратор — всё;
 *  2. запрет конкретному человеку (blockedUserIds) сильнее любого разрешения,
 *     кроме авторских прав;
 *  3. соуправляющий (coManagerUserIds) — редактирует и распространяет, но не
 *     удаляет и не меняет правила доступа;
 *  4. староста группы, в которую материал опубликован, — управляет им как
 *     автор (это куратор библиотеки своей группы);
 *  5. рядовой участник группы — смотрит и скачивает (если download ≠ managers);
 *  6. личный получатель (sharedWithUserIds) — смотрит и скачивает, даже если
 *     материал опубликован «только получателям» и не виден группе.
 */

export type GroupRole = "student" | "starosta";

export type PlatformRole = "student" | "teacher" | "moderator" | "admin";

/** Активное членство в группе; строка `group_memberships` + `groups.is_active`. */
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

/** Кому виден материал: всей группе(ам) публикации или только получателям. */
export type MaterialListing = "group" | "recipients";

/** Кто может скачивать файл: все, кому видно, или только управляющие. */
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
  /** Кто загрузил: `public.files.uploaded_by` / `group_library_materials.owner_id`. */
  ownerId: string;
  /** Файл в серверном хранилище; null — материал-заметка без файла. */
  fileId: string | null;
  /** Группы публикации; первая — домашняя. Пусто — черновик у автора. */
  groupIds: string[];
  /** Личные получатели распространения. */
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

export const MATERIAL_PERMISSIONS: readonly MaterialPermission[] = [
  "view",
  "download",
  "edit",
  "delete",
  "share",
  "publish",
  "manage_access",
];

export const PERMISSION_LABELS: Record<MaterialPermission, string> = {
  view: "Просмотр",
  download: "Скачивание",
  edit: "Редактирование",
  delete: "Удаление",
  share: "Личное распространение",
  publish: "Публикация в группы",
  manage_access: "Управление доступом",
};

/** Больше 20 групп за одну публикацию — почти наверняка ошибка выбора. */
export const MAX_PUBLISH_GROUPS = 20;
/** Потолок личного распространения за один раз. */
export const MAX_PERSONAL_RECIPIENTS = 200;
export const MAX_CO_MANAGERS = 20;
export const MAX_BLOCKED = 50;

/* —— Зритель —— */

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

/** Преподаватель и администратор ведут библиотеку любой группы. */
export function isStaff(viewer: Viewer | null | undefined): boolean {
  const role = viewer?.platformRole;
  return role === "admin" || role === "teacher";
}

export function membershipIn(viewer: Viewer | null | undefined, groupId: string): GroupMembership | null {
  const id = String(groupId ?? "").trim();
  if (!viewer?.userId || !id) return null;
  return (viewer.memberships || []).find((m) => m && m.isActive && m.groupId === id) ?? null;
}

/** Любой активный участник группы: и студент, и староста. */
export function isGroupMember(viewer: Viewer | null | undefined, groupId: string): boolean {
  return Boolean(membershipIn(viewer, groupId));
}

export function isGroupStarosta(viewer: Viewer | null | undefined, groupId: string): boolean {
  return membershipIn(viewer, groupId)?.role === "starosta";
}

/* —— стр. 83: загрузка любым участником —— */

/**
 * Загружать материал в библиотеку группы может любой её активный участник
 * (раньше это умел только староста/преподаватель), а преподаватель и
 * администратор — в любую группу. Неактивное членство и чужая группа — отказ.
 */
export function canUploadToGroup(viewer: Viewer | null | undefined, groupId: string): boolean {
  if (!viewer?.userId) return false;
  const id = String(groupId ?? "").trim();
  if (!id) return false;
  if (isStaff(viewer)) return true;
  return isGroupMember(viewer, id);
}

/* —— стр. 87: управление доступом —— */

function isBlocked(viewer: Viewer, material: GroupLibraryMaterial): boolean {
  if (!viewer.userId || viewer.userId === material.ownerId) return false;
  return cleanIds(material.access.blockedUserIds).includes(viewer.userId);
}

/**
 * Управлять материалом (править описание, публиковать в другие группы,
 * распространять) может автор, староста группы публикации, преподаватель,
 * администратор и явный соуправляющий. Запрет сильнее соуправления.
 */
export function canManageMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  if (isStaff(v)) return true;
  if (isBlocked(v, material)) return false;
  if (cleanIds(material.access.coManagerUserIds).includes(v.userId)) return true;
  return cleanIds(material.groupIds).some((groupId) => isGroupStarosta(v, groupId));
}

/**
 * Менять правила доступа (видимость, скачивание, запреты, соуправляющих)
 * может только автор, староста группы публикации или преподаватель/админ.
 * Соуправляющий редактирует содержимое, но не раздаёт права.
 */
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

/** Редактирование содержимого — как управление материалом. */
export function canEditMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  return canManageMaterial(viewer, material);
}

/** Удаление — только автор, преподаватель и администратор; староста и соуправляющий не удаляют. */
export function canDeleteMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  const v = normalizeViewer(viewer);
  if (!v.userId || !material) return false;
  if (v.userId === material.ownerId) return true;
  return isStaff(v);
}

/** Личное распространение — право управляющего материалом. */
export function canShareMaterial(viewer: Viewer | null | undefined, material: GroupLibraryMaterial | null | undefined): boolean {
  return canManageMaterial(viewer, material);
}

/** Полная матрица прав для кнопок карточки материала и для отчёта. */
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

/** Материалы, которые зрителю видно в списке библиотеки группы. */
export function visibleGroupMaterials<T extends GroupLibraryMaterial>(
  viewer: Viewer | null | undefined,
  materials: readonly T[],
): T[] {
  if (!Array.isArray(materials)) return [];
  return materials.filter((material) => canViewMaterial(viewer, material));
}

/* —— стр. 85 и 86: публикация в одну и сразу в несколько групп —— */

export type PublicationRejectionCode =
  | "EMPTY_TARGETS"
  | "TOO_MANY_GROUPS"
  | "NOT_A_MANAGER"
  | "NOT_ALLOWED";

export type PublicationRejection = {
  groupId: string;
  code: PublicationRejectionCode;
  message: string;
};

export const PUBLICATION_MESSAGES: Record<PublicationRejectionCode, string> = {
  EMPTY_TARGETS: "Выберите хотя бы одну группу",
  TOO_MANY_GROUPS: `За одну публикацию — не больше ${MAX_PUBLISH_GROUPS} групп`,
  NOT_A_MANAGER: "Материалом управляет только автор, староста его группы или преподаватель",
  NOT_ALLOWED: "Публиковать в группу может только её участник или преподаватель",
};

export type PublicationPlan =
  | { ok: true; publishGroupIds: string[]; alreadyPublishedGroupIds: string[] }
  | { ok: false; rejections: PublicationRejection[] };

/**
 * План публикации: одна цель (стр. 85) или сразу несколько (стр. 86) — одна и
 * та же функция. Правила:
 *  - повторная публикация существующего материала — только управляющему им;
 *  - в каждую целевую группу зритель должен иметь право загрузки (участник
 *    группы или преподаватель/админ), иначе — отказ по всей операции, чтобы
 *    не получилась «наполовину опубликованная» партия;
 *  - группы, куда материал уже опубликован, не дублируются, а попадают в
 *    alreadyPublishedGroupIds; если после этого публиковать нечего — ok с
 *    пустым списком;
 *  - дубликаты и пустые id в запросе схлопываются, порядок сохраняется.
 */
export function planPublication(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  targetGroupIds: readonly string[],
): PublicationPlan {
  const v = normalizeViewer(viewer);
  const targets = cleanIds(targetGroupIds);
  const rejections: PublicationRejection[] = [];

  if (!targets.length) {
    rejections.push({ groupId: "", code: "EMPTY_TARGETS", message: PUBLICATION_MESSAGES.EMPTY_TARGETS });
  }
  if (targets.length > MAX_PUBLISH_GROUPS) {
    rejections.push({ groupId: "", code: "TOO_MANY_GROUPS", message: PUBLICATION_MESSAGES.TOO_MANY_GROUPS });
  }
  if (material && !canManageMaterial(v, material as GroupLibraryMaterial)) {
    rejections.push({ groupId: "", code: "NOT_A_MANAGER", message: PUBLICATION_MESSAGES.NOT_A_MANAGER });
  }

  const current = material ? cleanIds(material.groupIds) : [];
  const already: string[] = [];
  const publish: string[] = [];
  for (const groupId of targets) {
    if (!canUploadToGroup(v, groupId)) {
      rejections.push({ groupId, code: "NOT_ALLOWED", message: PUBLICATION_MESSAGES.NOT_ALLOWED });
      continue;
    }
    if (current.includes(groupId)) already.push(groupId);
    else publish.push(groupId);
  }

  if (rejections.length) return { ok: false, rejections };
  return { ok: true, publishGroupIds: publish, alreadyPublishedGroupIds: already };
}

/** Публикация в одну выбранную группу (стр. 85) — частный случай плана. */
export function planPublicationToGroup(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  groupId: string,
): PublicationPlan {
  return planPublication(viewer, material, [String(groupId ?? "").trim()]);
}

/** Публикация одним действием в несколько групп (стр. 86). */
export function planPublicationToGroups(
  viewer: Viewer | null | undefined,
  material: Pick<GroupLibraryMaterial, "id" | "ownerId" | "groupIds" | "access"> | null | undefined,
  groupIds: readonly string[],
): PublicationPlan {
  return planPublication(viewer, material, groupIds);
}

/* —— стр. 84: личное распространение —— */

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

export const SHARE_MESSAGES: Record<ShareRejectionCode, string> = {
  NO_RECIPIENTS: "Не выбран ни один получатель",
  TOO_MANY_RECIPIENTS: `За один раз — не больше ${MAX_PERSONAL_RECIPIENTS} получателей`,
  NOT_A_MANAGER: "Распространять материал может автор, староста его группы или преподаватель",
  SELF_SHARE: "Нельзя поделиться материалом с самим собой",
  RECIPIENT_BLOCKED: "Получатель в списке запрета материала",
  RECIPIENT_NOT_IN_GROUP: "Получатель не учится ни в одной из групп материала",
};

export type SharePlan =
  | { ok: true; addUserIds: string[]; alreadySharedUserIds: string[] }
  | { ok: false; rejections: ShareRejection[] };

/**
 * План личного распространения: материал получают конкретные люди (в свой
 * раздел «Мне поделились»), а не вся группа. Правила:
 *  - распространяет только управляющий материалом;
 *  - получатель — не сам распространяющий и не в списке запрета;
 *  - получатель должен учиться хотя бы в одной из групп публикации
 *    (или в любой из уже открытых ему групп); преподаватель/админ вправе
 *    поделиться с любым зарегистрированным пользователем;
 *  - уже получившие материал повторно не добавляются;
 *  - при ошибке не добавляется никто (партия атомарна).
 */
export function planPersonalShare(input: {
  viewer: Viewer | null | undefined;
  material: GroupLibraryMaterial | null | undefined;
  recipientIds: readonly string[];
  /** Активные группы получателей: userId → groupId[] (данные сервера). */
  recipientGroupIds?: Record<string, readonly string[]>;
}): SharePlan {
  const v = normalizeViewer(input.viewer);
  const material = input.material;
  const recipients = cleanIds(input.recipientIds);
  const rejections: ShareRejection[] = [];

  if (!material || !canManageMaterial(v, material)) {
    rejections.push({ userId: "", code: "NOT_A_MANAGER", message: SHARE_MESSAGES.NOT_A_MANAGER });
  }
  if (!recipients.length) {
    rejections.push({ userId: "", code: "NO_RECIPIENTS", message: SHARE_MESSAGES.NO_RECIPIENTS });
  }
  if (recipients.length > MAX_PERSONAL_RECIPIENTS) {
    rejections.push({ userId: "", code: "TOO_MANY_RECIPIENTS", message: SHARE_MESSAGES.TOO_MANY_RECIPIENTS });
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
      rejections.push({ userId, code: "SELF_SHARE", message: SHARE_MESSAGES.SELF_SHARE });
      continue;
    }
    if (userId === material.ownerId) {
      // Автору материал уже доступен — просто не добавляем.
      already.push(userId);
      continue;
    }
    if (blocked.includes(userId)) {
      rejections.push({ userId, code: "RECIPIENT_BLOCKED", message: SHARE_MESSAGES.RECIPIENT_BLOCKED });
      continue;
    }
    const sharedGroups = cleanIds(input.recipientGroupIds?.[userId]);
    const sameGroup = materialGroups.some((groupId) => sharedGroups.includes(groupId));
    if (!sameGroup && !(staff && materialGroups.length === 0)) {
      rejections.push({ userId, code: "RECIPIENT_NOT_IN_GROUP", message: SHARE_MESSAGES.RECIPIENT_NOT_IN_GROUP });
      continue;
    }
    if (alreadyShared.includes(userId)) already.push(userId);
    else add.push(userId);
  }

  if (rejections.length) return { ok: false, rejections };
  return { ok: true, addUserIds: add, alreadySharedUserIds: already };
}

/* —— стр. 87: изменение правил доступа —— */

export type AccessChangeCode =
  | "NOT_A_MANAGER"
  | "OWNER_BLOCKED"
  | "RECIPIENTS_REQUIRED"
  | "INVALID_DOWNLOAD_POLICY"
  | "INVALID_LISTING";

export type AccessChangeResult =
  | { ok: true; access: MaterialAccessRules; changed: boolean }
  | { ok: false; code: AccessChangeCode; message: string };

export const ACCESS_CHANGE_MESSAGES: Record<AccessChangeCode, string> = {
  NOT_A_MANAGER: "Менять доступ к материалу может автор, староста его группы или преподаватель",
  OWNER_BLOCKED: "Автора нельзя добавить в список запрета",
  RECIPIENTS_REQUIRED: "Режим «только получатели» требует хотя бы одного получателя",
  INVALID_DOWNLOAD_POLICY: "Скачивание бывает «всем, кому видно» или «только управляющим»",
  INVALID_LISTING: "Видимость бывает «вся группа» или «только получатели»",
};

/**
 * Применяет правку правил доступа и проверяет инварианты:
 *  - менять права вправе только canManageAccess;
 *  - автор не может быть в списке запрета (иначе он потерял бы материал);
 *  - запрет сильнее соуправления: забаненный соуправляющий выпадает из списка;
 *  - «только получатели» без единого получателя бессмысленна — ошибка.
 * Возвращает новые правила и флаг changed (есть ли реальные отличия).
 */
export function applyAccessRules(
  viewer: Viewer | null | undefined,
  material: GroupLibraryMaterial | null | undefined,
  patch: Partial<Pick<MaterialAccessRules, "listing" | "download" | "coManagerUserIds" | "blockedUserIds">> | null | undefined,
): AccessChangeResult {
  if (!material || !canManageAccess(viewer, material)) {
    return { ok: false, code: "NOT_A_MANAGER", message: ACCESS_CHANGE_MESSAGES.NOT_A_MANAGER };
  }
  const current: MaterialAccessRules = {
    listing: material.access.listing === "recipients" ? "recipients" : "group",
    download: material.access.download === "managers" ? "managers" : "viewers",
    coManagerUserIds: cleanIds(material.access.coManagerUserIds),
    blockedUserIds: cleanIds(material.access.blockedUserIds),
  };
  const p = patch ?? {};

  if (p.listing !== undefined && p.listing !== "group" && p.listing !== "recipients") {
    return { ok: false, code: "INVALID_LISTING", message: ACCESS_CHANGE_MESSAGES.INVALID_LISTING };
  }
  if (p.download !== undefined && p.download !== "viewers" && p.download !== "managers") {
    return { ok: false, code: "INVALID_DOWNLOAD_POLICY", message: ACCESS_CHANGE_MESSAGES.INVALID_DOWNLOAD_POLICY };
  }

  const next: MaterialAccessRules = {
    listing: p.listing ?? current.listing,
    download: p.download ?? current.download,
    coManagerUserIds: p.coManagerUserIds !== undefined ? cleanIds(p.coManagerUserIds).slice(0, MAX_CO_MANAGERS) : current.coManagerUserIds,
    blockedUserIds: p.blockedUserIds !== undefined ? cleanIds(p.blockedUserIds).slice(0, MAX_BLOCKED) : current.blockedUserIds,
  };

  if (next.blockedUserIds.includes(material.ownerId)) {
    return { ok: false, code: "OWNER_BLOCKED", message: ACCESS_CHANGE_MESSAGES.OWNER_BLOCKED };
  }
  next.coManagerUserIds = next.coManagerUserIds.filter(
    (userId) => userId !== material.ownerId && !next.blockedUserIds.includes(userId),
  );
  if (next.listing === "recipients" && cleanIds(material.sharedWithUserIds).length === 0) {
    return { ok: false, code: "RECIPIENTS_REQUIRED", message: ACCESS_CHANGE_MESSAGES.RECIPIENTS_REQUIRED };
  }

  const changed = JSON.stringify(next) !== JSON.stringify(current);
  return { ok: true, access: next, changed };
}

/** Короткая сводка «кто что может» — для карточки материала и отчёта. */
export function materialAccessSummary(
  viewer: Viewer | null | undefined,
  material: GroupLibraryMaterial | null | undefined,
): { permissions: Record<MaterialPermission, boolean>; allowed: MaterialPermission[]; denied: MaterialPermission[]; note: string } {
  const permissions = materialPermissionMatrix(viewer, material);
  const allowed = MATERIAL_PERMISSIONS.filter((permission) => permissions[permission]);
  const denied = MATERIAL_PERMISSIONS.filter((permission) => !permissions[permission]);
  const note = allowed.length
    ? `Доступно: ${allowed.map((p) => PERMISSION_LABELS[p].toLowerCase()).join(", ")}`
    : "Материал недоступен";
  return { permissions, allowed, denied, note };
}
