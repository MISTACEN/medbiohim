import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import type { CardPacksRouter } from "./card-packs/types";
import { registerListRoutes } from "./card-packs/01-list";
import { registerCrudRoutes } from "./card-packs/02-crud";
import { registerImportRoutes } from "./card-packs/03-import";
import { registerAiRoutes } from "./card-packs/04-ai";
import { registerPackAuditRoutes } from "./card-packs/05-audit";

const cardPacks: CardPacksRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// OS-CAT-06: версии/репорты. Первым — GET /reports должен опережать GET /:id.
registerPackAuditRoutes(cardPacks);
registerListRoutes(cardPacks);
registerCrudRoutes(cardPacks);
registerImportRoutes(cardPacks);
registerAiRoutes(cardPacks);

export default cardPacks;
