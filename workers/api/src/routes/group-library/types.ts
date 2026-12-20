import type { Hono } from "hono";
import type { Env } from "../../env";
import type { AuthVariables } from "../../middleware/auth";

/** Общий тип роутера библиотеки группы (REFACTOR-LOC-1: подмодули получают его). */
export type GroupLibraryRouter = Hono<{ Bindings: Env; Variables: AuthVariables }>;
