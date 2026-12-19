/**
 * QA accounts cleanup script – dry-run by default.
 *
 * Purpose: list and optionally delete QA/e2e test accounts from the production Supabase database.
 * Safety:
 *   - default mode is `--dry` – only prints a plan, no DB writes.
 *   - to actually delete, run with `--apply --confirm=DELETE-QA-ACCOUNTS`.
 *   - reads DB connection string from .env.local (does NOT echo it).
 *   - backs up affected rows to `data/qa-cleanup-backup.json` before any deletion.
 *   - all operations are performed in a single transaction.
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

// Load .env.local (ignore comments, blank lines)
const envText = fs.readFileSync(".env.local", "utf8");
const getEnv = (key) => {
  const m = envText.match(new RegExp(`^\\s*${key}\\s*=\\s*([^#\\n]+)`, "m"));
  return m ? m[1].trim().replace(/^['\"]|['\"]$/g, "") : "";
};
let dbUrl = getEnv("DB_URL");
if (!dbUrl) {
  console.error("DB_URL not found in .env.local");
  process.exit(1);
}
// Supabase sometimes adds sslmode – drop it for pg client
try { const u = new URL(dbUrl); u.searchParams.delete("sslmode"); dbUrl = u.toString(); } catch {}

const apply = process.argv.includes("--apply");
const confirm = process.argv.find((a) => a.startsWith("--confirm="))?.split("=")[1];
if (apply && confirm !== "DELETE-QA-ACCOUNTS") {
  console.error("--apply requires --confirm=DELETE-QA-ACCOUNTS");
  process.exit(1);
}

// Load list of QA accounts from the doc (generated from docs/QA-ACCOUNTS-CLEANUP-2026-12-05.md)
const qaListPath = path.resolve("docs/QA-ACCOUNTS-CLEANUP-2026-12-05.md");
const qaDoc = fs.readFileSync(qaListPath, "utf8");
// Extract lines that look like `| `email` | `id` |` – simple regex
const qaEntries = [];
for (const line of qaDoc.split(/\r?\n/)) {
  const m = line.match(/`([^`]+@[^`]+)`\s*\|\s*`([^`]+)`/);
  if (m) qaEntries.push({ email: m[1], id: m[2] });
}
if (!qaEntries.length) {
  console.error("No QA accounts parsed from doc");
  process.exit(1);
}

const client = new Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

// Helper to count rows for a given table and user id
const countRows = async (table, userId) => {
  const res = await client.query(`SELECT COUNT(*) FROM ${table} WHERE user_id = $1`, [userId]);
  return Number(res.rows[0].count);
};

// Tables that reference user_id (public schema)
const relatedTables = [
  "group_memberships",
  "user_roles",
  "activity_events",
  "test_attempts",
  "homework_submissions",
  "tests",
  "homeworks",
  "diagnosticum_attempts",
  "ai_conversations",
];

// Gather plan info
const plan = [];
for (const { email, id } of qaEntries) {
  const counts = {};
  for (const tbl of relatedTables) {
    try {
      counts[tbl] = await countRows(`public.${tbl}`, id);
    } catch (e) {
      counts[tbl] = null; // table may not exist or no user_id column
    }
  }
  plan.push({ email, id, counts });
}

if (!apply) {
  console.log(JSON.stringify({ mode: "dry", accounts: plan }, null, 2));
  await client.end();
  process.exit(0);
}

// --- APPLY MODE ---------------------------------------------------
// Backup data before deletion
const backup = { timestamp: new Date().toISOString(), accounts: [] };
for (const acc of plan) {
  const rows = {};
  for (const tbl of relatedTables) {
    const cnt = acc.counts[tbl];
    if (cnt) {
      const res = await client.query(`SELECT * FROM public.${tbl} WHERE user_id = $1`, [acc.id]);
      rows[tbl] = res.rows;
    }
  }
  backup.accounts.push({ email: acc.email, id: acc.id, rows });
}
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync("data/qa-cleanup-backup.json", JSON.stringify(backup, null, 2), "utf8");

await client.query("BEGIN");
try {
  // Delete from public tables first (cascades where defined)
  for (const { id } of plan) {
    await client.query("DELETE FROM public.users WHERE id = $1", [id]);
  }
  // Delete auth users via Supabase admin API – placeholder (real call requires secret)
  console.log("[NOTE] Auth deletion should be performed via Supabase Admin API with service-role token – not implemented in script.");
  await client.query("COMMIT");
  console.log("Deletion completed. Backup stored at data/qa-cleanup-backup.json");
} catch (e) {
  await client.query("ROLLBACK");
  console.error("Deletion failed, transaction rolled back:", e.message);
  process.exit(1);
} finally {
  await client.end();
}
