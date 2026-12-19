import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("У-768: маршрут флагов объявляет чтение и админскую запись под /admin/flags", async () => {
  const route = await source("../src/routes/admin-flags.ts");
  assert.match(route, /flags\.get\("\/flags", requireAuth/);
  assert.match(route, /flags\.get\("\/admin\/flags", requireAuth/);
  assert.match(route, /flags\.patch\("\/admin\/flags\/:key", requireAuth/);
  assert.match(route, /from\("app_flags"\)/);
  assert.match(route, /MIGRATION_HINT/);
});

test("У-768: запись флага — только строгий админ и только служебным клиентом", async () => {
  const route = await source("../src/routes/admin-flags.ts");
  assert.match(route, /import \{ STRICT_ADMINS, gate \} from "\.\/admin\/shared"/);
  assert.match(route, /gate\(c, STRICT_ADMINS\)/);
  assert.doesNotMatch(route, /gate\(c, MANAGERS\)/);
  // RLS у app_flags разрешает только SELECT, поэтому upsert идёт service-клиентом.
  assert.match(route, /createServiceClient\(c\.env\)/);
  assert.match(route, /\.upsert\(row, \{ onConflict: "key" \}\)/);
  assert.match(route, /\.select\(FLAG_COLUMNS\)\s*\.single\(\)/);
  assert.doesNotMatch(route, /\.insert\(/);
  assert.doesNotMatch(route, /\.delete\(/);
});

test("У-768: PATCH валидирует ключ, enabled, rollout_pct и пустой патч", async () => {
  const route = await source("../src/routes/admin-flags.ts");
  assert.match(route, /const KEY_PATTERN = \/\^\[a-z0-9\]\[a-z0-9\._-\]\{0,63\}\$\//);
  assert.match(route, /typeof input\.enabled !== "boolean"/);
  assert.match(route, /!Number\.isInteger\(pct\) \|\| pct < 0 \|\| pct > 100/);
  assert.match(route, /Нет полей для обновления/);
  assert.match(route, /description — не длиннее 500 символов/);
});

test("У-768: миграция app_flags — таблица, CHECK rollout_pct, RLS и только SELECT для authenticated", async () => {
  const migration = await source("../../../database/migrations/20261219190000_app_flags.sql");
  assert.match(migration, /create table if not exists public\.app_flags/);
  assert.match(migration, /key\s+text primary key/);
  assert.match(migration, /enabled\s+boolean not null default false/);
  assert.match(migration, /rollout_pct\s+int not null default 100 check \(rollout_pct between 0 and 100\)/);
  assert.match(migration, /description\s+text/);
  assert.match(migration, /updated_at\s+timestamptz not null default now\(\)/);
  assert.match(migration, /alter table public\.app_flags enable row level security/);
  assert.match(migration, /create policy app_flags_read on public\.app_flags\s+for select to authenticated using \(true\)/);
  assert.match(migration, /grant select on public\.app_flags to authenticated/);
  // Запись — только служебная роль (обходит RLS): пользовательских политик и прав нет.
  assert.doesNotMatch(migration, /grant (insert|update|delete|all)/i);
  assert.doesNotMatch(migration, /create policy[^;]*for (insert|update|delete|all)/i);
});

test("У-768: клиент flags.ts кэширует ответ на 60 с и использует fnv1a % 100", async () => {
  const flags = await source("../../../src/lib/flags.ts");
  assert.match(flags, /from "\.\/api"/);
  assert.match(flags, /FLAGS_CACHE_TTL_MS = 60_000/);
  assert.match(flags, /api<\{ items\?: AppFlag\[\] \}>\("\/flags"\)/);
  assert.match(flags, /fnv1a\(userId\)|fnv1a\(String\(userId/);
  assert.match(flags, /%\s*100/);
  assert.match(flags, /export async function isFlagEnabled\(key: string, userId\?: string \| null\)/);
});
