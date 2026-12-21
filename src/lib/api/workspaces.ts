/**
 * Рабочие пространства (OS-PERSONAL-SPACE, pack-256).
 *
 * Клиент API воркера «workspaces» (контракт —
 * `docs/WORKSPACES-DESIGN-2026-12-21.md` §3, маршрут `workers/api/src/routes/workspaces`).
 * Пространство — это набор ссылок и настроек: сами заметки, файлы, карточки и
 * лекции остаются в своих таблицах (`item_type` + `item_id`), ссылка хранит URL
 * в `text`. Все пути — через реестр `endpoints.workspaces`.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { ApiResult } from "./types";

export type WorkspaceKind = "personal" | "subject" | "group";
export type WorkspaceItemType = "note" | "card" | "file" | "link" | "question" | "lecture";

/** Строка `public.workspaces` (ответ воркера, `WORKSPACE_FIELDS`). */
export type WorkspaceRow = {
  id: string;
  owner_id: string;
  kind: WorkspaceKind;
  title: string;
  subject_id: string | null;
  plan_position_id: string | null;
  group_id: string | null;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

/** Строка `public.workspace_items` (ответ воркера, `ITEM_FIELDS`). */
export type WorkspaceItemRow = {
  id: string;
  workspace_id: string;
  item_type: WorkspaceItemType;
  /** Для `link` всегда null; для остальных — id/слаг объекта-источника. */
  item_id: string | null;
  /** Для `link` — URL `http(s)`; для остальных — необязательная подпись. */
  text: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type WorkspaceCreateInput = {
  kind: WorkspaceKind;
  title: string;
  subject_id?: string | null;
  plan_position_id?: string | null;
  group_id?: string | null;
  settings?: Record<string, unknown>;
};

export type WorkspacePatchInput = {
  title?: string;
  settings?: Record<string, unknown>;
  subject_id?: string | null;
  plan_position_id?: string | null;
};

export type WorkspaceItemInput = {
  item_type: WorkspaceItemType;
  item_id?: string | null;
  text?: string | null;
  sort_order?: number;
};

export type WorkspaceItemPatchInput = {
  sort_order?: number;
  text?: string | null;
};

/** GET `workspaces` — свои пространства + групповые своих активных групп. */
export function listWorkspaces(options: RequestInit = {}): Promise<ApiResult<{ items: WorkspaceRow[] }>> {
  return api<{ items: WorkspaceRow[] }>(endpoints.workspaces.list(), options);
}

/** POST `workspaces` — создать пространство (201 `{ workspace }`). */
export function createWorkspace(input: WorkspaceCreateInput): Promise<ApiResult<{ workspace: WorkspaceRow }>> {
  return api<{ workspace: WorkspaceRow }>(endpoints.workspaces.list(), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** GET `workspaces/:id` — пространство и его элементы. */
export function getWorkspace(
  id: string,
  options: RequestInit = {},
): Promise<ApiResult<{ workspace: WorkspaceRow; items: WorkspaceItemRow[] }>> {
  return api<{ workspace: WorkspaceRow; items: WorkspaceItemRow[] }>(endpoints.workspaces.detail(id), options);
}

/** PATCH `workspaces/:id` — название, настройки, привязки. */
export function updateWorkspace(
  id: string,
  patch: WorkspacePatchInput,
): Promise<ApiResult<{ workspace: WorkspaceRow }>> {
  return api<{ workspace: WorkspaceRow }>(endpoints.workspaces.detail(id), {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** DELETE `workspaces/:id` — удалить пространство (элементы каскадом). */
export function deleteWorkspace(id: string): Promise<ApiResult<{ deleted: boolean; id: string }>> {
  return api<{ deleted: boolean; id: string }>(endpoints.workspaces.detail(id), { method: "DELETE" });
}

/** GET `workspaces/:id/items` — элементы пространства. */
export function listWorkspaceItems(
  id: string,
  options: RequestInit = {},
): Promise<ApiResult<{ items: WorkspaceItemRow[] }>> {
  return api<{ items: WorkspaceItemRow[] }>(endpoints.workspaces.items(id), options);
}

/** POST `workspaces/:id/items` — добавить ссылку или ссылку на объект (201 `{ item }`). */
export function addWorkspaceItem(
  id: string,
  input: WorkspaceItemInput,
): Promise<ApiResult<{ item: WorkspaceItemRow }>> {
  return api<{ item: WorkspaceItemRow }>(endpoints.workspaces.items(id), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** PATCH `workspaces/:id/items/:itemId` — порядок и/или подпись. */
export function updateWorkspaceItem(
  id: string,
  itemId: string,
  patch: WorkspaceItemPatchInput,
): Promise<ApiResult<{ item: WorkspaceItemRow }>> {
  return api<{ item: WorkspaceItemRow }>(endpoints.workspaces.item(id, itemId), {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** DELETE `workspaces/:id/items/:itemId` — убрать элемент (сам объект не удаляется). */
export function deleteWorkspaceItem(
  id: string,
  itemId: string,
): Promise<ApiResult<{ deleted: boolean; id: string; workspace_id: string }>> {
  return api<{ deleted: boolean; id: string; workspace_id: string }>(endpoints.workspaces.item(id, itemId), {
    method: "DELETE",
  });
}
