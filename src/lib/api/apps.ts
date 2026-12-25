/**
 * MEDBIOHIM OS — конструктор мини-приложений (OS-APP-CONSTRUCTOR).
 *
 * Клиент API воркера: приложения и прогресс запуска (таблица `os_app_runs`).
 * Пути — только через реестр `endpoints.apps` (OS-APP-CONSTRUCTOR). Схема приложения — чистые данные, проверяется общим
 * реестром `src/lib/apps/blocks.ts` и на клиенте, и на сервере.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { ApiResult } from "./types";
import type { AppKind, BlockType, DataSource } from "@/lib/apps/blocks";

export type AppBlock = {
  id?: string;
  type: BlockType;
  title?: string;
  data_source: DataSource;
  params?: Record<string, unknown>;
  layout?: Record<string, number>;
  text?: string;
};

export type AppSchema = { blocks: AppBlock[] };

export type OsAppRow = {
  id: string;
  owner_id: string;
  kind: AppKind;
  title: string;
  description: string | null;
  schema: AppSchema;
  is_public: boolean;
  version: number;
  created_at: string;
  updated_at: string;
};

export type OsAppRunRow = {
  id: string;
  app_id: string;
  user_id: string;
  state: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type AppCreateInput = {
  kind: AppKind;
  title: string;
  description?: string | null;
  is_public?: boolean;
  schema: AppSchema;
};

export type AppPatchInput = Partial<AppCreateInput>;

export type AppListPayload = { items: OsAppRow[]; total: number; page: number; page_size: number };

export function listApps(options: RequestInit = {}): Promise<ApiResult<AppListPayload>> {
  return api<AppListPayload>(endpoints.apps.list(), options);
}

export function getApp(id: string, options: RequestInit = {}): Promise<ApiResult<{ app: OsAppRow }>> {
  return api<{ app: OsAppRow }>(endpoints.apps.detail(id), options);
}

export function createApp(input: AppCreateInput): Promise<ApiResult<{ app: OsAppRow }>> {
  return api<{ app: OsAppRow }>(endpoints.apps.list(), { method: "POST", body: JSON.stringify(input) });
}

export function updateApp(id: string, patch: AppPatchInput): Promise<ApiResult<{ app: OsAppRow }>> {
  return api<{ app: OsAppRow }>(endpoints.apps.detail(id), { method: "PATCH", body: JSON.stringify(patch) });
}

export function deleteApp(id: string): Promise<ApiResult<{ deleted: boolean; id: string }>> {
  return api<{ deleted: boolean; id: string }>(endpoints.apps.detail(id), { method: "DELETE" });
}

export function getAppRun(id: string, options: RequestInit = {}): Promise<ApiResult<{ run: OsAppRunRow | null }>> {
  return api<{ run: OsAppRunRow | null }>(endpoints.apps.run(id), options);
}

export function saveAppRun(
  id: string,
  state: Record<string, unknown>,
): Promise<ApiResult<{ run: OsAppRunRow }>> {
  return api<{ run: OsAppRunRow }>(endpoints.apps.run(id), {
    method: "PUT",
    body: JSON.stringify({ state }),
  });
}
