#!/usr/bin/env node
/**
 * Генератор матрицы прав MEDBIOHIM (Ф7-02/Ф7-03).
 *
 * Читает реальный код и миграции, а не память:
 *   • workers/api/src/lib/permissions.ts      — роли и capability (серверная модель);
 *   • src/shared/permissions/index.ts          — клиентский реестр (для сверки);
 *   • workers/api/src/routes (дерево .ts)      — где и чем проверяются права;
 *   • workers/api/src/index.ts (+ nested)      — префикс монтирования и гейт модуля;
 *   • database и supabase каталоги migrations — RLS-политики.
 *
 * Пишет только блоки между маркерами gen (HTML-комментарии) в
 * docs/PERMISSIONS-MATRIX-2026-12-06.md. Текст вне маркеров не трогает.
 * Идемпотентен: повторный запуск даёт байт-в-байт тот же файл.
 *
 * Запуск: node tools/permissions-matrix.mjs [--check]
 *   --check — не писать файл, а упасть с кодом 1, если он устарел.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DOC = "docs/PERMISSIONS-MATRIX-2026-12-06.md";
const SNAPSHOT_DATE = "2026-12-06";
const BASE_COMMIT = "e98c2e3e";
const CHECK_ONLY = process.argv.includes("--check");

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const lineOf = (src, index) => src.slice(0, index).split("\n").length;
const uniq = (list) => [...new Set(list)];

function walk(dir, filter) {
  const out = [];
  if (!exists(dir)) return out;
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel, filter));
    else if (filter(rel)) out.push(rel);
  }
  return out.sort();
}

/* ─────────────────────────── 1. модель прав ─────────────────────────── */

function parseModel(file) {
  const src = read(file);
  const rolesMatch = src.match(/export const ROLES = \[([^\]]+)\]/);
  const roles = [...(rolesMatch?.[1] || "").matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  const typeStart = src.indexOf("export type Capability");
  const typeEnd = src.indexOf("const ADMIN_CAPABILITIES");
  const capabilities = uniq(
    [...src.slice(typeStart, typeEnd).matchAll(/"([a-z][a-z.]*\.[a-z.]+)"/g)].map((m) => m[1]),
  );
  const constCaps = {};
  for (const name of ["ADMIN_CAPABILITIES", "TEACHER_CAPABILITIES", "MODERATOR_CAPABILITIES", "STUDENT_CAPABILITIES"]) {
    const re = new RegExp(`const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\];`);
    const body = (src.match(re)?.[1] || "").replace(/\/\/[^\n]*/g, "");
    constCaps[name] = [...new Set([...body.matchAll(/"([a-z][a-z.]*\.[a-z.]+)"/g)].map((m) => m[1]))];
  }
  const mapStart = src.indexOf("const CAPABILITIES_BY_ROLE");
  const mapBody = src.slice(mapStart, src.indexOf("};", mapStart));
  const byRole = {};
  for (const line of mapBody.split("\n")) {
    const m = line.match(/^\s*(admin|teacher|moderator|student):\s*(.+?),?\s*$/);
    if (!m) continue;
    const set = [];
    for (const ref of m[2].matchAll(/\.\.\.(\w+)|(?<![\w.])([A-Z_]+_CAPABILITIES)/g)) {
      const name = ref[1] || ref[2];
      set.push(...(constCaps[name] || []));
    }
    for (const cap of m[2].matchAll(/"([a-z][a-z.]*\.[a-z.]+)"/g)) set.push(cap[1]);
    byRole[m[1]] = uniq(set);
  }
  return { file, src, roles, capabilities, byRole };
}

/* ─────────────────────────── 2. маршруты и проверки ─────────────────────────── */

const CHECK_PATTERNS = [
  { re: /requireTeachingCapability\(c,\s*"([^"]+)"/, kind: "capability", detail: (m) => m[1], label: "requireTeachingCapability" },
  { re: /requireCapability\(c,\s*"([^"]+)"/, kind: "capability", detail: (m) => m[1], label: "requireCapability" },
  { re: /requireAdmin\(c\)/, kind: "role", detail: () => "admin", label: "requireAdmin" },
  { re: /requireContentOwnership\(/, kind: "ownership", detail: () => "автор или admin/moderator", label: "requireContentOwnership" },
  { re: /authorOrStaff\(/, kind: "ownership", detail: () => "автор или staff", label: "authorOrStaff" },
  { re: /\bisStaff\(c\)/, kind: "role", detail: () => "moderator|admin", label: "isStaff" },
  { re: /STAFF_ROLES\.has\(/, kind: "role", detail: () => "teacher|moderator|admin", label: "STAFF_ROLES" },
  { re: /canReviewSubmission\(/, kind: "scope", detail: () => "область преподавателя", label: "canReviewSubmission" },
  { re: /isWithinTeachingScope\(/, kind: "scope", detail: () => "область преподавателя", label: "isWithinTeachingScope" },
];

function parseMounts() {
  const mounts = [];
  const indexes = uniq(["workers/api/src/index.ts", ...walk("workers/api/src", (f) => /\/index\.ts$/.test(f))])
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  const lookup = (file) => {
    const key = file.replace(/^workers\/api\/src\//, "").replace(/\.ts$/, "");
    return mounts
      .filter((m) => key === m.key || key.startsWith(`${m.key}/`))
      .sort((a, b) => b.key.length - a.key.length)[0];
  };
  for (const file of indexes) {
    const src = read(file);
    const imports = new Map();
    for (const m of src.matchAll(/import\s+(\w+)\s+from\s+"(\.[^"]+)"/g)) imports.set(m[1], m[2]);
    const baseDir = path.posix.dirname(file.replace(/^workers\/api\/src\//, ""));
    const base = file.endsWith("workers/api/src/index.ts") ? { prefix: "" } : lookup(file) || { prefix: "" };
    for (const m of src.matchAll(/\b\w+\.route\(\s*"([^"]+)"\s*,\s*([^;]+?)\)\s*;/g)) {
      const arg = m[2].trim();
      const bare = arg.replace(/"[^"]*"/g, "");
      const varName = [...bare.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)]
        .map((t) => t[1])
        .filter((name) => imports.has(name))
        .pop();
      if (!varName) continue;
      const modPath = path.posix.normalize(path.posix.join(baseDir, imports.get(varName)));
      const key = modPath.replace(/^workers\/api\/src\//, "").replace(/(\/index)?(\.ts)?$/, "");
      let gate = "requireAuth (внутри)";
      if (/gatedModule\(/.test(arg)) {
        const mod = arg.match(/gatedModule\("([^"]+)"/)?.[1];
        gate = `gatedModule("${mod}")${/denyRoles/.test(arg) ? " + denyRoles" : ""}`;
      } else if (/studentOnly\(/.test(arg)) gate = "studentOnly + teacherBlock";
      else if (/authorOnly\(/.test(arg)) gate = "authorOnly";
      const prefix = `${base.prefix}${m[1] === "/" ? "" : m[1]}`.replace(/\/$/, "");
      mounts.push({ key, prefix: prefix || "/", gate, file });
    }
  }
  return mounts;
}

function mountFor(relFile, mounts) {
  const key = relFile.replace(/^workers\/api\/src\//, "").replace(/\.ts$/, "");
  const hit = mounts
    .filter((m) => key === m.key || key.startsWith(`${m.key}/`))
    .sort((a, b) => b.key.length - a.key.length)[0];
  return hit || { key: "", prefix: "", gate: "—" };
}

function parseChecks(mounts) {
  const files = walk("workers/api/src/routes", (f) => f.endsWith(".ts") && !f.endsWith(".d.ts"));
  const rows = [];
  const fileTables = new Map();
  const fileWrites = new Map();
  for (const file of files) {
    const src = read(file);
    const own = uniq([...src.matchAll(/\.from\("([a-z][a-z0-9_]*)"\)/g)].map((m) => m[1]));
    // Таблицы, в которые файл ПИШЕТ: capability управляет записью, чтение
    // справочников (users, roles) к ней не относится.
    const writes = new Set();
    for (const chunk of src.split('.from("').slice(1)) {
      const table = (chunk.match(/^([a-z][a-z0-9_]*)/) || [])[1];
      const body = chunk.split('.from("')[0];
      if (table && /\.(insert|update|delete|upsert)\s*\(/.test(body)) writes.add(table);
    }
    fileWrites.set(file, [...writes].sort());
    // Помощники домена (./_shared, ./shared, ../../lib/...) читают те же таблицы;
    // без одного уровня импортов матрица теряла бы homework_submissions и т.п.
    const imported = [];
    for (const m of src.matchAll(/from\s+"(\.[^"]+)"/g)) {
      const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])).replace(/\.js$/, "");
      for (const probe of [`${base}.ts`, `${base}/index.ts`]) {
        if (exists(probe) && !imported.includes(probe)) imported.push(probe);
      }
    }
    const helpers = imported.flatMap((helper) =>
      [...read(helper).matchAll(/\.from\("([a-z][a-z0-9_]*)"\)/g)].map((m) => m[1]),
    );
    fileTables.set(file, uniq([...own, ...helpers]).sort());
    const lines = src.split("\n");
    let route = { method: "", path: "" };
    const seen = new Set();
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const routeHit = line.match(/\b([A-Za-z_$][\w$]*)\.(get|post|patch|put|delete|all)\(\s*["'`](\/[^"'`]*|)["'`]/);
      if (routeHit && routeHit[1] !== "c" && routeHit[1] !== "db" && routeHit[1] !== "supabase") {
        route = { method: routeHit[2].toUpperCase(), path: routeHit[3] };
      }
      const trimmed = line.trim();
      if (trimmed.startsWith("*") || trimmed.startsWith("//")) continue;
      for (const pattern of CHECK_PATTERNS) {
        const m = line.match(pattern.re);
        if (!m) continue;
        const detail = pattern.detail(m);
        const dedupeKey = `${file}|${route.method} ${route.path}|${pattern.label}|${detail}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const mount = mountFor(file, mounts);
        rows.push({
          file, line: i + 1, kind: pattern.kind, detail, symbol: pattern.label,
          method: route.method, localPath: route.path,
          fullPath: `${mount.prefix}${route.path}`.replace(/\/$/, "") || route.path,
          gate: mount.gate, mountKey: mount.key,
        });
      }
    }
  }
  return { rows, fileTables, fileWrites };
}

/* ─────────────────────────── 3. RLS-политики ─────────────────────────── */

function migrationFiles() {
  const all = [
    ...walk("database/migrations", (f) => f.endsWith(".sql")),
    ...walk("supabase/migrations", (f) => f.endsWith(".sql")),
    ...walk("backend/database/migrations", (f) => f.endsWith(".sql")),
  ];
  const dateOf = (f) => {
    const base = path.posix.basename(f);
    const m = base.match(/^(\d{8})/);
    return m ? m[1] : "20000101";
  };
  return all.sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || a.localeCompare(b));
}

function normalizeSql(text) {
  return text
    .replace(/--[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .trim();
}

function parsePolicies() {
  const files = migrationFiles();
  const policies = new Map();
  for (const file of files) {
    const raw = read(file);
    for (const m of raw.matchAll(/\b(drop|create)\s+policy\b/gi)) {
      const action = m[1].toLowerCase();
      const start = m.index;
      const end = raw.indexOf(";", start);
      const stmt = raw.slice(start, end === -1 ? raw.length : end);
      const name = stmt.match(/policy\s+(?:if\s+exists\s+)?"?([A-Za-z0-9_]+)"?/i)?.[1] || "?";
      const table = (stmt.match(/\bon\s+(?:public\.)?([a-z_][a-z0-9_.]*)/i)?.[1] || "?").replace(/^public\./, "");
      const key = `${table}::${name}`;
      if (action === "drop") {
        policies.delete(key);
        continue;
      }
      const body = normalizeSql(stmt);
      const cmd = (body.match(/\bfor\s+(all|select|insert|update|delete)\b/i)?.[1] || "all").toLowerCase();
      const grants = (body.match(/\bto\s+([a-z_, ]+?)(?=\s+using|\s+with check|$)/i)?.[1] || "").trim();
      const appRoles = uniq([...body.matchAll(/has_app_role\([^,]+,\s*'([a-z]+)'\)/gi)].map((x) => x[1].toLowerCase())).sort();
      policies.set(key, {
        table, name, cmd, grants,
        using: normalizeSql(body.match(/\busing\s*\(([\s\S]*?)\)\s*(?:with check|$)/i)?.[1] || ""),
        withCheck: normalizeSql(body.match(/\bwith check\s*\(([\s\S]*)\)/i)?.[1] || ""),
        appRoles,
        mentionsAuthUid: /auth\.uid\(\)/i.test(body),
        groupFunction: /is_group_(starosta|member)\s*\(/i.test(body),
        file, line: lineOf(raw, start),
      });
    }
  }
  return [...policies.values()].sort((a, b) => a.table.localeCompare(b.table) || a.name.localeCompare(b.name));
}

/* ─────────────────────────── 4. сборка блоков ─────────────────────────── */

const model = parseModel("workers/api/src/lib/permissions.ts");
const client = parseModel("src/shared/permissions/index.ts");
const mounts = parseMounts();
const { rows: checks, fileTables, fileWrites } = parseChecks(mounts);
const policies = parsePolicies();
const policiesByTable = new Map();
for (const policy of policies) {
  if (!policiesByTable.has(policy.table)) policiesByTable.set(policy.table, []);
  policiesByTable.get(policy.table).push(policy);
}

/**
 * У capability, которую код нигде не проверяет по имени, нет и «своих» маршрутов —
 * значит, нет и таблиц из кода. Для таких строк таблицы объявлены здесь по смыслу
 * модели (комментарий обязателен: это единственное место документа, где данные не
 * выведены из кода). Сами проверки в домене всё равно берутся из кода.
 */
const CAP_FALLBACK_TABLES = {
  "teacher.tests.publish": ["tests", "test_questions", "test_assignments"],
  "teacher.submissions.grade": ["homework_submissions"],
  "workshop.publish": ["workshop_items", "workshop_item_files", "workshop_item_questions"],
  "workshop.moderate": ["workshop_items", "workshop_reports", "moderation_actions"],
  "personal.homework.manage": ["homeworks", "homework_submissions", "my_assignments"],
};

/** Таблицы, к которым реально обращаются маршруты, где стоит проверка capability. */
function tablesForCapability(cap) {
  const files = checks.filter((row) => row.kind === "capability" && row.detail === cap).map((row) => row.file);
  const fromCode = uniq(files.flatMap((file) => fileTables.get(file) || []));
  return uniq([...fromCode, ...(CAP_FALLBACK_TABLES[cap] || [])]).sort();
}

const exactChecked = uniq(checks.filter((r) => r.kind === "capability").map((r) => r.detail));
const rolePolicies = policies.filter((p) => p.appRoles.length > 0 || p.groupFunction);

function capRows(cap) {
  return checks.filter((row) => row.kind === "capability" && row.detail === cap);
}

function holders(cap) {
  return model.roles.filter((role) => (model.byRole[role] || []).includes(cap));
}

function mdEscape(value) {
  return String(value).replace(/\|/g, "\\|");
}

function table(headers, rows) {
  const out = [`| ${headers.join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`];
  for (const row of rows) out.push(`| ${row.map(mdEscape).join(" | ")} |`);
  return out.join("\n");
}

const blocks = {};

/* сводка */
{
  const checkedRoutes = uniq(checks.map((r) => `${r.method} ${r.fullPath}`));
  blocks.summary = [
    `- Ролей: **${model.roles.length}** (${model.roles.join(", ")}).`,
    `- Capability в серверной модели: **${model.capabilities.length}** (\`workers/api/src/lib/permissions.ts:22-36\`).`,
    `- Проверок прав в маршрутах Worker: **${checks.length}** в ${uniq(checks.map((r) => r.file)).length} файлах, покрывают **${checkedRoutes.length}** маршрутов.`,
    `- RLS-политик (итоговое состояние после drop/create): **${policies.length}** на ${policiesByTable.size} таблицах; из них с явной ролью или групповой функцией: **${rolePolicies.length}**.`,
    `- Миграций просмотрено: **${migrationFiles().length}** (database/migrations, supabase/migrations, backend/database/migrations).`,
    `- Capability, которые где-либо передаются в проверку по имени: **${exactChecked.length}** из ${model.capabilities.length}.`,
  ].join("\n");
}

/* матрица роль × capability */
{
  const rows = model.capabilities.map((cap) => [
    `\`${cap}\``,
    ...model.roles.map((role) => ((model.byRole[role] || []).includes(cap) ? "да" : "—")),
    capRows(cap).length,
    holders(cap).join(", ") || "—",
  ]);
  blocks.matrix = table(
    ["capability", ...model.roles, "вызовов проверки", "кому выдана"],
    rows,
  );
}

/* где проверяется */
{
  const rows = [];
  for (const cap of model.capabilities) {
    const sites = capRows(cap);
    if (!sites.length) {
      const adminSites = checks.filter((r) => r.kind === "role" && r.detail === "admin");
      if (cap.startsWith("admin.")) {
        rows.push([
          `\`${cap}\``,
          `\`${adminSites.length}\` вызовов \`requireAdmin\`; напр. \`${adminSites[0]?.method} ${adminSites[0]?.fullPath}\``,
          "—",
          `\`${adminSites[0]?.file}:${adminSites[0]?.line}\` + ещё ${adminSites.length - 1}`,
          "роль `admin` (capability по имени не проверяется)",
        ]);
        continue;
      }
      rows.push([`\`${cap}\``, "—", "—", "—", `**нет проверки по имени capability** (держатели: ${holders(cap).join(", ")})`]);
      continue;
    }
    for (const site of sites.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
      rows.push([
        `\`${cap}\``,
        `${site.method} \`${site.fullPath}\``,
        site.gate,
        `\`${site.file}:${site.line}\``,
        `\`${site.symbol}\``,
      ]);
    }
  }
  blocks.enforcement = table(["capability", "маршрут", "гейт модуля", "где проверяется", "функция проверки"], rows);
}

/* проверки по роли (не по capability) — отдельно, иначе матрица врёт */
{
  const rows = checks
    .filter((row) => row.kind !== "capability")
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
    .map((row) => [
      row.kind === "role" ? "роль" : row.kind === "scope" ? "область" : "владение",
      `\`${row.detail}\``,
      row.method ? `${row.method} \`${row.fullPath}\`` : `— (помощник \`${row.file.split("/").pop()}\`)`,
      row.gate,
      `\`${row.file}:${row.line}\``,
    ]);
  blocks.roleChecks = table(["тип", "кого пускает", "маршрут", "гейт модуля", "где проверяется"], rows);
}

/* RLS на таблицах, которых касаются capability */
{
  const relevantTables = uniq(model.capabilities.flatMap((cap) => tablesForCapability(cap))).sort();
  const rows = [];
  for (const t of relevantTables) {
    const list = policiesByTable.get(t) || [];
    if (!list.length) {
      rows.push([`\`${t}\``, "—", "—", "—", "**политик в миграциях нет**"]);
      continue;
    }
    for (const p of list) {
      rows.push([
        `\`${t}\``,
        `\`${p.name}\``,
        p.cmd,
        p.appRoles.length ? p.appRoles.join(", ") : p.groupFunction ? "группа (староста/член)" : "владелец / authenticated",
        `\`${p.file}:${p.line}\``,
      ]);
    }
  }
  blocks.rls = table(["таблица", "политика", "операция", "роли в политике", "источник"], rows);
}

/* все политики с явной ролью — доказательная база */
{
  const rows = rolePolicies
    .sort((a, b) => a.table.localeCompare(b.table) || a.name.localeCompare(b.name))
    .map((p) => [
      `\`${p.table}\``,
      `\`${p.name}\``,
      p.cmd,
      p.appRoles.length ? p.appRoles.join(", ") : "—",
      p.groupFunction ? "да" : "—",
      `\`${p.file}:${p.line}\``,
    ]);
  blocks.rolePolicies = table(["таблица", "политика", "операция", "роли", "групповая функция", "источник"], rows);
}

/* расхождения */
{
  const noNameCheck = model.capabilities.filter((cap) => !exactChecked.includes(cap));
  const noRls = [];
  for (const cap of model.capabilities) {
    if (cap.startsWith("admin.")) continue;
    const files = checks.filter((row) => row.kind === "capability" && row.detail === cap).map((row) => row.file);
    const tables = uniq([
      ...files.flatMap((file) => fileWrites.get(file) || []),
      ...(CAP_FALLBACK_TABLES[cap] || []),
    ]).sort();
    if (!tables.length) continue;
    const holdersSet = new Set(holders(cap).filter((role) => role !== "admin"));
    if (!holdersSet.size) continue;
    for (const t of tables) {
      const covered = (policiesByTable.get(t) || []).some((p) =>
        p.appRoles.some((r) => holdersSet.has(r)),
      );
      if (!covered) noRls.push([`\`${cap}\``, `\`${t}\``, holdersSet.size ? [...holdersSet].join(", ") : holders(cap).join(", ")]);
    }
  }
  const capTables = new Set(model.capabilities.flatMap((cap) => tablesForCapability(cap)));
  const rlsNoCap = rolePolicies
    .filter((p) => p.appRoles.some((r) => r !== "admin") && !capTables.has(p.table))
    .sort((a, b) => a.table.localeCompare(b.table) || a.name.localeCompare(b.name))
    .map((p) => [`\`${p.table}\``, `\`${p.name}\``, p.cmd, p.appRoles.join(", "), `\`${p.file}:${p.line}\``]);

  blocks.gaps = [
    "### A. Capability без проверки по имени",
    "",
    noNameCheck.length
      ? table(["capability", "держатели", "что фактически проверяется в её домене"], noNameCheck.map((cap) => {
          if (cap.startsWith("admin.")) {
            const adminSites = checks.filter((r) => r.kind === "role" && r.detail === "admin");
            return [
              `\`${cap}\``,
              holders(cap).join(", "),
              `роль \`admin\`: ${adminSites.length} вызовов \`requireAdmin\`, напр. \`${adminSites[0]?.file}:${adminSites[0]?.line}\`; гранулярность capability не применяется`,
            ];
          }
          const tables = tablesForCapability(cap);
          const exactTables = tablesForCapability(cap).filter(
            (t) => checks.some((r) => r.kind === "capability" && r.detail === cap && (fileTables.get(r.file) || []).includes(t)),
          );
          const primary = exactTables[0] || (CAP_FALLBACK_TABLES[cap] || [])[0] || tables[0];
          const domain = checks.filter(
            (r) => r.kind !== "capability" && (fileTables.get(r.file) || []).includes(primary),
          );
          const symbols = uniq(domain.map((r) => r.symbol));
          return [
            `\`${cap}\``,
            holders(cap).join(", "),
            symbols.length
              ? `в файлах, читающих \`${primary}\`: ${symbols.map((s) => `\`${s}\``).join(", ")} — напр. \`${domain[0].file}:${domain[0].line}\``
              : `**ничего**: ни capability, ни роль, ни владение (таблица \`${primary}\`)`,
          ];
        }))
      : "Расхождений нет: каждая capability проверяется по имени.",
    "",
    "### B. Capability без RLS-политики, где упомянута роль-держатель",
    "",
    noRls.length
      ? table(["capability", "таблица без политики с ролью-держателем", "держатели"], noRls)
      : "Расхождений нет.",
    "",
    "### C. RLS с ролью без соответствующей capability в коде",
    "",
    rlsNoCap.length
      ? table(["таблица", "политика", "операция", "роли", "источник"], rlsNoCap)
      : "Расхождений нет.",
  ].join("\n");
}

/* сверка клиентского реестра с серверным */
{
  const diffs = [];
  for (const role of uniq([...model.roles, ...client.roles]).sort()) {
    const server = new Set(model.byRole[role] || []);
    const browser = new Set(client.byRole[role] || []);
    for (const cap of [...browser].filter((c) => !server.has(c)).sort()) {
      diffs.push([role, `\`${cap}\``, "есть на клиенте, нет на сервере"]);
    }
    for (const cap of [...server].filter((c) => !browser.has(c)).sort()) {
      diffs.push([role, `\`${cap}\``, "есть на сервере, нет на клиенте"]);
    }
  }
  blocks.clientDiff = diffs.length
    ? table(["роль", "capability", "расхождение"], diffs)
    : "Клиентский реестр совпадает с серверным по составу capability каждой роли.";
}

/* автo-инвентарь маршрутов кабинета преподавателя */
{
  const rows = checks
    .filter((row) => row.mountKey.startsWith("routes/teacher"))
    .sort((a, b) => a.fullPath.localeCompare(b.fullPath) || a.method.localeCompare(b.method))
    .map((row) => [
      `${row.method} \`/api/v1${row.fullPath}\``,
      row.gate,
      `\`${row.symbol}\`${row.kind === "capability" ? ` → \`${row.detail}\`` : row.detail ? ` (${row.detail})` : ""}`,
      `\`${row.file}:${row.line}\``,
    ]);
  blocks.teacherRoutes = table(["маршрут", "гейт модуля", "проверка в обработчике", "где"], rows);
}

/* ─────────────────────────── 5. запись документа ─────────────────────────── */

const TEMPLATE = `# Матрица прав MEDBIOHIM

> **Снимок на дату ${SNAPSHOT_DATE}**, база \`${BASE_COMMIT}\`. Документ описывает код и миграции
> на этот коммит. Источник истины — \`main\`; при расхождении прав код.

Сгенерировано \`tools/permissions-matrix.mjs\` из кода и миграций. Блоки между
маркерами \`<!-- gen:... -->\` перезаписываются; текст вне маркеров — ручной.

Обновить: \`node tools/permissions-matrix.mjs\`. Проверить в CI: \`node tools/permissions-matrix.mjs --check\`.

## Сводка

<!-- gen:summary:start -->
<!-- gen:summary:end -->

## 1. Модель: роль → capability

Серверная модель — \`workers/api/src/lib/permissions.ts\`; клиентский реестр
(\`src/shared/permissions/index.ts\`) нужен только чтобы не показывать недоступное и
решением не является. Контракт проверяется \`workers/api/test/permissions.test.js\`.

<!-- gen:matrix:start -->
<!-- gen:matrix:end -->

## 2. Где именно проверяется

Каждая строка — реальный вызов в обработчике Worker, с путём после прокси
(\`/api/v1\` + путь роутера) и гейтом модуля из \`workers/api/src/index.ts\`.

<!-- gen:enforcement:start -->
<!-- gen:enforcement:end -->

### 2a. Проверки, которые не названы capability

Роль, область и владение проверяются отдельными функциями. Именно они реально
ограничивают преподавателя, поэтому матрица без них была бы неверной.

<!-- gen:roleChecks:start -->
<!-- gen:roleChecks:end -->

## 3. RLS: политики на таблицах, которых касаются capability

<!-- gen:rls:start -->
<!-- gen:rls:end -->

### 3a. Все политики с явной ролью (доказательная база)

<!-- gen:rolePolicies:start -->
<!-- gen:rolePolicies:end -->

## 4. Расхождения

Найдены скриптом по коду и миграциям. Ничего здесь не исправлено: это документ фазы.

<!-- gen:gaps:start -->
<!-- gen:gaps:end -->

## 5. Клиент vs сервер

<!-- gen:clientDiff:start -->
<!-- gen:clientDiff:end -->

## 6. Кабинет преподавателя: маршрут → действие → проверка на сервере

Инвентарь \`src/app/teacher\` + \`src/components/teacher/useTeacherWorkspace.ts\`.
«Область» = \`teacher_assignments\` (группа/студент) плюс авторство и
\`homeworks.assigned_teacher\` (\`workers/api/src/lib/teacher-scope.ts:60-78\`).

| Что видит/делает преподаватель | Маршрут | Действие | Проверка на сервере |
|---|---|---|---|
| KPI и обзор области | \`GET /teacher/overview\` | читает | \`teacher.results.view\` + область (\`teacher/core.ts:22,30-33\`) |
| Очередь работ на проверку | \`GET /teacher/submissions?status=submitted\` | читает | \`teacher.results.view\` + \`scopedSubmissions\` (\`teacher/core.ts:86,97-99\`) |
| Оценка работы | \`POST /submissions/:id/grade\` | меняет | роль staff + \`canReviewSubmission\` (\`submissions.ts:86-105\`) |
| Возврат на доработку | \`POST /submissions/:id/return\` | меняет | роль staff + \`canReviewSubmission\` (\`submissions.ts:147-166\`) |
| Состав групп и успеваемость | \`GET /teacher/students\`, \`/students/:id/attempts\`, \`/students/:id/test/:testId/answers\` | читает | \`teacher.results.view\` + область (\`teacher/students.ts:18,111,205\`) |
| Открытые ответы: очередь | \`GET /teacher/review/open-answers\` | читает | \`teacher.results.view\` + область (\`teacher/review.ts:84,89-90\`) |
| Открытые ответы: оценка | \`POST /teacher/review/open-answers\` | меняет | \`teacher.content.manage\` + область (\`teacher/review.ts:174,193-194\`) |
| Свои тесты: список/создание/правка/удаление | \`/teacher/tests\` | меняет | \`teacher.content.manage\`, не-admin фильтр \`created_by\` (\`teacher/tests.ts:26,98,207,240,254,263\`) |
| Смена владельца теста, видимость | \`PATCH /teacher/tests/:id/owner\`, \`/:id/visibility\` | меняет | только admin (\`teacher/tests.ts:280,317\`) |
| Назначения тестов: список | \`GET /teacher/test-assignments\` | читает | \`teacher.results.view\` (\`assigned-tests/02-list.ts:24\`) |
| Назначения тестов: создать/удалить | \`/teacher/test-assignments\` | меняет | \`teacher.content.manage\` (\`01-create.ts:13\`, \`03-delete.ts:12\`) |
| Аналитика и выгрузка | \`GET /teacher/test-assignments/:id/analytics\|export\` | читает | \`teacher.results.view\` (\`04-analytics.ts:12\`, \`05-export.ts:12\`) |
| Предметы преподавателя | \`GET /teacher/subjects\` | читает | \`teacher.content.manage\` (\`teacher/core.ts:170\`) |
| Набор предметов преподавателя | \`PUT /teacher/subjects\` | меняет | только admin (\`teacher/core.ts:206\`) |
| Кандидаты в преподаватели и группы | \`GET /teacher/candidates\` | читает | только admin (\`teacher/core.ts:123\`) |
| Назначения преподавателей | \`/teacher/assignments\` | меняет | admin (\`assignments.ts:70,119,141\`), список — capability (\`assignments.ts:22\`) |
| Публикации, банк вопросов, импорт теста | \`/my-lectures\`, \`/my-questions\`, \`/my-tools\` | меняет | \`authorOnly\` + владение автором, без \`teacherBlock\` (\`index.ts:125-132\`) |

Автоматическая сверка того же списка с кодом (каждая проверка с файлом и строкой):

<!-- gen:teacherRoutes:start -->
<!-- gen:teacherRoutes:end -->

## 7. Найдено

Секция фиксирует расхождения, а не исправляет их.

_(заполняется вручную; см. подраздел ниже)_

## 8. Что нельзя проверить без живого прогона

_(заполняется вручную)_
`;

let doc = exists(DOC) ? read(DOC) : TEMPLATE;

for (const [name, body] of Object.entries(blocks)) {
  const startMarker = `<!-- gen:${name}:start -->`;
  const endMarker = `<!-- gen:${name}:end -->`;
  const start = doc.indexOf(startMarker);
  const end = doc.indexOf(endMarker);
  if (start === -1 || end === -1 || end < start) continue;
  doc = `${doc.slice(0, start + startMarker.length)}\n${body}\n${doc.slice(end)}`;
}

if (CHECK_ONLY) {
  const actual = exists(DOC) ? read(DOC) : "";
  if (actual !== doc) {
    console.error("[permissions-matrix] документ устарел: node tools/permissions-matrix.mjs");
    process.exit(1);
  }
  console.log("[permissions-matrix] документ актуален");
  process.exit(0);
}

fs.writeFileSync(path.join(ROOT, DOC), doc, "utf8");
console.log(
  `[permissions-matrix] ${DOC}: ${model.roles.length} ролей, ${model.capabilities.length} capability, ` +
    `${checks.length} проверок, ${policies.length} RLS-политик на ${policiesByTable.size} таблицах`,
);
