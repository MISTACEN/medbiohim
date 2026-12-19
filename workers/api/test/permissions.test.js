import { readAdminScheduleDomain } from "./admin-schedule-source.js";
import { readHomeworkDomain } from "./homework-source.js";
import { adminRoutesSource } from "./helpers/admin-routes.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");
// admin-parity разнесён по доменам; контракт собираем в порядке регистрации.
const adminParitySource = async () => (await Promise.all(
  ["shared", "community", "homeworks", "materials", "problem-center", "content", "audit", "index"]
    .map((file) => source(`../src/routes/admin-parity/${file}.ts`)),
)).join("\n");

/**
 * Контракт серверных полномочий (план §10).
 *
 * Тесты читают исходники, потому что Worker собирается esbuild'ом, а node
 * `--test` не транспилирует TypeScript. Это те же контрактные проверки,
 * которыми уже покрыты маршруты admin/contracts.
 */

test("worker permissions: teacher не получает административные capabilities", async () => {
  const lib = await source("../src/lib/permissions.ts");
  const shared = await source("../../../src/shared/permissions/index.ts");
  // У-509: матрица ролей — в shared, воркер её реэкспортирует.
  assert.match(lib, /from "\.\.\/\.\.\/\.\.\/\.\.\/src\/shared\/permissions\/index\.ts"/);
  assert.match(shared, /ADMIN_CAPABILITIES/);
  assert.match(shared, /teacher: TEACHER_CAPABILITIES/);
  assert.match(shared, /"admin\.groups\.manage"/);
  assert.match(lib, /export function canAdminister/);
  assert.match(lib, /export async function requireAdmin/);
  assert.match(lib, /export async function requireCapability/);
});

test("У-509: permissions — один источник правды (клиент и воркер)", async () => {
  const lib = await source("../src/lib/permissions.ts");
  const shared = await source("../../../src/shared/permissions/index.ts");
  const reexport = /export \{[\s\S]*?\} from "\.\.\/\.\.\/\.\.\/\.\.\/src\/shared\/permissions\/index\.ts"/;
  const block = lib.match(reexport);
  assert.ok(block, "воркер реэкспортирует shared/permissions");
  for (const name of [
    "ROLES", "canManageGroups", "canManageGlobalCatalog", "canUseTeacherWorkspace",
    "capabilitiesFor", "hasCapability", "Capability", "Role",
  ]) {
    assert.match(block[0], new RegExp(`\\b${name}\\b`), `${name}: реэкспорт из shared`);
  }
  // Матрица «роль → capability» в воркере не дублируется.
  assert.doesNotMatch(lib, /CAPABILITIES_BY_ROLE/);
  assert.doesNotMatch(lib, /export const ROLES/);
  assert.doesNotMatch(lib, /export type Capability/);
  // Единый источник действительно задаёт роли и запрет workshop для teacher.
  const teacherBlock = shared.slice(
    shared.indexOf("const TEACHER_CAPABILITIES"),
    shared.indexOf("const MODERATOR_CAPABILITIES"),
  );
  assert.ok(teacherBlock.length > 0, "shared: блок TEACHER_CAPABILITIES найден");
  assert.doesNotMatch(teacherBlock, /"workshop\.publish"/);
});

test("groups: создание группы и членство — только admin", async () => {
  const route = await source("../src/routes/groups.ts");
  assert.match(route, /import \{ requireAdmin \} from "\.\.\/lib\/permissions"/);
  assert.match(route, /if \(!\(await requireAdmin\(c\)\)\) return;/);
  assert.doesNotMatch(route, /isManager/);
});

test("subjects: глобальный каталог меняет только admin", async () => {
  const route = await source("../src/routes/subjects.ts");
  assert.match(route, /import \{ callerRoles \} from "\.\.\/lib\/permissions"/);
  assert.match(route, /async function isCatalogAdmin/);
  assert.match(route, /roles\.includes\("admin"\)/);
  assert.doesNotMatch(route, /MANAGERS/);
});

test("submissions: проверка работы требует принадлежности задания преподавателю", async () => {
  const route = await source("../src/routes/submissions.ts");
  assert.match(route, /async function canReviewSubmission/);
  assert.match(route, /\.from\("homeworks"\)/);
  assert.match(route, /created_by/);
  assert.match(route, /вне вашей области проверки/);
});

test("schedule: разрушительные операции расписания — только admin", async () => {
  const route = await readAdminScheduleDomain();
  assert.match(route, /async function isAdmin\(c: any\): Promise<boolean>/);
  assert.match(route, /return roles\.includes\("admin"\);/);
  assert.match(route, /const allowed = await isAdmin\(c\);/);
  assert.match(route, /Записи расписания правит только администратор/);
  assert.match(route, /Записи расписания отменяет только администратор/);
  assert.match(route, /Аналитику расписания видит только администратор/);
});

test("admin overview: только администратор платформы", async () => {
  const route = await adminRoutesSource();
  assert.match(
    route,
    /admin\.get\("\/overview", requireAuth, async \(c\) => \{[\s\S]*?if \(!await gate\(c, STRICT_ADMINS\)\) return;/,
  );
});

test("homework: преподаватель видит сдачи только в своей области", async () => {
  const route = await readHomeworkDomain();
  assert.match(route, /import \{ loadTeacherScope, isWithinTeachingScope \} from "\.\.\/(?:\.\.\/)?lib\/teacher-scope"/);
  assert.match(route, /const scope = await loadTeacherScope\(db, user\.id\)/);
  assert.match(route, /isWithinTeachingScope\(scope, \{/);
  assert.match(route, /Задание вне вашей области проверки/);
  // Роль teacher больше не открывает чужие задания по факту «staff».
  assert.doesNotMatch(route, /const isStaff = roles\.some\(/);
  assert.doesNotMatch(route, /STAFF_ROLES/);
});

test("workshop: преподаватель не получает capability и не обходит раздел", async () => {
  const permissions = await source("../../../src/shared/permissions/index.ts");
  const teacherBlock = permissions.slice(
    permissions.indexOf("const TEACHER_CAPABILITIES"),
    permissions.indexOf("const MODERATOR_CAPABILITIES"),
  );
  assert.ok(teacherBlock.length > 0, "TEACHER_CAPABILITIES block найдена");
  assert.doesNotMatch(teacherBlock, /"workshop\.publish"/);
  assert.match(teacherBlock, /"teacher\.content\.manage"/);

  const gate = await source("../src/lib/module-access.ts");
  // Директива владельца 2026-11-07: учитель НЕ обходит студенческие разделы —
  // единственное исключение: авторский preview теста (/tests/preview/).
  assert.match(gate, /if \(roles\.includes\("teacher"\)\) \{/);
  assert.match(gate, /isAuthorPreview/);
  assert.match(gate, /moduleKey === "subjects"/);
  assert.match(gate, /tests\/preview/);
  assert.match(gate, /Кабинет преподавателя ограничен: студенческие разделы недоступны/);
  assert.match(gate, /MODULE_FORBIDDEN/);
  assert.doesNotMatch(gate, /STUDENT_ONLY_MODULE_KEYS/);
});

test("admin: общий банк вопросов правит только admin и moderator", async () => {
  const route = await adminRoutesSource();
  const start = route.indexOf('admin.put("/question-bank/:id"');
  assert.ok(start >= 0, "question-bank route существует");
  const slice = route.slice(start, route.indexOf('admin.post("/tests/build-variants"'));
  assert.match(slice, /await gate\(c, CONTENT_MODERATORS\)/);
  // Раньше здесь стоял дефолтный gate(c), который пропускал teacher.
  assert.doesNotMatch(slice, /await gate\(c\)\s*;/);
});

test("groups: преподаватель не видит каталог платформы со всеми группами", async () => {
  const route = await source("../src/routes/groups.ts");
  assert.match(route, /const MANAGERS = \["admin", "moderator"\]/);
  assert.doesNotMatch(route, /MANAGERS = \[[^\]]*"teacher"/);
  // Запись групп/членства остаётся только admin (requireAdmin).
  assert.match(route, /if \(!\(await requireAdmin\(c\)\)\) return;/);
});

test("admin: билеты, лекции и AI-генерация — только admin и moderator", async () => {
  const route = await adminRoutesSource();
  const questions = route.slice(
    route.indexOf('admin.get("/questions"'),
    route.indexOf('admin.put("/question-bank/:id"'),
  );
  assert.match(questions, /await gate\(c, CONTENT_MODERATORS\)/);
  const lectures = route.slice(
    route.indexOf('admin.get("/lectures"'),
    route.indexOf('admin.post("/lectures/generate"'),
  );
  assert.match(lectures, /await gate\(c, CONTENT_MODERATORS\)/);
  const generate = route.slice(
    route.indexOf('admin.post("/lectures/generate"'),
    route.indexOf('admin.patch("/lectures/:id"'),
  );
  assert.match(generate, /await gate\(c, CONTENT_MODERATORS\)/);
});

test("admin: расписание и присутствие — только администратор платформы", async () => {
  const route = await adminRoutesSource();
  const schedule = route.slice(
    route.indexOf('admin.get("/schedule"'),
    route.indexOf('admin.get("/schedule"') + 400,
  );
  assert.match(schedule, /await gate\(c, STRICT_ADMINS\)/);
  const presence = route.slice(
    route.indexOf('admin.get("/presence"'),
    route.indexOf('admin.get("/presence"') + 300,
  );
  assert.match(presence, /await gate\(c, STRICT_ADMINS\)/);
  assert.doesNotMatch(presence, /gate\(c, MANAGERS\)/);
});

test("admin-parity: сводка ДЗ со сдачами всех групп — только admin и moderator", async () => {
  const parity = await adminParitySource();
  const slice = parity.slice(
    parity.indexOf('parity.get("/homeworks"'),
    parity.indexOf('parity.post("/homeworks"'),
  );
  assert.match(slice, /gate\(c, CONTENT_MODERATORS\)/);
  assert.doesNotMatch(slice, /gate\(c, MANAGERS\)/);
});

test("admin-parity: преподаватель создаёт ДЗ только для назначенных групп", async () => {
  const parity = await adminParitySource();
  const slice = parity.slice(
    parity.indexOf('parity.post("/homeworks"'),
    parity.indexOf('parity.delete("/homeworks/:id"'),
  );
  assert.match(slice, /loadTeacherScope/);
  assert.match(slice, /Группа не входит в вашу область преподавания/);
  // Сдачи всех групп преподаватель не получает и здесь.
  assert.doesNotMatch(slice, /adminListHomeworks/);
});

test("B-266: реестр «capability → чем закрыто» полон", async () => {
  const lib = await source("../src/lib/permissions.ts");
  const registry = lib.slice(
    lib.indexOf("Реестр «capability → чем закрыто»"),
    lib.indexOf("type Ctx ="),
  );
  assert.ok(registry.length > 0, "реестр найден");
  const expected = [
    "admin.users.manage", "admin.roles.manage", "admin.groups.manage",
    "admin.subjects.manage", "admin.modules.manage", "admin.settings.manage",
    "admin.audit.view", "teacher.tests.publish", "teacher.submissions.grade",
    "workshop.publish", "workshop.moderate", "personal.homework.manage",
  ];
  for (const capability of expected) {
    assert.match(
      registry,
      new RegExp(`// capability: ${capability.replace(/\./g, "\\.")} — закрыто `),
      `${capability}: маркер с фактическим гейтом`,
    );
  }

  // Публикация теста больше не прячется за teacher.content.manage.
  const tests = await source("../src/routes/teacher/tests.ts");
  assert.match(tests, /requireTeachingCapability\(c, "teacher\.tests\.publish"\)/);
  const patch = tests.slice(tests.indexOf('teacher.patch("/tests/:id"'));
  assert.ok(
    patch.indexOf("teacher.tests.publish") < patch.indexOf('from("tests").update'),
    "проверка публикации стоит до записи",
  );
});

test("B-267: RLS-миграция покрывает таблицы §4B и идемпотентна", async () => {
  const sql = await source("../../../database/migrations/20261207140000_rls_holder_tables.sql");
  const tables = [
    "tests", "test_questions", "test_assignments", "test_assignment_students",
    "test_attempts", "test_answers", "questions", "teacher_assignments",
    "teacher_subjects", "homeworks",
  ];
  for (const table of tables) {
    assert.match(
      sql,
      new RegExp(`create policy \\w+ on public\\.${table}\\b`),
      `${table}: политика с ролью-держателем`,
    );
  }
  for (const table of ["tests", "test_questions", "test_attempts", "test_answers", "questions"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  // my_assignments — личный трекер: RLS включён, новых политик нет намеренно.
  assert.match(sql, /alter table public\.my_assignments enable row level security/);
  assert.doesNotMatch(sql, /create policy \w+ on public\.my_assignments/);
  // Роль-держатель упомянута, идемпотентность — drop перед каждым create.
  assert.match(sql, /has_app_role\(\(select auth\.uid\(\)\), 'teacher'\)/);
  const creates = sql.match(/create policy (\w+) on public\.(\w+)/g) || [];
  assert.equal(creates.length, 18, "18 политик");
  for (const statement of creates) {
    const [, name, table] = statement.match(/create policy (\w+) on public\.(\w+)/);
    assert.ok(
      sql.includes(`drop policy if exists ${name} on public.${table}`),
      `${name}: drop policy if exists перед create`,
    );
  }
});
