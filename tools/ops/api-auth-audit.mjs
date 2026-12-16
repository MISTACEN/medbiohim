#!/usr/bin/env node
/**
 * Пак 1 / стр.13: аудит API и авторизации MEDBIOHIM.
 *
 * Что проверяет:
 *   1. Статика воркера: каждый маршрут (`get/post/put/patch/delete`) имеет
 *      проверку входа в цепочке middleware (`requireAuth` и др.) или на файл
 *      навешан `.use("*", requireAuth)`.
 *   2. Маршруты `/admin/*` и модули `routes/admin/**`: наличие проверки роли
 *      (`requireAdmin`, `gate(...)`, `STRONG_ADMINS`/`STRICT_ADMINS`,
 *      `CONTENT_MODERATORS`, `canAdminister`, `requireTeachingCapability`).
 *   3. Живая БД (если доступен psql и DB_URL): таблицы с включёнными грантами
 *      для `anon`/`authenticated`, но без RLS; таблицы с TRUNCATE/UPDATE/DELETE;
 *      колонки `diagnosticum_attempts` и `questions`, по которым читается
 *      эталон (`guide_key`, `card_id`, `question`, `answer`, `options`,
 *      `solution_steps`, `answer_pattern`); резервная таблица P-132.
 *
 * Запуск:
 *   node tools/ops/api-auth-audit.mjs           # отчёт, код 0
 *   node tools/ops/api-auth-audit.mjs --strict  # код 1 при FAIL
 *   node tools/ops/api-auth-audit.mjs --no-db   # только статика
 */
import { readFile, readdir } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const ROUTES_DIR = path.join(ROOT, "workers/api/src/routes");
const INDEX_FILE = path.join(ROOT, "workers/api/src/index.ts");
const STRICT = process.argv.includes("--strict");
const NO_DB = process.argv.includes("--no-db");

const GUARD_RE = /\b(requireAuth|requireAdmin|requireTeacher|requireTeachingCapability|requireRole|requireStaff|optionalAuth|requireSuperAdmin|defaultGuard)\b/;
const ROLE_RE = /\b(gate\(|requireAdmin|STRICT_ADMINS|CONTENT_MODERATORS|canAdminister|requireTeachingCapability|callerRoles|getCallerRoles|WRITERS|requireRole|requireStaff)\b|roles\.includes\(\s*["']admin/;
const FILE_GUARD_RE = /\.use\(\s*["']\*["']\s*,[^)]*(?:requireAuth|requireAdmin|requireTeacher|requireRole|requireStaff|defaultGuard|\bauth\b)/;
const ROUTE_RE = /\.(get|post|put|patch|delete)\(\s*(["'`])([^"'`]+)\2\s*,([\s\S]{0,500}?)(?:async\s*\(|=>|\)\s*;)/g;

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

function rel(file) {
  return path.relative(ROOT, file).replaceAll("\\", "/");
}

function envValue(key) {
  if (process.env[key]) return process.env[key];
  const envFile = path.join(ROOT, ".env.local");
  if (!existsSync(envFile)) return "";
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    if (!line.startsWith(`${key}=`)) continue;
    return line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

function psql(sql) {
  const dbUrl = envValue("DB_URL");
  if (!dbUrl) return null;
  const bin = process.env.PSQL || "C:/Users/MISTACEN/tools/pg17/bin/psql.exe";
  if (!existsSync(bin)) return null;
  try {
    return execFileSync(bin, [dbUrl, "-At", "-F", "|", "-c", sql], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 30_000,
    }).trim();
  } catch (error) {
    return `__ERROR__ ${error.message.split(/\r?\n/)[0]}`;
  }
}

async function auditStatic() {
  const routes = [];
  const files = await walk(ROUTES_DIR);
  for (const file of files) {
    // Файлы без Hono-маршрутов (модели, типы, хелперы) пропускаем.
    const source = await readFile(file, "utf8");
    const fileGuarded = FILE_GUARD_RE.test(source);
    let match;
    ROUTE_RE.lastIndex = 0;
    while ((match = ROUTE_RE.exec(source))) {
      const [, method, , routePath, args] = match;
      const before = source.slice(0, match.index).split(/\r?\n/).length;
      const guarded = fileGuarded || GUARD_RE.test(args);
      const adminSurface =
        /(^|\/)admin\//.test(rel(file)) ||
        /^\/admin(\/|$)/.test(routePath) ||
        /^admin\.(get|post|put|patch|delete)/.test(source.slice(Math.max(0, match.index - 40), match.index + 12));
      const roleChecked = ROLE_RE.test(args) || (() => {
        // Проверка роли может быть в первых строках обработчика.
        const bodyStart = source.indexOf("{", match.index + match[0].length - 1);
        const snippet = source.slice(bodyStart, bodyStart + 700);
        return ROLE_RE.test(snippet);
      })();
      routes.push({
        file: rel(file),
        line: before,
        method: method.toUpperCase(),
        path: routePath,
        guarded,
        adminSurface,
        roleChecked,
      });
    }
  }

  // Монтирование в index.ts: какие префиксы закрыты обёрткой, а какие — нет.
  const indexSource = await readFile(INDEX_FILE, "utf8");
  const mounts = [];
  const mountRe = /v1\.route\(\s*(["'`])([^"'`]+)\1\s*,\s*([A-Za-z_$][\w$]*)(\([^)]*\))?\s*\)/g;
  let mount;
  while ((mount = mountRe.exec(indexSource))) {
    const wrapper = mount[3];
    const wrapped = ["gatedModule", "studentOnly", "authorOnly"].includes(wrapper);
    mounts.push({ prefix: mount[2], router: wrapper, wrapped });
  }

  const unguarded = routes.filter((route) => !route.guarded);
  const adminUnchecked = routes.filter((route) => route.adminSurface && !route.roleChecked);
  return { routes, unguarded, adminUnchecked, mounts };
}

function auditDb() {
  if (NO_DB) return { skipped: true };
  const checks = [];
  const add = (level, title, detail) => checks.push({ level, title, detail });

  const noRls = psql(`
    select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join information_schema.role_table_grants g
        on g.table_name = c.relname and g.table_schema = 'public'
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity = false
       and g.grantee in ('anon','authenticated')
       and g.privilege_type in ('SELECT','INSERT','UPDATE','DELETE')
     group by c.relname order by 1;`);
  if (noRls === null) return { skipped: true };
  if (noRls.startsWith("__ERROR__")) {
    add("WARN", "БД недоступна", noRls);
    return { checks };
  }
  const noRlsTables = noRls.split(/\r?\n/).filter(Boolean);
  if (noRlsTables.length) {
    add("FAIL", `Таблицы с грантами anon/authenticated без RLS (${noRlsTables.length})`, noRlsTables.join(", "));
  } else add("PASS", "Таблиц с грантами и без RLS нет", "");

  const truncateTables = psql(`
    select table_name || ' (' || grantee || ')'
      from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon','authenticated')
       and privilege_type = 'TRUNCATE'
     order by 1;`);
  const truncates = truncateTables.split(/\r?\n/).filter(Boolean);
  if (truncates.length) {
    add("FAIL", `TRUNCATE выдан anon/authenticated (${truncates.length} грантов)`, truncates.slice(0, 8).join(", ") + (truncates.length > 8 ? " …" : ""));
  } else add("PASS", "TRUNCATE у anon/authenticated отозван", "");

  const attemptCols = psql(`
    select grantee || ':' || column_name
      from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'diagnosticum_attempts'
       and grantee in ('anon','authenticated') and privilege_type = 'SELECT'
     order by 1;`);
  const sensitiveAttempt = attemptCols
    .split(/\r?\n/)
    .filter((line) => /:(guide_key|card_id|question|answers|feedback)$/.test(line));
  if (sensitiveAttempt.length) {
    add("FAIL", "authenticated читает эталонные колонки diagnosticum_attempts", sensitiveAttempt.join(", "));
  } else add("PASS", "diagnosticum_attempts: эталонные колонки не читаются", "");

  const backupReadable = psql(`
    select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'diagnosticum_feedback_backup_20261205'
       and grantee in ('anon','authenticated');`);
  if (Number(backupReadable) > 0) {
    add("FAIL", "Резервная таблица diagnosticum_feedback_backup_20261205 открыта anon/authenticated", `грантов: ${backupReadable}`);
  } else add("PASS", "резервная таблица P-132 закрыта", "");

  const questionCols = psql(`
    select grantee || ':' || column_name
      from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'questions'
       and grantee in ('anon','authenticated') and privilege_type = 'SELECT'
       and column_name in ('answer','options','explanation','answer_pattern','solution_steps')
     order by 1;`);
  const leakedQuestionCols = questionCols.split(/\r?\n/).filter(Boolean);
  if (leakedQuestionCols.length) {
    add("FAIL", "authenticated читает эталонные колонки questions", leakedQuestionCols.join(", "));
  } else add("PASS", "questions: эталонные колонки не читаются", "");

  const questionWrites = psql(`
    select string_agg(distinct grantee || ':' || privilege_type, ', ' order by grantee || ':' || privilege_type)
      from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'questions'
       and grantee in ('anon','authenticated')
       and privilege_type in ('INSERT','UPDATE','DELETE');`);
  if (questionWrites) {
    add("WARN", "questions: табличные права записи у anon/authenticated (держит RLS)", questionWrites);
  } else add("PASS", "questions: прав записи у anon/authenticated нет", "");

  return { checks };
}

function printReport({ staticReport, dbReport }) {
  const lines = [];
  lines.push("# Аудит API и авторизации MEDBIOHIM");
  lines.push("");
  lines.push("## 1. Статика воркера");
  lines.push(`Маршрутов найдено: ${staticReport.routes.length}; без проверки входа в цепочке: ${staticReport.unguarded.length}; админ-маршрутов без проверки роли: ${staticReport.adminUnchecked.length}.`);
  if (staticReport.unguarded.length) {
    lines.push("");
    lines.push("### Маршруты без явной проверки входа (проверить вручную: публичные/по секрету)");
    for (const route of staticReport.unguarded.slice(0, 200)) {
      lines.push(`- ${route.method} ${route.path} — ${route.file}:${route.line}`);
    }
    if (staticReport.unguarded.length > 200) lines.push(`… ещё ${staticReport.unguarded.length - 200}`);
  }
  if (staticReport.adminUnchecked.length) {
    lines.push("");
    lines.push("### Админ-маршруты без проверки роли");
    for (const route of staticReport.adminUnchecked) {
      lines.push(`- ${route.method} ${route.path} — ${route.file}:${route.line}`);
    }
  }
  const bareMounts = staticReport.mounts.filter((mount) => !mount.wrapped);
  if (bareMounts.length) {
    lines.push("");
    lines.push("### Модули, смонтированные без общей обёртки (guard должен быть внутри)");
    lines.push(bareMounts.map((m) => `${m.prefix} → ${m.router}`).join("; "));
  }
  lines.push("");
  lines.push("## 2. Гранты и RLS живой БД");
  if (dbReport?.skipped) {
    lines.push("Проверка БД пропущена (--no-db или нет DB_URL/psql).");
  } else if (!dbReport?.checks?.length) {
    lines.push("Проверка БД не дала результата.");
  } else {
    for (const check of dbReport.checks) {
      lines.push(`- [${check.level}] ${check.title}${check.detail ? `: ${check.detail}` : ""}`);
    }
  }
  console.log(lines.join("\n"));
}

const staticReport = await auditStatic();
const dbReport = auditDb();
printReport({ staticReport, dbReport });

const failed = (dbReport?.checks || []).some((check) => check.level === "FAIL");
if (STRICT && (failed || staticReport.adminUnchecked.length)) process.exit(1);
