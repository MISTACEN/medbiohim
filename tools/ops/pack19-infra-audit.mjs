#!/usr/bin/env node
/**
 * Пак 19 (стр.122–125): аудит инфраструктуры MEDBIOHIM без изменений прода.
 *
 * Что делает (только SELECT/GET):
 *   1) Supabase: применённые миграции (supabase_migrations.schema_migrations)
 *      против локальных файлов database/migrations + supabase/migrations;
 *      таблицы public без RLS; гранты anon/authenticated;
 *   2) Хранилище: бакеты Supabase Storage и их размер, Backblaze B2 (list),
 *      конфигурация Upstash из /api/v1/health прода;
 *   3) Бэкапы: локальные дампы, копии в бакете db-backups, логи restore-check;
 *   4) Роли: маршруты воркера по гейтам (requireAdmin / requireTeachingCapability /
 *      requireAuth) + распределение ролей в БД.
 *
 * Запуск: node tools/ops/pack19-infra-audit.mjs
 * Ничего не печатает из секретов.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const PSQL = process.env.PSQL_BIN || "C:/Users/MISTACEN/tools/pg17/bin/psql.exe";
const BACKUP_DIR = "C:/Users/MISTACEN/Documents/medbioDMfiles/backups/db";

function envVal(key) {
  if (process.env[key]) return process.env[key];
  const text = readFileSync(path.join(ROOT, ".env.local"), "utf8");
  const m = text.match(new RegExp(`^${key}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}

const DB_URL = envVal("DB_URL");
function sql(query) {
  const out = execFileSync(PSQL, [DB_URL, "-tAc", query], { encoding: "utf8", timeout: 60000 });
  return out.split("\n").map((s) => s.trim()).filter(Boolean);
}
function walk(dir, ext = ".sql", out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, ext, out);
    else if (e.name.endsWith(ext)) out.push(full);
  }
  return out;
}
const line = (s = "") => console.log(s);

// ---------- 1. Supabase и миграции ----------
line("== 1. SUPABASE И МИГРАЦИИ ==");
const appliedRows = sql("select version from supabase_migrations.schema_migrations order by 1");
const applied = new Set(appliedRows);
const localFiles = [...walk(path.join(ROOT, "database/migrations")), ...walk(path.join(ROOT, "supabase/migrations"))];
const localVersions = new Set(localFiles.map((f) => path.basename(f).split("_")[0]));
const untracked = [...localVersions].filter((v) => !applied.has(v)).sort();
const appliedNoFile = [...applied].filter((v) => !localVersions.has(v));
line(`применено записей в schema_migrations: ${applied.size}; последняя: ${appliedRows.at(-1)}`);
line(`локальных версий миграций: ${localVersions.size} (файлов: ${localFiles.length}); без записи в истории: ${untracked.length}; в БД без файла: ${appliedNoFile.length}`);
line(`не отмечены в истории (последние 12): ${untracked.slice(-12).join(", ")}`);
const tables = sql("select count(*) from pg_tables where schemaname='public'")[0];
const [rlsOn, rlsTotal] = (sql("select count(*) filter (where c.relrowsecurity), count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'")[0] || "0|0").split("|");
line(`таблиц public: ${tables}; с RLS: ${rlsOn}/${rlsTotal}`);
const noRls = sql("select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity order by 1");
line(`без RLS: ${noRls.join(", ") || "нет"}`);
let grantInfo = [];
try { grantInfo = sql("select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema='public' and table_name in ('cases','case_questions','diagnosticum_feedback_backup_20261205') and grantee in ('anon','authenticated') group by 1,2 order by 1,2"); } catch { /* ignore */ }
for (const row of grantInfo) line(`  гранты: ${row}`);

// ---------- 2. Хранилище ----------
line("\n== 2. UPSTASH И ФАЙЛОВОЕ ХРАНИЛИЩЕ ==");
try {
  const health = await (await fetch("https://medbiohim-api.ryazansevegor.workers.dev/api/v1/health", { signal: AbortSignal.timeout(20000) })).json();
  const d = health?.data || {};
  line(`прод /health: supabaseConfigured=${d.supabaseConfigured}, redisConfigured=${d.redisConfigured}, storageProvider=${d.storageProvider}, revision=${d.revision}`);
} catch (e) { line(`прод /health: ошибка ${e.message}`); }
try {
  const buckets = sql("select id, public, coalesce(file_size_limit,0) from storage.buckets order by id");
  line(`бакетов Supabase Storage: ${buckets.length}`);
  for (const b of buckets) line(`  bucket: ${b}`);
  const objs = sql("select bucket_id, count(*), coalesce(round(sum(coalesce((metadata->>'size')::bigint,0))/1048576.0,2),0) from storage.objects group by bucket_id order by 2 desc");
  for (const o of objs) line(`  объекты: ${o}`);
} catch (e) { line(`storage.objects/buckets: ошибка ${e.message}`); }

// ---------- 3. Бэкапы ----------
line("\n== 3. РЕЗЕРВИРОВАНИЕ И ВОССТАНОВЛЕНИЕ ==");
const dumps = existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".dump")).sort() : [];
line(`локальных дампов: ${dumps.length}; последний: ${dumps.at(-1) || "нет"}`);
const checks = existsSync(BACKUP_DIR) ? readdirSync(BACKUP_DIR).filter((f) => f.startsWith("restore-check-")).sort() : [];
line(`логов restore-check: ${checks.length} (последний: ${checks.at(-1) || "нет"})`);
try {
  const remote = sql("select name, (metadata->>'size')::bigint, created_at from storage.objects where bucket_id='db-backups' order by created_at desc");
  line(`копий в бакете db-backups: ${remote.length}`);
  for (const r of remote) line(`  ${r}`);
} catch (e) { line(`бакет db-backups: ошибка ${e.message}`); }

// ---------- 4. Роли ----------
line("\n== 4. РОЛИ ==");
const roleRows = sql("select r.code, count(*) from user_roles ur join roles r on r.id=ur.role_id group by r.code order by 2 desc");
line(`пользователей с ролями в БД: ${roleRows.join("; ")}`);
const tsFiles = walk(path.join(ROOT, "workers/api/src/routes"), ".ts");
const hit = (re) => tsFiles.filter((f) => re.test(readFileSync(f, "utf8"))).length;
line(`маршрутных файлов: ${tsFiles.length}; с requireAuth: ${hit(/requireAuth/)}; с requireAdmin: ${hit(/requireAdmin/)}; с requireTeachingCapability: ${hit(/requireTeachingCapability/)}; с requireCapability: ${hit(/requireCapability\b/)}`);
