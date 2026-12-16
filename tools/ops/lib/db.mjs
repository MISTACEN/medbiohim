/**
 * Общий помощник для скриптов-отчётов `tools/ops/*.mjs` (пак 21).
 *
 * Читает `DB_URL` из `.env.local` и открывает ТОЛЬКО чтение: скрипты-отчёты
 * ничего не пишут в прод-БД. SSL-режим `uselibpqcompat=true` нужен, потому что
 * pooler Supabase отдаёт сертификат, который `pg` без этого не принимает.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..", "..");

export async function loadEnvLocal() {
  const text = await readFile(path.join(ROOT, ".env.local"), "utf8");
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

export async function connectDb() {
  const env = await loadEnvLocal();
  const raw = env.DB_URL || env.DATABASE_URL;
  if (!raw) throw new Error("В .env.local нет DB_URL — SELECT выполнить нечем");
  const url = new URL(raw);
  url.searchParams.set("uselibpqcompat", "true");
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  return client;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const option = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  return {
    json: option("--json", ""),
    limit: Number(option("--limit", "20")) || 20,
    strict: argv.includes("--strict"),
  };
}

export const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"“”„]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.;:,]+$/g, "")
    .trim();
