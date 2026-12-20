/**
 * OS-CAT-07 / OS-PERSONAL-SPACE — рабочие пространства (workspaces).
 *
 * Каркас маршрута (черновик): CRUD пространств + элементы-ссылки.
 * Схема и RLS — database/migrations/20261221draft_workspaces.sql (черновик,
 * НЕ применён к прод-БД). Проект — docs/WORKSPACES-DESIGN-2026-12-21.md.
 * Маршрут НЕ зарегистрирован в src/index.ts: строку регистрации добавляет
 * координатор (см. отчёт пака).
 *
 * Права (зеркалят RLS, SQL §4):
 *  - чтение: владелец, staff (роли admin/teacher), активный участник группы
 *    для kind='group';
 *  - запись (правка/удаление/состав): владелец или staff;
 *  - чужие/невидимые пространства отдаём 404 (не раскрываем существование),
 *    видимые, но не свои (участник группы) при попытке записи — 403.
 *
 * Объекты не копируются (§9.2 Тома V): workspace_items хранит только
 * (item_type, item_id) или URL; заметки, карточки, файлы, вопросы и лекции
 * остаются в своих таблицах (notes, srs_cards, files, questions, site_content).
 */
import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import type { WorkspacesRouter } from "./workspaces/types";
import { registerSpaceRoutes } from "./workspaces/spaces";
import { registerItemRoutes } from "./workspaces/items";

const workspaces: WorkspacesRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

registerSpaceRoutes(workspaces);
registerItemRoutes(workspaces);

export default workspaces;
