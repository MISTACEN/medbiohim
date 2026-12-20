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
import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import type { GroupLibraryRouter } from "./group-library/types";
import { registerListCreateRoutes } from "./group-library/list-create";
import { registerItemRoutes } from "./group-library/item";
import { registerAccessRoutes } from "./group-library/access";
import { registerDownloadRoutes } from "./group-library/download";

const groupLibrary: GroupLibraryRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

registerListCreateRoutes(groupLibrary);
registerItemRoutes(groupLibrary);
registerAccessRoutes(groupLibrary);
registerDownloadRoutes(groupLibrary);

export default groupLibrary;
