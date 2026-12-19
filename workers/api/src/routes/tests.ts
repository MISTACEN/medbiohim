import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import type { TestsRouter } from "./tests/types";
import { registerCatalogRoutes } from "./tests/01-catalog";
import { registerHistoryRoutes } from "./tests/02-history";
import { registerBankRoutes } from "./tests/03-banks";
import { registerAttemptRoutes } from "./tests/04-attempts";
import { registerDrillRoutes } from "./tests/05-drill";

import { registerRetestRoutes } from "./tests/06-retest";
import { registerReviewRoutes } from "./tests/07-review";
import { registerReadinessRoutes } from "./tests/08-readiness";
import { registerMistakesRoutes } from "./tests/mistakes";

const tests: TestsRouter = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

// Статический /retest обязан быть зарегистрирован до /:id из 03-banks,
// иначе Hono примет «retest» за id теста и GET вернёт 404.
// У-752: статический /mistakes — до /:id из 03-banks.
registerMistakesRoutes(tests);
registerRetestRoutes(tests);
registerReviewRoutes(tests);
registerReadinessRoutes(tests);
registerCatalogRoutes(tests);
registerHistoryRoutes(tests);
registerBankRoutes(tests);
registerAttemptRoutes(tests);
registerDrillRoutes(tests);

export default tests;
