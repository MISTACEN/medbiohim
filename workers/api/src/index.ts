/**
 * MEDBIOHIM API — Cloudflare Workers + Hono
 * SINGLE canonical production Worker (medbiohim-api).
 *
 * Do not maintain a parallel student API in integrations/cloudflare-api or artifacts.
 * Shadow (medbiohim-api-shadow) remains only as MEDBIOHIM_UPSTREAM fallback for true 501s.
 * Telegram account-link confirmation is secret-checked and delegates atomic writes to a service-only RPC.
 */
import { Hono } from "hono";
import type { Env } from "./env";
import { corsMiddleware } from "./middleware/cors";
import { securityHeaders } from "./middleware/security";
import { originGuard } from "./middleware/origin";
import { fail, requestId } from "./lib/response";
import { logApiError } from "./lib/api-error-log";
import { createServiceClient } from "./lib/supabase";

import health from "./routes/health";
import auth from "./routes/auth";
import me from "./routes/me";
import meNextStep from "./routes/me-next-step";
import dashboard from "./routes/dashboard";
import subjects from "./routes/subjects";
import groups from "./routes/groups";
import schedule from "./routes/schedule";
import scheduleIcal from "./routes/schedule-ical";
import scheduleFeed from "./routes/schedule-feed";
import scheduleResolve from "./routes/schedule-resolve";
import lessonPlan from "./routes/lesson-plan";
import curriculum from "./routes/curriculum";
import curriculumPlan from "./routes/curriculum-plan";
import homework from "./routes/homework";
import assignments from "./routes/assignments";
import topics from "./routes/topics";
import submissions from "./routes/submissions";
import planner from "./routes/planner";
import academic from "./routes/academic";
import studyPrep from "./routes/study-prep";
import attestationProgress from "./routes/attestation-progress";
import studyOverview from "./routes/study-overview";
import attendance from "./routes/attendance";
import lectures from "./routes/lectures";
import myLectures from "./routes/my-lectures";
import myQuestions from "./routes/my-questions";
import myTools from "./routes/my-tools";
import materials from "./routes/materials";
import groupLibrary from "./routes/group-library";
import contentSources from "./routes/content-sources";
import contentCollections from "./routes/content-collections";
import tests from "./routes/tests";
import preparation from "./routes/preparation";
import tickets from "./routes/tickets";
import examQuestions from "./routes/exam-questions";
import league from "./routes/league";
import my from "./routes/my";
import questions from "./routes/questions";
import questionFixes from "./routes/question-fixes";
import questionOfDay from "./routes/question-of-day";
import questionsPractice from "./routes/questions-practice";
import questionsConfidence from "./routes/questions-confidence";
import questionTraps from "./routes/question-traps";
import agentsRoutes from "./routes/agents";
import contentLinksRoutes from "./routes/content-links";
import favorites from "./routes/favorites";
import notes from "./routes/notes";
import workspaces from "./routes/workspaces";
import jobsStatus from "./routes/jobs-status";
import notifications from "./routes/notifications";
import automations from "./routes/automations";
import apps from "./routes/apps";
import announcements from "./routes/announcements";
import contentChangelog from "./routes/content-changelog";
import knowledge from "./routes/knowledge";
import search from "./routes/search";
import trainings from "./routes/trainings";
import trainers from "./routes/trainers";
import progress from "./routes/progress";
import activity from "./routes/activity";
import srs from "./routes/srs";
import cardPacks from "./routes/card-packs";
import sessions from "./routes/sessions";
import settings from "./routes/settings";
import accountData from "./routes/export";
import presence from "./routes/presence";
import community from "./routes/community";
import calculators from "./routes/calculators";
import references from "./routes/references";
import ownQuiz from "./routes/own-quiz";
import ai from "./routes/ai";
import aiConfig from "./routes/ai-config";
import chemistry from "./routes/chemistry";
import plans from "./routes/plans";
import storage from "./routes/storage";
import adminRoutes from "./routes/admin";
import adminSchedule from "./routes/admin-schedule";
import histology from "./routes/histology";
import preparations from "./routes/preparations";
import files from "./routes/files";
import telegram from "./routes/telegram";
import telegramIngest from "./routes/telegram-ingest";
import telegramDigest from "./routes/telegram-digest";
import telegramTrainer from "./routes/telegram-trainer";
import labs from "./routes/labs";
import attestations from "./routes/attestations";
import adminAttestations from "./routes/admin-attestations";
import adminAccount from "./routes/admin-account";
import integrations from "./routes/integrations";
import externalPlatforms from "./routes/external-platforms";
import questionComments from "./routes/question-comments";
import workshop from "./routes/workshop";
import adminWorkshopConvert from "./routes/admin-workshop-convert";
import adminAiUsage from "./routes/admin-ai-usage";
import adminAiEvents from "./routes/admin-ai-events";
import flags from "./routes/admin-flags";
import adminContentExtras from "./routes/admin-content-extras";
import mentor from "./routes/mentor";
import diagnosticum from "./routes/diagnosticum";
import colloquium from "./routes/colloquium";
import practice from "./routes/practice";
import staff from "./routes/staff";
import teacher from "./routes/teacher/index";
import access from "./routes/access";
import block8 from "./routes/block8";
import { moduleGate, teacherBlock } from "./lib/module-access";
import { requireAuth, type AuthVariables } from "./middleware/auth";

/**
 * Студенческий маршрут с блокировкой teacher (директива владельца: преподаватель
 * работает только в кабинете и ничего студенческого не видит). Доступ студентов
 * и модераторов не меняется — teacherBlock запрещает только роль teacher.
 */
function studentOnly(
  router: Hono<{ Bindings: Env; Variables: AuthVariables }>,
) {
  const wrapped = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  wrapped.use("*", requireAuth);
  wrapped.use("*", teacherBlock());
  wrapped.route("/", router);
  return wrapped;
}

/**
 * Авторский маршрут (личный банк вопросов, авторские лекции, инструменты
 * импорта): каждая строка серверно помечена автором (author_id/created_by),
 * чтение/запись фильтруются по текущему пользователю — студенческих данных
 * здесь нет по построению. Рабочее место преподавателя легитимно пишет в эти
 * домены (ImportTest → «личный банк», публикации), поэтому teacherBlock здесь
 * не применяется: он рвал спроектированный учительский поток, приёмка
 * 2026-11-22 зафиксировала отказ «студенческие разделы недоступны» на
 * сохранении вопросов из импорта теста.
 */
function authorOnly(
  router: Hono<{ Bindings: Env; Variables: AuthVariables }>,
) {
  const wrapped = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  wrapped.use("*", requireAuth);
  wrapped.route("/", router);
  return wrapped;
}

/**
 * Маршруты раздела под централизованным доступом (Access Control).
 * requireAuth уже требует токен на каждом внутреннем маршруте, поэтому
 * повторная аутентификация безопасна; moduleGate после неё проверяет,
 * открыт ли раздел пользователю (admin/teacher проходят всегда).
 */
function gatedModule(
  moduleKey: string,
  router: Hono<{ Bindings: Env; Variables: AuthVariables }>,
  options: { denyRoles?: readonly string[] } = {},
) {
  const gated = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  gated.use("*", requireAuth);
  gated.use("*", moduleGate(moduleKey, options));
  gated.route("/", router);
  return gated;
}

const app = new Hono<{ Bindings: Env }>();

app.use("*", corsMiddleware);
app.use("*", securityHeaders);
app.use("*", async (c, next) => {
  const rid = requestId();
  c.header("x-request-id", rid);
  c.header("x-mbh-api-source", "cloudflare");
  await next();
});

app.route("/", health);

const v1 = new Hono<{ Bindings: Env }>();

// B-031: мутации /api/v1 с чужим Origin — 403 до маршрута.
v1.use("*", originGuard);

v1.use("*", async (c, next) => {
  const legacyRequest = c.req.raw.clone();
  await next();
  if (c.res.status !== 501 || !c.env.MEDBIOHIM_UPSTREAM) return;
  try {
    // Hono has already finalized the downstream response after `next()`.
    // Assign the fallback response to c.res so it actually replaces the 501.
    c.res = await c.env.MEDBIOHIM_UPSTREAM.fetch(legacyRequest);
    return c.res;
  } catch (error) {
    console.error("[medbiohim-api:legacy-fallback]", error);
    const { body, status } = fail(
      "LEGACY_UPSTREAM_UNAVAILABLE",
      "Совместимый API временно недоступен",
      502
    );
    c.res = c.json(body, status as 502);
    return c.res;
  }
});

function rewriteRequest(req: Request, pathname: string): Request {
  const url = new URL(req.url);
  url.pathname = pathname;
  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers: req.headers,
    redirect: req.redirect,
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = req.body;
    init.duplex = "half";
  }
  return new Request(url.toString(), init);
}

v1.get("/auth/me", (c) => me.fetch(rewriteRequest(c.req.raw, "/"), c.env));
v1.post("/files/upload", (c) =>
  storage.fetch(rewriteRequest(c.req.raw, "/upload"), c.env)
);

v1.route("/auth", auth);
v1.route("/me", gatedModule("subjects", meNextStep));
v1.route("/me", me);
v1.route("/dashboard", studentOnly(dashboard));
v1.route("/subjects", gatedModule("subjects", subjects));
v1.route("/groups", studentOnly(groups));
v1.route("/schedule", gatedModule("schedule", schedule));
v1.route("/schedule", gatedModule("schedule", scheduleIcal));
v1.route("/schedule", gatedModule("schedule", scheduleFeed));
// У-465: резолвер группы для старосты — без moduleGate (иначе teacher/староста 403)
v1.route("/cohort", scheduleResolve);
v1.route("/lesson-plan", studentOnly(lessonPlan));
v1.route("/curriculum", studentOnly(curriculum));
v1.route("/curriculum-plan", studentOnly(curriculumPlan));
// Alias: some clients call /plans — map to curriculum (avoid 501)
v1.get("/plans", (c) => curriculum.fetch(rewriteRequest(c.req.raw, "/"), c.env));
v1.route("/homeworks", studentOnly(homework));
v1.route("/assignments", gatedModule("assignments", assignments));
v1.route("/topics", studentOnly(topics));
v1.route("/homework", studentOnly(homework));
// Оценка/возврат работы — проверяющие маршруты кабинета преподавателя, а не
// студенческие. teacherBlock накрывал их 403 до обработчика (B-262), хотя
// внутри уже есть проверка роли (capability teacher.submissions.grade) и области
// canReviewSubmission. Студентов и анонимов отсекают сами обработчики.
v1.route("/submissions", authorOnly(submissions));
v1.route("/planner", studentOnly(planner));
v1.route("/academic", gatedModule("academic", academic));
// Фаза 1: готовность к событию и сохранённый план подготовки по дням.
v1.route("/study-prep", gatedModule("academic", studyPrep));
// S1-A: серверный прогресс аттестаций (замена localStorage) — та же рамка доступа.
v1.route("/attestation-progress", gatedModule("academic", attestationProgress));
// У-223/У-379: BFF-сводка /study — включается клиентом только по триггеру.
v1.route("/study", gatedModule("academic", studyOverview));
v1.route("/attendance", studentOnly(attendance));
v1.route("/lectures", gatedModule("subjects", lectures));
// Авторские занятия: пользователь видит и публикует только свои лекции.
v1.route("/my-lectures", authorOnly(myLectures));
// Импорт документов (PDF) и OCR-шлюз для авторских лекций.
v1.route("/my-tools", authorOnly(myTools));
// Личный банк вопросов автора.
v1.route("/my-questions", authorOnly(myQuestions));
v1.route("/materials", gatedModule("library", materials));
v1.route("/group-library", gatedModule("library", groupLibrary));
// Метаданные первоисточников контента — та же «библиотека», что и материалы.
v1.route("/content-sources", gatedModule("library", contentSources));
v1.route("/content-collections", gatedModule("subjects", contentCollections));
v1.route("/tests", gatedModule("subjects", preparation));
v1.route("/tests", gatedModule("subjects", tests));
v1.route("/tickets", gatedModule("subjects", tickets));
v1.route("/exam-questions", gatedModule("subjects", examQuestions));
// Лиги/рейтинг (2.10): недельный топ по activity_events, очки пишет service_role.
v1.route("/league", league);
v1.route("/my", studentOnly(my));
v1.route("/questions", gatedModule("subjects", questionsPractice));
v1.route("/questions", gatedModule("subjects", questionOfDay));
v1.route("/questions", gatedModule("subjects", questionsConfidence));
// У-781: «Ловушки» по вопросу — частые неверные варианты (только агрегаты).
v1.route("/questions", gatedModule("subjects", questionTraps));
v1.route("/agents", gatedModule("subjects", agentsRoutes));
v1.route("/content-links", gatedModule("subjects", contentLinksRoutes));
v1.route("/questions", gatedModule("subjects", questions));
v1.route("/favorites", studentOnly(favorites));
// Совместимость: старые клиенты и страница закладок зовут /bookmarks.
v1.get("/bookmarks", (c) => favorites.fetch(rewriteRequest(c.req.raw, "/"), c.env));
v1.post("/bookmarks/toggle", (c) => favorites.fetch(rewriteRequest(c.req.raw, "/toggle"), c.env));
v1.route("/notes", studentOnly(notes));
v1.route("/workspaces", gatedModule("subjects", workspaces));
v1.route("/", jobsStatus);
v1.route("/search", gatedModule("search", search));
v1.route("/trainings", gatedModule("subjects", trainings));
v1.route("/trainers", gatedModule("subjects", trainers));
v1.route("/progress", gatedModule("progress", progress));
// Фаза 5: лента учебных событий студента (только свои, только чтение).
v1.route("/activity", studentOnly(activity));
v1.route("/srs", gatedModule("subjects", srs));
// Карточки-паки: свои колоды, публикация в мастерскую, ИИ-генерация по лекциям.
v1.route("/card-packs", gatedModule("subjects", cardPacks));
v1.route("/sessions", studentOnly(sessions));
v1.route("/settings", settings);
// Уведомления — личные и не привязаны к модулю: без гейта "group".
v1.route("/notifications", notifications);
v1.route("/automations", automations);
v1.route("/apps", apps);
v1.route("/announcements", announcements);
v1.route("/content-changelog", contentChangelog);
// MIGRATE-3: индекс знаний из БД (клиент — API first, статика fallback).
v1.route("/knowledge", knowledge);
// SA6: экспорт данных аккаунта и удаление с grace-периодом (/account/export, /account/deletion).
v1.route("/account", accountData);
v1.route("/telegram", telegramIngest);
v1.route("/telegram", telegramDigest);
v1.route("/telegram", telegramTrainer);
v1.route("/telegram", telegram);
v1.route("/presence", presence);
v1.route("/community", gatedModule("community", community));
v1.route("/workshop", gatedModule("workshop", workshop, { denyRoles: ["teacher"] }));
v1.route("/staff", gatedModule("group", staff));
// Кабинет преподавателя: область назначений, работы и проверка.
v1.route("/teacher", teacher);
v1.route("/access", access);
v1.route("/calculators", gatedModule("calculators", calculators));
// «Свой документ → тест»: генерация вопросов по конспекту студента.
v1.route("/own-quiz", gatedModule("subjects", ownQuiz));
// Справочник терминов предмета (Ф9-17): открывается из карточки задания.
v1.route("/references", gatedModule("subjects", references));
v1.route("/ai", gatedModule("tutor", ai));
// BYOM: «Своя ИИ-модель» пользователя (шифрованный ключ, OpenAI-compatible/Claude).
v1.route("/ai/config", gatedModule("tutor", aiConfig));
v1.route("/chemistry", chemistry);
v1.route("/storage", storage);
v1.route("/files", files);
v1.route("/admin", adminRoutes);
// admin-schedule declares its own "/schedule/..." paths, so it mounts on /admin.
v1.route("/admin", adminSchedule);
v1.route("/admin", adminAttestations);
// Блок 1 бэклога: Workshop → банк вопросов (draft/convert/reject).
v1.route("/admin", adminWorkshopConvert);
// SA6: ручной запуск исполнения запросов на удаление аккаунта (только админ).
v1.route("/admin", adminAccount);
// Журнал ИИ-вызовов: маршрут, провайдер, модель, задержка, результат + лимиты.
v1.route("/admin", adminAiUsage);
v1.route("/admin", adminAiEvents);
// MIGRATE-5: манифесты админки (em-captions, bonus-manifest) из site_content — strict admins.
v1.route("/admin", adminContentExtras);
v1.route("/histology", histology);
v1.route("/preparations", preparations); // методические карточки микропрепаратов (атлас/диагностикум)
v1.route("/labs", labs);
v1.route("/attestations", gatedModule("attestations", attestations));
v1.route("/integrations", integrations);
v1.route("/external-platforms", externalPlatforms);
v1.route("/questions", gatedModule("subjects", questionComments));
// У-773: «Предложить исправление» из вопроса (POST /questions/:id/suggest-fix, GET /questions/:id/fixes).
v1.route("/questions", gatedModule("subjects", questionFixes));
// Блок 8: инвайт-ссылки в группы (с подтверждением старосты) + тревожная кнопка.
v1.route("/", block8);
// У-768: feature flags (app_flags) — GET /flags (requireAuth), GET/PATCH /admin/flags (strict admins).
v1.route("/", flags);
v1.route("/mentor", mentor); // Bridge API для PdfMentor (SSO, документы, контекст)
v1.route("/diagnosticum", diagnosticum);
v1.route("/colloquium", colloquium);
v1.route("/practice", practice); // проверка свободного ответа в практикуме (вторая ступень — ИИ) // Диагностикум гистологии (18 препаратов)

v1.get("/subjects-catalog", (c) =>
  plans.fetch(rewriteRequest(c.req.raw, "/subjects-catalog"), c.env)
);
v1.route("/", plans);

// QA-06: /api/v1/profile — мёртвый путь: клиент его не зовёт (профиль —
// PATCH /settings/profile), в legacy-shadow маршрута тоже нет. Отвечаем
// честным 404, а не 501-заглушкой, которую shadow-fallback превращает в
// «ROUTE_NOT_MIGRATED». Ловушка стоит до catch-all и его не меняет.
v1.all("/profile", (c) => {
  const { body, status } = fail("NOT_FOUND", "Not found", 404);
  return c.json(body, status as 404);
});

v1.all("*", (c) => {
  const { body, status } = fail(
    "ROUTE_NOT_IMPLEMENTED",
    `Route not implemented: ${c.req.method} ${c.req.path}`,
    501
  );
  return c.json(body, status as 501);
});

app.route("/api/v1", v1);

app.notFound((c) => {
  const { body, status } = fail("NOT_FOUND", "Not found", 404);
  return c.json(body, status as 404);
});

app.onError((err, c) => {
  console.error("[medbiohim-api]", err);
  // Мониторинг ошибок (стр. 128): fire-and-forget в api_error_log. Таблица
  // создаётся миграцией 20261217130000_api_error_log.sql; до её применения
  // запись тихо не удаётся и ничего не ломает.
  void logApiError(createServiceClient(c.env), {
    route: new URL(c.req.raw.url).pathname,
    method: c.req.method,
    status: 500,
    code: "INTERNAL",
    requestId: c.res?.headers?.get("x-request-id") || null,
    message: err instanceof Error ? err.message : String(err),
  });
  const { body, status } = fail("INTERNAL", "Внутренняя ошибка", 500);
  return c.json(body, status as 500);
});

// SA6: cron-исполнение запросов на удаление аккаунта.
//
// Cloudflare вызывает `scheduled` на default-экспорте модуля, а приложение Hono
// уже умеет fetch. Поэтому scheduled вешается на тот же объект через
// Object.assign: `export default app` остаётся рабочим (тесты и рантайм Hono
// продолжают видеть приложение), а воркер получает ещё и cron-обработчик.
const appWithCron = Object.assign(app, {
  async scheduled(
    controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    // У-650: в wrangler.toml два триггера — ночной «17 3 * * *» (суточные джобы)
    // и почасовой «17 * * * *» (напоминания о ДЗ). Cloudflare вызывает scheduled
    // отдельно на каждый сработавший cron; пустой controller.cron (ручной вызов
    // в тестах/локалке) гоняет всё, как раньше.
    const cron = controller?.cron || "";
    const isNightly = cron === "" || cron === "17 3 * * *";
    const isHourly = cron === "" || cron === "17 * * * *";
    if (isNightly) {
    ctx.waitUntil(
      (async () => {
        // Импорт внутри обработчика: код удаления не грузится на каждый запрос.
        const { runAccountDeletionSweep } = await import("./jobs/account-deletion");
        const result = await runAccountDeletionSweep(env);
        console.log("[account-deletion-sweep] результат", JSON.stringify(result));
      })()
    );
    ctx.waitUntil(
      (async () => {
        // Курс группы: 1 сентября пересчитывается сам, id и история не меняются.
        const { runCourseRollover } = await import("./jobs/course-rollover");
        const result = await runCourseRollover(env);
        console.log("[course-rollover] результат", JSON.stringify(result));
      })()
    );
    ctx.waitUntil(
      (async () => {
        // Срок хранения ленты активности — 180 дней.
        const { runActivityPrune } = await import("./jobs/activity-prune");
        const result = await runActivityPrune(env);
        console.log("[activity-prune] результат", JSON.stringify(result));
      })()
    );
    ctx.waitUntil(
      (async () => {
        // События AI-контура: серии провалов по вопросам → подсказки студенту.
        const { runAiEventSweep } = await import("./jobs/ai-events");
        const result = await runAiEventSweep(env);
        console.log("[ai-events-sweep] результат", JSON.stringify(result));
      })()
    );
    ctx.waitUntil(
      (async () => {
        // Фаза 2.6: ночной агент раскладывает разборы билетов на завтра.
        const { runExamAgentNightly } = await import("./jobs/exam-agent");
        const result = await runExamAgentNightly(env);
        console.log("[exam-agent] результат", JSON.stringify(result));
      })()
    );
    }
    if (isHourly) {
      ctx.waitUntil(
        (async () => {
          // У-650: напоминания о ДЗ и «догоняющие» in-app уведомления kind=homework.
          // Джоба идемпотентна по payload.key — повтор тика не дублирует.
          const { runHomeworkReminderSweep } = await import("./jobs/homework-reminders");
          const result = await runHomeworkReminderSweep(env);
          console.log("[homework-reminders] результат", JSON.stringify(result));
        })()
      );
      ctx.waitUntil(
        (async () => {
          // OS-AUTOMATION: движок автоматизаций (правила → условия → действия).
          const { runAutomationSweep } = await import("./jobs/automation-engine");
          const result = await runAutomationSweep(env);
          console.log("[automation-engine] результат", JSON.stringify(result));
        })()
      );
    }
  },
});

export default appWithCron;
