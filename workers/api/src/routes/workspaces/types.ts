import type { Hono } from "hono";
import type { Env } from "../../env";
import type { AuthVariables } from "../../middleware/auth";

/** Общий тип роутера рабочих пространств (REFACTOR-LOC-1: подмодули получают его). */
export type WorkspacesRouter = Hono<{ Bindings: Env; Variables: AuthVariables }>;
