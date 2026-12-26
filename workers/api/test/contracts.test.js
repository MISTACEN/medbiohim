import { readAdminScheduleDomain } from "./admin-schedule-source.js";
import { readCommunityDomain } from "./community-source.js";
import { readAuthDomain } from "./auth-source.js";
import { readMaterialsDomain } from "./materials-source.js";
import { readSettingsDomain } from "./settings-source.js";
import { readTrainersDomain } from "./trainers-source.js";
import { readTestsDomain } from "./tests-source.js";
import { adminRoutesSource } from "./helpers/admin-routes.js";
import test from "node:test";
import { readPageWithDomain } from "./page-source.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readAiDomain } from "./ai-source.js";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("501 responses stay canonical: no shadow upstream fallback is wired", async () => {
  const index = await source("../src/index.ts");
  assert.doesNotMatch(index, new RegExp("MEDBIOHIM_" + "UPSTREAM|legacy-fallback|LEGACY_UPSTREAM_UNAVAILABLE"));
  assert.match(index, /v1\.all\("\*", \(c\) =>/);
  assert.match(index, /"ROUTE_NOT_IMPLEMENTED"/);
});

test("canonical API mounts test-preparation handlers before test routes", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import preparation from "\.\/routes\/preparation"/);
  assert.match(index, /v1\.route\("\/tests", gatedModule\("subjects", preparation\)\);\s*v1\.route\("\/tests", gatedModule\("subjects", tests\)\);/);
});

test("test lifecycle uses server RPCs and does not fall back to direct attempt insertion", async () => {
  const testsRoute = await readTestsDomain();
  assert.match(testsRoute, /medbiohim_start_test_attempt/);
  assert.match(testsRoute, /medbiohim_save_test_answer/);
  assert.match(testsRoute, /p_answer_text/);
  assert.match(testsRoute, /medbiohim_finish_test_attempt/);
  assert.doesNotMatch(testsRoute, /\.from\("test_attempts"\)\s*\.insert/);
  assert.match(testsRoute, /authoritative_answer/);
});

test("legacy preparation lifecycle routes are wired", async () => {
  const route = await source("../src/routes/preparation.ts");
  for (const contract of [
    'preparation.post("/:id/preparation/start"',
    'preparation.get("/preparation/:id"',
    'preparation.patch("/preparation/:id"',
    'preparation.post("/preparation/:id/finish"',
    'preparation.post("/preparation/:id/retry-grading"',
    'preparation.post("/preparation/:id/ai-review"',
  ]) assert.ok(route.includes(contract), `missing route contract: ${contract}`);
});

test("learning sessions use owner-scoped legacy table contract", async () => {
  const route = await source("../src/routes/sessions.ts");
  assert.match(route, /from\("learning_sessions"\)/);
  assert.match(route, /sessions\.get\("\/:id"/);
  assert.match(route, /sessions\.patch\("\/:id"/);
  assert.match(route, /\.eq\("user_id", user\.id\)/);
  assert.match(route, /PATCHABLE/);
});

test("training mutations validate before invoking protected RPCs", async () => {
  const route = await source("../src/routes/trainings.ts");
  assert.match(route, /histology_training_create/);
  assert.match(route, /histology_training_answer/);
  assert.match(route, /histology_training_complete/);
  assert.match(route, /histology_training_cancel/);
  assert.match(route, /Ответ слишком длинный/);
  assert.match(route, /Недопустимый статус тренировки/);
});


test("histology atlas proxies public Upstash Blob objects without requiring a private token", async () => {
  const trainers = await readTrainersDomain();
  assert.match(trainers, /UPSTASH_BLOB_PUBLIC_BASE_URL\s*\|\|\s*"https:\/\/b8a4f9f853fa\.blob\.upstash\.io"/);
  assert.match(trainers, /publicResponse\.ok && publicResponse\.body/);
  const imageRoute = trainers.slice(trainers.indexOf('trainers.get("/feed/:id/image"'));
  assert.ok(imageRoute.length > 0, "public trainer image route exists");
  assert.doesNotMatch(imageRoute, /trainers\.get\("\/feed\/:id\/image",\s*requireAuth/);
  assert.match(imageRoute, /createServiceClient\(c\.env\) \|\| createAnonClient\(c\.env\)/);
  assert.match(trainers, /const bucket = getBlobBucket\(c\.env\);/);
  assert.doesNotMatch(trainers, /if \(!bucket\)\s*\{\s*const \{ body, status \} = fail\("NOT_CONFIGURED"/);
  assert.match(trainers, /add\("histology\/" \+ stripped\)/);
  assert.match(trainers, /add\("electronograms\/images\/" \+ base\)/);
});

test("materials proxy public Upstash Blob files and retain MIME metadata fallback", async () => {
  const materials = await readMaterialsDomain();
  const env = await source("../src/env.ts");
  const wrangler = await source("../wrangler.toml");
  assert.match(materials, /UPSTASH_BLOB_PUBLIC_BASE_URL\s*\|\|\s*"https:\/\/b8a4f9f853fa\.blob\.upstash\.io"/);
  assert.match(materials, /publicResponse\.ok && publicResponse\.body/);
  assert.match(materials, /declaredType \|\| upstreamType \|\| "application\/octet-stream"/);
  assert.match(materials, /materials-public-v1/);
  assert.match(env, /UPSTASH_BLOB_PUBLIC_BASE_URL\?: string/);
  assert.match(wrangler, /UPSTASH_BLOB_PUBLIC_BASE_URL = "https:\/\/b8a4f9f853fa\.blob\.upstash\.io"/);
});

test("admin parity routes used by the frontend are mounted with safe table-backed handlers", async () => {
  const admin = await adminRoutesSource();
  const parity = (await Promise.all(
    ["shared", "community", "homeworks", "materials", "problem-center", "content", "audit", "index"]
      .map((file) => source(`../src/routes/admin-parity/${file}.ts`)),
  )).join("\n");
  assert.match(admin, /admin\.route\("\/", adminParity\)/);
  for (const contract of [
    'parity.get("/community"',
    'parity.patch("/community/:id"',
    'parity.delete("/community/:id"',
    'parity.get("/homeworks"',
    'parity.post("/homeworks"',
    'parity.delete("/homeworks/:id"',
    'parity.get("/materials"',
    'parity.delete("/materials/:id"',
    'parity.get("/problem-center"',
    'parity.post("/problem-center/work"',
    'parity.patch("/problem-center/work/:id"',
    'parity.patch("/question-reports/:id"',
    'parity.put("/site"',
    'parity.post("/content/archive"',
    'parity.post("/content/move"',
    'parity.get("/db/audit"',
    'parity.post("/db/audit/:id/rollback"',
  ]) assert.ok(parity.includes(contract), "missing route contract: " + contract);
  assert.match(parity, /FILE_IN_USE/);
  assert.match(parity, /HOMEWORK_HAS_ACTIVITY/);
  assert.match(parity, /PINNING_NOT_SUPPORTED/);
  assert.match(parity, /\["low", "normal", "high", "urgent"\]/);
});

test("content importer returns the response fields expected by the admin UI", async () => {
  const admin = await adminRoutesSource();
  assert.match(admin, /dry_run:\s*true,\s*valid:\s*true,\s*errors:\s*\[\]/);
  assert.match(admin, /created:\s*\{\s*tests:\s*mappedTests\.length/);
});

test("chemistry master catalog reads chemistry_master_documents and reports DB failures", async () => {
  const testsRoute = await readTestsDomain();
  // Каталог лежит в chemistry_master_documents; чтение несуществующей
  // chemistry_master месяцами маскировалось пустым ответом 200.
  assert.match(testsRoute, /\.from\("chemistry_master_documents"\)/);
  assert.doesNotMatch(testsRoute, /\.from\("chemistry_master"\)/);
  const chemistryRoute = testsRoute.slice(
    testsRoute.indexOf('tests.get("/chemistry-master"'),
    testsRoute.indexOf('tests.get("/attempts"')
  );
  assert.ok(chemistryRoute.length > 0, "chemistry-master route not found");
  assert.match(chemistryRoute, /DB_UNAVAILABLE/);
  assert.doesNotMatch(chemistryRoute, /ok\(\{\s*items:\s*\[\]\s*\}/);
  // Фильтры и пагинация из UI: q/kind/formula/page/limit + pagination в ответе.
  assert.match(chemistryRoute, /c\.req\.query\("q"\)/);
  assert.match(chemistryRoute, /c\.req\.query\("kind"\)/);
  assert.match(chemistryRoute, /c\.req\.query\("formula"\)/);
  assert.match(chemistryRoute, /pagination:\s*\{\s*total/);
  assert.match(chemistryRoute, /normalizeChemistryItem/);
});

test("curriculum map no longer masks database errors with an empty list", async () => {
  const testsRoute = await readTestsDomain();
  const mapRoute = testsRoute.slice(
    testsRoute.indexOf('tests.get("/curriculum-map"'),
    testsRoute.indexOf('tests.get("/chemistry-master"')
  );
  assert.ok(mapRoute.length > 0, "curriculum-map route not found");
  assert.match(mapRoute, /DB_UNAVAILABLE/);
  assert.doesNotMatch(mapRoute, /ok\(\{\s*items:\s*\[\]\s*\}/);
});

test("every admin-schedule handler is staff-gated (D3)", async () => {
  const route = await readAdminScheduleDomain();
  const handlers = [
    'adminSchedule.get("/schedule/versions/:scheduleId"',
    'adminSchedule.post("/schedule/save"',
    'adminSchedule.post("/schedule/rollback/:scheduleId/:targetVersion"',
    'adminSchedule.patch("/schedule/entries/:id"',
    'adminSchedule.delete("/schedule/entries/:id"',
    'adminSchedule.get("/schedule/analytics/:scheduleId"',
  ];
  for (const handler of handlers) {
    const start = route.indexOf(handler);
    assert.ok(start >= 0, "missing handler: " + handler);
    const body = route.slice(start, start + 900);
    assert.match(body, /isAdmin\(c\)/, "handler is not staff-gated: " + handler);
  }
});

test("schedule rollback reports honestly instead of pretending to succeed", async () => {
  const route = await readAdminScheduleDomain();
  const start = route.indexOf('adminSchedule.post("/schedule/rollback/:scheduleId/:targetVersion"');
  assert.ok(start >= 0, "rollback handler not found");
  const body = route.slice(start, start + 2000);
  // Пока логика отката не реализована, эндпоинт не имеет права отвечать
  // «Расписание откатно к версии N»: это ложный успех для админа.
  assert.match(body, /ROLLBACK_NOT_IMPLEMENTED/);
  assert.match(body, /501/);
  assert.doesNotMatch(body, /Расписание откатно к версии/);
});

test("assignment tracker is mounted and scoped to the caller only", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import assignments from "\.\/routes\/assignments"/);
  assert.match(index, /v1\.route\("\/assignments", gatedModule\("assignments", assignments\)\)/);

  const route = await source("../src/routes/assignments.ts");
  // Личные записи: таблица my_assignments, owner-only RLS, user_id из JWT.
  assert.match(route, /\.from\("my_assignments"\)/);
  assert.doesNotMatch(route, /site_content/);
  assert.match(route, /\.eq\("user_id", user\.id\)/);
  assert.doesNotMatch(route, /body\.user_id/);
  // Каждый хендлер требует авторизации.
  const handlers = ['assignments.get("/"', 'assignments.post("/"', 'assignments.patch("/:id"', 'assignments.delete("/:id"'];
  for (const handler of handlers) {
    const start = route.indexOf(handler);
    assert.ok(start >= 0, "missing handler: " + handler);
    const body = route.slice(start, start + 260);
    assert.match(body, /requireAuth/, "handler is not authenticated: " + handler);
  }
  // Статусы — закрытый список, а не произвольная строка из тела запроса.
  assert.match(route, /const STATUSES = new Set\(\["passed", "failed", "pending", "retake_needed"\]\)/);
});

test("imported sources table is the storage and legacy keys stay user-scoped", async () => {
  const route = await source("../src/routes/integrations.ts");
  assert.match(route, /\.from\("imported_sources"\)/);
  assert.match(route, /\.eq\("user_id", user\.id\)/);
  assert.match(route, /user_id: user\.id/);
  // Legacy-ключи site_content читаются только в своём префиксе.
  assert.match(route, /extimport:\$\{userId\}:/);
});

test("personal iCal import is user-scoped, SSRF-guarded and keeps manual topic links", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import scheduleIcal from "\.\/routes\/schedule-ical"/);
  assert.match(index, /v1\.route\("\/schedule", gatedModule\("schedule", schedule\)\);\s*v1\.route\("\/schedule", gatedModule\("schedule", scheduleIcal\)\);/);

  const route = await source("../src/routes/schedule-ical.ts");
  // Личные события: своя таблица, owner-only, user_id только из JWT.
  assert.match(route, /\.from\("user_calendar_events"\)/);
  assert.doesNotMatch(route, /\.from\("schedule_entries"\)/);
  assert.match(route, /\.eq\("user_id", user\.id\)/);
  assert.doesNotMatch(route, /body\.user_id/);
  // Ссылка на фид не может указывать на внутреннюю сеть.
  assert.match(route, /assertPublicUrl/);
  assert.match(route, /169\.254\.169\.254/);
  // Ответ без событий — ошибка, а не пустой успех.
  assert.match(route, /NO_EVENTS/);
  // Повторная синхронизация не перезаписывает уже привязанную тему.
  assert.match(route, /topic_id: item\.topicId/);
  assert.match(route, /touched\.push\(base\)/);

  const handlers = ['ical.get("/ical"', 'ical.post("/ical"', 'ical.delete("/ical/:id"'];
  for (const handler of handlers) {
    const start = route.indexOf(handler);
    assert.ok(start >= 0, "missing handler: " + handler);
    assert.match(route.slice(start, start + 120), /requireAuth/, "handler is not authenticated: " + handler);
  }
});

test("exam questions are read-only, subject-scoped and never mask DB failures", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import examQuestions from "\.\/routes\/exam-questions"/);
  assert.match(index, /v1\.route\("\/exam-questions", gatedModule\("subjects", examQuestions\)\)/);

  const route = await source("../src/routes/exam-questions.ts");
  // Только чтение: ни insert, ни update, ни delete.
  assert.doesNotMatch(route, /\.insert\(/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /\.delete\(/);
  // Вопросы кафедры: for_exam, только опубликованные.
  assert.match(route, /\.eq\("for_exam", true\)/);
  assert.match(route, /\.eq\("is_published", true\)/);
  // Пагинация и поиск из UI.
  assert.match(route, /\.range\(offset, offset \+ limit - 1\)/);
  assert.match(route, /\.ilike\("text"/);
  // Честная ошибка вместо пустого успеха.
  assert.match(route, /DB_UNAVAILABLE/);
  assert.doesNotMatch(route, /ok\(\{\s*items:\s*\[\]\s*\}/);

  const handlers = ['examQuestions.get("/", requireAuth', 'examQuestions.get("/summary", requireAuth'];
  for (const handler of handlers) {
    assert.ok(route.includes(handler), "missing handler: " + handler);
  }
});

test("schedule .ics feed is token-gated, read-only and serves text/calendar", async () => {
  const index = await source("../src/index.ts");
  assert.match(index, /import scheduleFeed from "\.\/routes\/schedule-feed"/);
  assert.match(index, /v1\.route\("\/schedule", gatedModule\("schedule", scheduleFeed\)\)/);

  const route = await source("../src/routes/schedule-feed.ts");
  // Подписка открывается без заголовка Authorization, но только по HMAC-токену.
  assert.match(route, /verifyFeedToken\(token, secret\)/);
  assert.match(route, /requireAuth, async \(c\) =>/);
  // Отдаём календарь, а не JSON, и не пишем в БД.
  assert.match(route, /text\/calendar; charset=utf-8/);
  assert.doesNotMatch(route, /\n\s*\.insert\(/);
  assert.doesNotMatch(route, /\n\s*\.update\(/);
  assert.doesNotMatch(route, /\n\s*\.delete\(/);
  // Без серверного секрета подписка честно отключается.
  assert.match(route, /FEED_DISABLED/);
});

test("email change stays truthful: pending address is reported and resend is explicit", async () => {
  const route = await readSettingsDomain();
  // Новый адрес попадает в ответ как «ждёт подтверждения», а не как факт.
  assert.match(route, /email_change_pending: pendingEmail/);
  assert.match(route, /c\.set\("emailChangePending", email\)/);
  // Повторная отправка — отдельный роут и только для реально ожидающего адреса.
  assert.match(route, /settings\.post\("\/email\/resend", requireAuth, resendEmailChange\)/);
  assert.match(route, /EMAIL_CHANGE_NOT_PENDING/);
  assert.match(route, /type: "email_change"/);
  // Почта меняется только в Auth, не прямой записью в таблицу users.
  assert.doesNotMatch(route, /from\("users"\)\s*\.update\(\s*\{[^}]*email/);
});

test("test variant builder is a single atomic server-side transaction (MA10)", async () => {
  // Роут воркера: один RPC, гейт по ролям, честные 422 — и никаких
  // построчных вставок tests/test_questions из кода роута.
  const admin = await adminRoutesSource();
  const routeStart = admin.indexOf('admin.post("/tests/build-variants"');
  assert.ok(routeStart >= 0, "build-variants route exists");
  const route = admin.slice(routeStart, admin.indexOf("// Lectures are stored"));
  assert.match(
    route,
    /await gate\(c, CONTENT_MODERATORS\)/,
    "build-variants must be admin+moderator only",
  );
  assert.match(route, /medbiohim_build_test_variants/);
  assert.ok(route.includes("createServiceClient(c.env)"), "RPC must use the server-only service client");
  assert.ok(route.includes("if (!serviceDb) return error(c, rid, 503,"), "missing service credentials must fail closed");
  assert.ok(route.includes('await serviceDb.rpc("medbiohim_build_test_variants"'));
  assert.ok(!route.includes('await db.rpc("medbiohim_build_test_variants"'), "never call the SECURITY DEFINER RPC with the user client");
  assert.match(route, /VALIDATION_ERROR/);
  assert.doesNotMatch(route, /\.from\("tests"\)/);
  assert.doesNotMatch(route, /\.from\("test_questions"\)/);
  // Откат RPC не маскируется пустым успехом.
  assert.match(route, /BUILD_FAILED/);
  assert.match(route, /Изменения не сохранены/);

  // Миграция: SECURITY DEFINER RPC с внутренней проверкой роли, сборка
  // вариантов и ссылок в одной функции (одна транзакция PostgreSQL).
  const migration = await source("../../../database/migrations/20261029_atomic_test_variant_builder.sql");
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.medbiohim_build_test_variants/);
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /administrator role required/);
  assert.match(migration, /INSERT INTO public\.tests\(/);
  assert.match(migration, /INSERT INTO public\.test_questions\(/);
  assert.match(migration, /ORDER BY random\(\)/, "each variant gets its own server-side shuffle");
  assert.match(migration, /eligible question pool is too small/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.medbiohim_build_test_variants/);

  // P0 hardening: direct browser roles must not execute the SECURITY DEFINER
  // function. Only the server-side service client may invoke it after the API gate.
  const privilegeMigration = await source("../../../database/migrations/20261225120000_secure_test_variant_builder_rpc.sql");
  assert.ok(privilegeMigration.toLowerCase().includes("revoke all on function public.medbiohim_build_test_variants"));
  assert.ok(privilegeMigration.toLowerCase().includes("from public, anon, authenticated"));
  assert.ok(privilegeMigration.toLowerCase().includes("grant execute on function public.medbiohim_build_test_variants"));
  assert.ok(privilegeMigration.toLowerCase().includes("to service_role"));
  assert.ok(!privilegeMigration.toLowerCase().includes("to authenticated"));
  assert.ok(!privilegeMigration.toLowerCase().includes("to anon"));

  // Клиент больше не собирает варианты цепочкой запросов и не «откатывает»
  // частичный успех архивацией.
  const page = await readPageWithDomain("app/admin/tests/page.tsx");
  assert.match(page, /adminBuildTestVariants\(/);
  assert.doesNotMatch(page, /adminDbInsert\("tests"/);
  assert.doesNotMatch(page, /adminDbInsert\("test_questions"/);
  assert.doesNotMatch(page, /adminContentArchive\("tests", testId\)/);
  // D5: читаем бочонок и все модули src/lib/api/* разом.
  const apiLib = [
    await source("../../../src/lib/api.ts"),
    ...(await (async () => {
      const { readdir } = await import("node:fs/promises");
      const dir = new URL("../../../src/lib/api/", import.meta.url);
      const files = (await readdir(dir)).filter((name) => name.endsWith(".ts"));
      const parts = [];
      for (const name of files) parts.push(await source(`../../../src/lib/api/${name}`));
      return parts;
    })()),
  ].join("\n");
  assert.match(apiLib, /export async function adminBuildTestVariants/);
});

test("admin test-question editor covers text, options, answer and type via the staff-gated bank route (MA8)", async () => {
  // Роут question-bank PUT: гейт, валидация и честные 422, полная замена
  // редактируемых полей вопроса.
  const admin = await adminRoutesSource();
  const routeStart = admin.indexOf('admin.put("/question-bank/:id"');
  assert.ok(routeStart >= 0, "question-bank route exists");
  const route = admin.slice(routeStart, admin.indexOf('admin.post("/tests/build-variants"'));
  // Общий банк вопросов — контент платформы: правят admin и moderator.
  // Преподаватель работает со своими вопросами через /my-questions.
  assert.match(
    route,
    /await gate\(c, CONTENT_MODERATORS\)/,
    "question-bank PUT must be admin+moderator only",
  );
  // type/text/answer/options заменяются целиком, is_published/difficulty и
  // учебная привязка — опционально. В questions НЕТ updated_at: поле в патче
  // давало 42703 и 503 «Не удалось сохранить вопрос» на каждом сохранении.
  // Патч тип-зависимый: варианты у mcq, шаблоны short/long — в своих полях,
  // и при смене типа чужие шаблоны обнуляются.
  assert.match(route, /const patch: Record<string, unknown> = \{[\s\S]{0,220}?options: type === "mcq" \? options \|\| \[\] : \[\]/);
  assert.match(route, /answer_pattern: type === "short_answer" \? answerPattern : null/);
  assert.match(route, /solution_steps: type === "long_answer" \? solutionSteps : null/);
  // Эталон обязателен и для short, и для long — иначе вопрос нечем проверять.
  assert.match(route, /Для короткого ответа нужен эталон/);
  assert.match(route, /Вопрос без шагов нельзя опубликовать как развёрнутый/);
  for (const field of ["is_published", "difficulty"]) {
    assert.ok(route.includes("patch." + field), "question-bank PUT drops field: " + field);
  }
  // Учебная привязка (subject/module/topic) правится тем же роутом.
  assert.match(route, /\["subject_id", "module_id", "topic_id"\]/);
  assert.match(route, /patch\[key\] =/);
  assert.match(route, /Недопустимый тип вопроса/);
  assert.match(route, /Для одиночного выбора должен быть один правильный вариант/);
  assert.match(route, /options должен быть массивом/);

  // Редактор в админке правит вопрос целиком через этот роут, а не через
  //-generic PATCH /admin/database.
  const page = await readPageWithDomain("app/admin/test-questions/page.tsx");
  assert.match(page, /adminUpdateBankQuestion\(/);
  assert.doesNotMatch(page, /adminDbUpdate\("questions"/);
  assert.match(page, /QUESTION_TYPES/);
  assert.match(page, /updateOption\(index, \{ correct: !option\.correct \}\)/, "correct flag is toggleable per option");
  assert.match(page, /addOption/);
  assert.match(page, /removeOption/);
  assert.match(page, /Правильный ответ \/ объяснение/);
});

test("avatar upload is authenticated, size/type limited and served through a private proxy (SA3)", async () => {
  const storage = await source("../src/routes/storage.ts");
  const uploadStart = storage.indexOf('storage.post("/avatar"');
  assert.ok(uploadStart >= 0, "avatar upload route exists");
  const upload = storage.slice(uploadStart, storage.indexOf('storage.get("/avatar/:userId"'));
  assert.match(upload, /requireAuth/);
  assert.match(upload, /MAX_AVATAR_BYTES/);
  assert.match(upload, /AVATAR_TYPES\.get\(file\.type\)/, "avatar type is checked against an allowlist");
  // Внешний https-аватар остаётся в avatar_url, поэтому загруженный файл живёт
  // в отдельном ключе, а не в подписанной ссылке с истечением.
  assert.match(upload, /avatar_key: key/);
  assert.match(upload, /users\/\$\{user\.id\}\/avatars\//);
  assert.match(upload, /bucket\.del\(previous\.key\)/, "старый файл удаляется после замены");

  const proxyStart = storage.indexOf('storage.get("/avatar/:userId"');
  const proxy = storage.slice(proxyStart, storage.indexOf('storage.delete("/avatar"'));
  assert.match(proxy, /requireAuth/);
  assert.match(proxy, /readAvatarKey\(/, "прокси читает ключ из профиля, а не из URL");
  assert.match(proxy, /cache-control": "private/);
  assert.match(proxy, /BlobError\.is\(error\)/, "отсутствующий объект отдаётся как честный 404");

  const delStart = storage.indexOf('storage.delete("/avatar"');
  const del = storage.slice(delStart);
  assert.match(del, /requireAuth/);
  assert.match(del, /avatar_key: null/);

  // Профиль отдаёт только признак и адрес прокси — сам ключ хранилища наружу не уходит.
  const settings = await readSettingsDomain();
  assert.match(settings, /has_uploaded_avatar:/);
  assert.match(settings, /avatar_proxy_url:/);
  // Без токена хранилища загрузка недоступна, и интерфейс должен это знать,
  // а не вести пользователя в 502.
  assert.match(settings, /avatar_upload_enabled: Boolean\(c\.env\.UPSTASH_BLOB_TOKEN/);
  assert.doesNotMatch(settings, /avatar_key: profile/);

  // Лента сообщества подписывает посты автором, не раскрывая профиль целиком.
  const community = await readCommunityDomain();
  assert.match(community, /author_name/);
  assert.match(community, /author_has_avatar/);
  assert.doesNotMatch(community, /select\("\*"\)/);

  const migration = await source("../../../database/migrations/20261029_user_avatar.sql");
  assert.match(migration, /add column if not exists avatar_key text/);
});

test("FA11: подготовка отдаёт дедлайн и не принимает ответы после срока", async () => {
  const route = await source("../src/routes/preparation.ts");
  // Дедлайн считается на сервере из started_at + time_limit_sec теста.
  assert.match(route, /loadDeadline/);
  assert.match(route, /time_limit_sec/);
  assert.match(route, /deadline_at/);
  // Сохранение после срока отклоняется, завершение разрешено с пометкой.
  assert.match(route, /TIME_EXCEEDED/);
  assert.match(route, /time_exceeded/);
});

test("FA6: личная статистика тренажёра — accuracy и очередь ошибок", async () => {
  const route = await readTrainersDomain();
  const start = route.indexOf('trainers.get("/feed/stats"');
  assert.ok(start >= 0, "stats route missing");
  const body = route.slice(start, start + 4000);
  assert.match(body, /requireAuth/);
  // Только свои ответы; агрегаты по карточке и теме.
  assert.match(body, /\.eq\("user_id", user\.id\)/);
  assert.match(body, /by_topic/);
  assert.match(body, /mistakes/);
  assert.match(body, /accuracy/);
  // Честная ошибка вместо пустого ответа.
  assert.match(body, /DB_UNAVAILABLE/);
});

test("FA9: RAG-контекст тьютора — фрагменты лекций в system prompt", async () => {
  const route = await readAiDomain();
  assert.match(route, /buildLectureContext/);
  assert.match(route, /histology_lectures/);
  assert.match(route, /eq\("is_published", true\)/);
  // Только опубликованные лекции; сбой RAG не ломает чат.
  assert.match(route, /RAG — украшение/);
  // Источники сохраняются в metadata ответа — теперь со номером сноски и id лекции.
  assert.match(route, /sources: rag\.citations/);
  assert.match(route, /lecture_id/);
});

test("FA3: сводка прогресса v2 — свои данные, независимые источники", async () => {
  const route = await source("../src/routes/progress.ts");
  const start = route.indexOf('progress.get("/summary"');
  assert.ok(start >= 0, "summary route missing");
  const body = route.slice(start, start + 9000);
  assert.match(body, /\.eq\("user_id", user\.id\)/);
  // Тесты, тренажёр, посещаемость, SRS — все четыре источника.
  assert.match(body, /test_attempts/);
  assert.match(body, /trainer_feed_answers/);
  assert.match(body, /attendance_records/);
  assert.match(body, /srs_cards/);
  // «Что подтянуть» и активность за 30 дней.
  assert.match(body, /focus/);
  assert.match(body, /activity30/);
  assert.match(body, /DB_UNAVAILABLE/);
});

test("FA1: внутренний дайджест для бота — secret-gate и полные данные", async () => {
  const route = await source("../src/routes/telegram-digest.ts");
  assert.match(route, /telegramDigest\.get\("\/internal\/digest"/);
  // Доступ только по internal secret, студенческие токены не подходят.
  assert.match(route, /constantTimeEqual\(c\.req\.header\("x-medbiohim-internal"\)/);
  assert.match(route, /createServiceClient/);
  // Данные: чаты с группами, занятия на дату, ДЗ (просрочено/сегодня/завтра).
  assert.match(route, /telegram_bot_chats/);
  assert.match(route, /schedule_entries/);
  assert.match(route, /homeworks/);
  assert.match(route, /overdue/);
  assert.match(route, /tomorrow/);
  // date строго YYYY-MM-DD.
  assert.match(route, /ISO_DATE/);
});

test("Leaked password protection: HIBP-проверка на регистрации и смене пароля", async () => {
  const register = await readAuthDomain();
  assert.match(register, /isPwnedPassword\(String\(body\.password\)\)/);
  assert.match(register, /PASSWORD_PWNED/);
  const settings = await readSettingsDomain();
  assert.match(settings, /isPwnedPassword\(password\)/);
  assert.match(settings, /PASSWORD_PWNED/);
  // guard: k-анонимность (только префикс SHA-1 уходит наружу) и fail-open
  const guard = await source("../src/lib/password-guard.ts");
  assert.match(guard, /pwnedpasswords\.com\/range\//);
  assert.match(guard, /hash\.slice\(0, 5\)/);
  assert.match(guard, /return null;/);
});

test("group management: full cohort control (members, roles, admission year, stream)", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/routes/groups.ts", import.meta.url), "utf8");
  // Состав: список / добавление по email / удаление — только admin/moderator/teacher.
  assert.ok(source.includes('groups.get("/:id/members"'));
  assert.ok(source.includes('groups.post("/:id/members"'));
  assert.ok(source.includes('groups.delete("/:id/members/:userId"'));
  // Роль участника назначает staff (права, а не состав).
  assert.ok(source.includes('groups.patch("/:id/members/:userId"'));
  assert.ok(/role_in_group[^}]{0,80}starosta/.test(source));
  // Полное управление когортой в PATCH группы.
  assert.ok(source.includes("admission_year") && source.includes("stream") && source.includes("semester"));
  // В одной группе — один активный член: остальные снимаются.
  assert.ok(source.includes('.neq("group_id", id)'));
});

