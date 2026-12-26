/**
 * DATA-001: guard целостности журнала миграций (offline + --remote).
 *
 * Offline (по умолчанию, без БД; используется в CI):
 *   - собирает версии из `database/migrations` (канон) и `supabase/migrations` (legacy);
 *     черновики (`*draft*`) в версии не входят;
 *   - запрещает НОВЫЕ дубли версий и расхождения копий между каталогами
 *     (3 известных исторических дубля в database/migrations — allowlist);
 *   - сверяет sha256 всех версионных файлов с `database/migrations/ledger-manifest.json`
 *     (защита от тихой правки уже применённой миграции).
 *
 *   node scripts/migration-ledger-guard.mjs                 # проверка (exit 0/1)
 *   node scripts/migration-ledger-guard.mjs --update-manifest
 *   node scripts/migration-ledger-guard.mjs --remote        # + сверка с ledger БД (нужен DB_URL)
 *
 * Remote (--remote) читает только SELECT из supabase_migrations.schema_migrations и
 * сравнивает с объединением обоих каталогов. Известные неприменённые/устаревшие
 * версии перечислены в KNOWN_PENDING (не ошибка, печатаются в отчёте).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const DIRS = ["database/migrations", "supabase/migrations"];
const MANIFEST = "database/migrations/ledger-manifest.json";
const updateManifest = process.argv.includes("--update-manifest");
const checkRemote = process.argv.includes("--remote");

// Исторические пары файлов с одной 14-значной версией (были применены вручную до ledger).
const KNOWN_DB_DUPLICATES = {
  "20261017153000": [
    "20261017153000_restore_full_histology_embryology_test.sql",
    "20261017153000_restore_physiology_subject_plan.sql",
  ],
  "20261017160000": [
    "20261017160000_canonicalize_organic_chemistry_ticket_bank.sql",
    "20261017160000_restore_histology_detailed_plan.sql",
  ],
  "20261206200000": [
    "20261206200000_colloquium_drawings.sql",
    "20261206200000_krov_answer_flags.sql",
  ],
};

// Версии, которых намеренно нет в remote ledger (не применены).
const KNOWN_PENDING = {
  "20261107150000":
    "labs public views (supabase/migrations) — не применено: views без user-scope/RLS, нужно решение владельца",
  "20261209120000":
    "questions answer grants (supabase/migrations) — устарело: заменено SEC-002 колоночными грантами 2026-12-26",
};

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
// Хэшируем канонический LF-контент: checkout на Linux и Windows (autocrlf) должен давать
// одинаковый manifest, иначе CI ложно видит «подмену» миграции.
const canonical = (buf) => Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
const isSql = (f) => f.endsWith(".sql");
const isDraft = (f) => /^\d{8,14}draft/i.test(f);
const versionOf = (f) => (f.match(/^(\d{14})/) || [])[1] || "";

const entries = [];
for (const dir of DIRS) {
  if (!fs.existsSync(path.join(ROOT, dir))) continue;
  for (const file of fs.readdirSync(path.join(ROOT, dir)).sort()) {
    if (!isSql(file)) continue;
    const version = versionOf(file);
    const rel = `${dir}/${file}`;
    if (!version) {
      entries.push({ dir, file, rel, version: "", draft: isDraft(file), legacy: true });
      continue;
    }
    const buf = fs.readFileSync(path.join(ROOT, rel));
    const canon = canonical(buf);
    entries.push({
      dir,
      file,
      rel,
      version,
      draft: isDraft(file),
      canonicalName: /^\d{14}_[A-Za-z0-9_]+\.sql$/.test(file),
      sha256: sha256(canon),
      bytes: canon.length,
    });
  }
}

const errors = [];
const warnings = [];
const versioned = entries.filter((e) => e.version && !e.draft);
const drafts = entries.filter((e) => e.draft);
const legacyUnversioned = entries.filter((e) => e.legacy);

// 1. Имена и дубли.
const byVersion = new Map();
for (const e of versioned) {
  if (!byVersion.has(e.version)) byVersion.set(e.version, []);
  byVersion.get(e.version).push(e);
}
const manifest = {};
for (const [version, list] of [...byVersion.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const db = list.filter((e) => e.dir === "database/migrations");
  const supa = list.filter((e) => e.dir === "supabase/migrations");
  let dbList = db;
  if (db.length > 1) {
    const allowed = KNOWN_DB_DUPLICATES[version];
    const names = db.map((e) => e.file).sort();
    if (allowed && JSON.stringify([...allowed].sort()) === JSON.stringify(names)) {
      warnings.push(`known historical duplicate ${version}: ${names.join(" + ")}`);
    } else {
      errors.push(`duplicate version in database/migrations: ${version} → ${names.join(", ")}`);
      dbList = db;
    }
  }
  if (supa.length > 1) {
    errors.push(`duplicate version in supabase/migrations: ${version} → ${supa.map((e) => e.file).join(", ")}`);
  }
  if (db.length && supa.length) {
    const marker = db.length === 1 && /_historical_marker\.sql$/.test(db[0].file);
    const same = db.length === supa.length && db.every((e) => supa.some((s) => s.file === e.file && s.sha256 === e.sha256));
    if (!marker && !same) {
      errors.push(`version ${version} exists in both dirs with different content: ${db.map((e) => e.file)} vs ${supa.map((e) => e.file)}`);
    }
  }
  for (const e of [...dbList, ...supa]) {
    if (!e.canonicalName) warnings.push(`non-canonical filename ${e.rel}`);
  }
  manifest[version] = [...dbList, ...supa]
    .map((e) => ({ path: e.rel, sha256: e.sha256, bytes: e.bytes }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

const counts = {
  versions: byVersion.size,
  files_versioned: versioned.length,
  drafts_ignored: drafts.length,
  unversioned_legacy_ignored: legacyUnversioned.length,
  known_pending: Object.keys(KNOWN_PENDING).length,
  known_historical_duplicates: Object.keys(KNOWN_DB_DUPLICATES).length,
};

// 2. Manifest (hash mismatch / новые файлы без обновления manifest).
const manifestPath = path.join(ROOT, MANIFEST);
if (updateManifest) {
  fs.writeFileSync(manifestPath, JSON.stringify({ schema: 1, counts, versions: manifest }, null, 2) + "\n", "utf8");
  warnings.push(`manifest updated: ${MANIFEST}`);
} else if (!fs.existsSync(manifestPath)) {
  errors.push(`manifest отсутствует: ${MANIFEST} (запустите --update-manifest)`);
} else {
  const saved = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const savedVersions = saved.versions || {};
  for (const [version, list] of Object.entries(manifest)) {
    const prev = savedVersions[version];
    if (!prev) {
      errors.push(`новая версия ${version} не отражена в manifest — обновите его (--update-manifest)`);
      continue;
    }
    const a = JSON.stringify(prev);
    const b = JSON.stringify(list);
    if (a !== b) errors.push(`hash mismatch for ${version}: файл изменён после фиксации в manifest`);
  }
  for (const version of Object.keys(savedVersions)) {
    if (!manifest[version]) errors.push(`версия ${version} из manifest исчезла из каталогов`);
  }
}

// 3. Remote ledger (только чтение).
let remote = null;
if (checkRemote) {
  const envFile = path.join(ROOT, ".env.local");
  let connection = process.env.DB_URL || "";
  if (!connection && fs.existsSync(envFile)) {
    const env = fs.readFileSync(envFile, "utf8");
    const m = env.match(/^\s*DB_URL\s*=\s*(.+)$/m);
    if (m) connection = m[1].trim().replace(/^["']|["']$/g, "");
  }
  if (!connection) {
    errors.push("--remote: нет DB_URL (переменная окружения или .env.local)");
  } else {
    try {
      const url = new URL(connection);
      url.searchParams.delete("sslmode");
      connection = url.toString();
    } catch {
      /* оставляем как есть */
    }
    const { Client } = await import("pg");
    const client = new Client({ connectionString: connection, ssl: { rejectUnauthorized: false } });
    try {
      await client.connect();
      const res = await client.query("select version from supabase_migrations.schema_migrations order by version");
      const remoteVersions = res.rows.map((r) => String(r.version));
      remote = new Set(remoteVersions);
      const local = new Set(byVersion.keys());
      const remoteOnly = [...remote].filter((v) => !local.has(v));
      const localOnly = [...local].filter((v) => !remote.has(v));
      const unexpected = localOnly.filter((v) => !(v in KNOWN_PENDING));
      for (const v of remoteOnly) errors.push(`remote_only: версия ${v} есть в ledger БД, но нет файла`);
      for (const v of unexpected) errors.push(`local_only: версия ${v} есть в файлах, но не в ledger БД (и не в KNOWN_PENDING)`);
      for (const v of localOnly.filter((x) => x in KNOWN_PENDING)) warnings.push(`known pending ${v}: ${KNOWN_PENDING[v]}`);
    } catch (error) {
      errors.push(`--remote: ошибка чтения ledger: ${String(error?.message || error).slice(0, 160)}`);
    } finally {
      await client.end().catch(() => {});
    }
  }
}

const report = {
  ok: errors.length === 0,
  counts,
  remote_ledger_rows: remote ? remote.size : null,
  errors,
  warnings,
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
