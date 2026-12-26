/**
 * Устаревшая обёртка (совместимость): раньше скрипт сравнивал только
 * `database/migrations` и не видел `supabase/migrations`, дубли и manifest.
 * Каноническая логика — `scripts/migration-ledger-guard.mjs` (offline + `--remote`).
 * Оставлен, чтобы старые инструкции/вызовы не давали расходящийся отчёт.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("./migration-ledger-guard.mjs", import.meta.url));
const result = spawnSync(process.execPath, [guard, "--remote"], { stdio: "inherit" });
process.exit(result.status ?? 1);
