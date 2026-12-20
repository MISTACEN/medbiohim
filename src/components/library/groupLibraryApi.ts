/**
 * Клиент API «Библиотека группы» (OS-CAT-02/03, волна 22).
 *
 * Маршрут Worker'а `/api/v1/group-library` (пак 211):
 *   GET    /                     — список доступных материалов (`?group_id=`)
 *   POST   /                     — создать материал (1..N групп, listing, download_policy)
 *   PATCH  /:id                  — правка материала (управляющие)
 *   DELETE /:id                  — мягкое удаление (автор / преподаватель / админ)
 *   POST   /:id/shares           — личный получатель `{ user_id }`
 *   DELETE /:id/shares/:userId   — убрать получателя
 *   POST   /:id/managers         — соуправляющий `{ user_id }`
 *   POST   /:id/blocks           — запрет доступа `{ user_id }`
 *   GET    /:id/download         — файл по правилу download_policy
 *
 * Конверт ответа — как у остальных маршрутов воркера:
 * `{ ok: true, data: { items | item }, requestId }`. Строки нормализуются к
 * `GroupLibraryMaterial` (camelCase правил + терпимость к snake_case из SQL),
 * чтобы UI не падал на строке без `access` и не зависел от имени колонки.
 */
import { api } from "@/lib/api/client";
import type { ApiError, ApiResult } from "@/lib/api/types";
import { API_URL, endpoints } from "@/lib/endpoints";
import type { AppUser } from "@/components/auth/AuthProvider";
import type {
  DownloadPolicy,
  GroupLibraryMaterial,
  GroupMembership,
  MaterialAccessRules,
  MaterialListing,
  PlatformRole,
  Viewer,
} from "@/lib/groupLibrary";

export const GROUP_LIBRARY_PATH = "/group-library";

export type GroupLibraryMaterialRow = GroupLibraryMaterial & {
  description: string | null;
  externalUrl: string | null;
};

export type GroupOption = { id: string; name: string };

export type GroupLibraryUploadPayload = {
  title: string;
  description?: string;
  file_id?: string | null;
  external_url?: string;
  group_ids: string[];
  listing: MaterialListing;
  download_policy: DownloadPolicy;
  recipient_user_ids?: string[];
};

export type GroupLibraryListResult =
  | { ok: true; items: GroupLibraryMaterialRow[] }
  | { ok: false; error: ApiError["error"] };

export function groupLibraryListPath(groupId?: string): string {
  const id = String(groupId ?? "").trim();
  return id ? `${GROUP_LIBRARY_PATH}?group_id=${encodeURIComponent(id)}` : GROUP_LIBRARY_PATH;
}

export function groupLibraryItemPath(id: string): string {
  return `${GROUP_LIBRARY_PATH}/${encodeURIComponent(id)}`;
}

/** Ссылка на скачивание идёт через тот же прокси `/api/v1`. */
export function groupLibraryDownloadUrl(id: string): string {
  return `${API_URL}${groupLibraryItemPath(id)}/download`;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const id = String(item ?? "").trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

function pickStringList(raw: Record<string, unknown>, ...keys: string[]): string[] {
  for (const key of keys) {
    if (Array.isArray(raw[key])) return stringList(raw[key]);
  }
  return [];
}

/** Строка API → `GroupLibraryMaterialRow`; null, если у записи нет id. */
export function normalizeGroupLibraryMaterial(raw: unknown): GroupLibraryMaterialRow | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = String(row.id ?? "").trim();
  if (!id) return null;
  const accessRaw = row.access && typeof row.access === "object" ? (row.access as Record<string, unknown>) : {};
  const coManagers = pickStringList(accessRaw, "coManagerUserIds", "co_manager_user_ids", "co_manager_ids");
  const blocked = pickStringList(accessRaw, "blockedUserIds", "blocked_user_ids", "blocked_ids");
  const listing = accessRaw.listing ?? row.listing;
  const download = accessRaw.download ?? row.download_policy ?? row.downloadPolicy;
  const fileIdRaw = row.fileId ?? row.file_id;
  const access: MaterialAccessRules = {
    listing: listing === "recipients" ? "recipients" : "group",
    download: download === "managers" ? "managers" : "viewers",
    coManagerUserIds: coManagers.length ? coManagers : pickStringList(row, "co_manager_user_ids", "coManagerUserIds", "coManagerIds"),
    blockedUserIds: blocked.length ? blocked : pickStringList(row, "blocked_user_ids", "blockedUserIds", "blockedIds"),
  };
  return {
    id,
    title: String(row.title ?? "").trim() || "Без названия",
    ownerId: String(row.ownerId ?? row.owner_id ?? "").trim(),
    fileId: typeof fileIdRaw === "string" && fileIdRaw.trim() ? fileIdRaw : null,
    groupIds: pickStringList(row, "groupIds", "group_ids"),
    sharedWithUserIds: pickStringList(row, "sharedWithUserIds", "shared_with_user_ids", "recipient_user_ids"),
    access,
    uploadedAt: String(row.uploadedAt ?? row.uploaded_at ?? row.created_at ?? ""),
    description: typeof row.description === "string" ? row.description : null,
    externalUrl:
      typeof row.externalUrl === "string"
        ? row.externalUrl
        : typeof row.external_url === "string"
          ? row.external_url
          : null,
  };
}

/** Зритель для правил `groupLibrary.ts` из профиля `useAuth()`. */
export function viewerFromUser(user: AppUser | null | undefined): Viewer | null {
  if (!user || !user.id) return null;
  const roles = new Set(
    [user.role, ...(Array.isArray(user.roles) ? user.roles : [])]
      .map((role) => String(role ?? "").trim().toLowerCase())
      .filter(Boolean),
  );
  const platformRole: PlatformRole =
    roles.has("admin") ? "admin" : roles.has("teacher") ? "teacher" : roles.has("moderator") ? "moderator" : "student";
  const memberships: GroupMembership[] = [];
  const add = (groupId: unknown, role: unknown) => {
    const id = String(groupId ?? "").trim();
    if (!id || memberships.some((member) => member.groupId === id)) return;
    memberships.push({ groupId: id, role: role === "starosta" ? "starosta" : "student", isActive: true });
  };
  for (const group of Array.isArray(user.groups) ? user.groups : []) add(group?.id, group?.role_in_group);
  add(user.groupId, user.groupRole);
  return { userId: String(user.id), platformRole, memberships };
}

/** Справочник групп пользователя (`GET /groups?mine=1`) для выбора 1..N групп. */
export async function listSelectableGroups(): Promise<GroupOption[]> {
  const result = await api<{ items?: Array<Record<string, unknown>> }>(endpoints.subjects.groups("mine=1"));
  if (!result.ok) return [];
  const rows = Array.isArray(result.data?.items) ? result.data.items : [];
  return rows
    .map((row) => ({
      id: String(row.id ?? "").trim(),
      name: String(row.display_name ?? row.name ?? row.id ?? "").trim(),
    }))
    .filter((row) => Boolean(row.id));
}

export async function listGroupLibrary(groupId?: string): Promise<GroupLibraryListResult> {
  const result = await api<{ items?: unknown[] }>(groupLibraryListPath(groupId));
  if (!result.ok) return { ok: false, error: result.error };
  const items = Array.isArray(result.data?.items)
    ? result.data.items
        .map(normalizeGroupLibraryMaterial)
        .filter((item): item is GroupLibraryMaterialRow => Boolean(item))
    : [];
  return { ok: true, items };
}

export async function createGroupLibraryMaterial(payload: GroupLibraryUploadPayload): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(GROUP_LIBRARY_PATH, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateGroupLibraryMaterial(id: string, patch: Record<string, unknown>): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(groupLibraryItemPath(id), {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function shareGroupLibraryMaterial(id: string, userId: string): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(`${groupLibraryItemPath(id)}/shares`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
}

export async function unshareGroupLibraryMaterial(id: string, userId: string): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(`${groupLibraryItemPath(id)}/shares/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
}

export async function addGroupLibraryManager(id: string, userId: string): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(`${groupLibraryItemPath(id)}/managers`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
}

export async function addGroupLibraryBlock(id: string, userId: string): Promise<ApiResult<Record<string, unknown>>> {
  return api<Record<string, unknown>>(`${groupLibraryItemPath(id)}/blocks`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
}
