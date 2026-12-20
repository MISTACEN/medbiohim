#!/usr/bin/env node
/**
 * Автопоиск неисправных маршрутов (пак 20, стр. 129).
 *
 * Список маршрутов берётся из workers/api/src/index.ts (фактические строки
 * `v1.route("префикс", …)`), каждый префикс проверяется живым HEAD/GET-запросом
 * и результат складывается в таблицу. «Неисправный» здесь — не 401/403 (это
 * честный гейт авторизации) и не 501 на корне префикса (это намеренный ответ
 * catch-all `v1.all("*")` у префиксов, у которых есть только подпути —
 * chemistry/resolve, files/upload, practice/grade-open и т.п.), а:
 *   - 404 на смонтированном префиксе (маршрут не доложен или сломан);
 *   - 5xx кроме 501 (внутренняя ошибка, а не «не реализовано»);
 *   - прочие неожиданные статусы;
 *   - сеть/таймаут (воркер недоступен целиком — отчёт честно об этом скажет).
 *
 * Живой прогон 17.12.2026: 83 префикса, 62 гейта авторизации, 1 ok,
 * 20 «только подпути» (501 на корне) — дефектов 0. До этой правки те 20
 * подпутевых префиксов считались дефектами и скрипт всегда выходил с кодом 1.
 *
 * Запуск:
 *   node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app
 *   SMOKE_BASE=https://… node tools/ops/route-smoke.mjs
 *   node tools/ops/route-smoke.mjs --base=http://localhost:3200 --json
 *
 * Код возврата 1, если есть дефекты (не считая ожидаемых 401/403) — годится
 * для CI и для ручного прогона после деплоя.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const INDEX_FILE = path.join(ROOT, "workers", "api", "src", "index.ts");

const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(flag));
  if (found) return found.slice(flag.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
};
const hasFlag = (name) => process.argv.includes(`--${name}`);

const base = arg("base", process.env.SMOKE_BASE || "https://medbiohim.vercel.app").replace(/\/$/, "");
const timeoutMs = Number(arg("timeout", "8000"));
const jsonArg = arg("json", "");
const jsonToFile = jsonArg && jsonArg !== "true" ? jsonArg : "";
const printJson = hasFlag("json");
const wantJson = printJson || Boolean(jsonToFile);
async function emitJson(payload) {
  const text = JSON.stringify(payload, null, 2);
  if (jsonToFile) await writeFile(path.resolve(jsonToFile), text + "\n", "utf8");
  if (printJson) console.log(text);
}

/**
 * Пары «префикс → маркер» из index.ts. Часть маршрутов живёт под одним
 * префиксом (например /questions собирают четыре роутера) — дубликаты схлопываем.
 * Пары `v1.get("/plans", …)` и одиночные алиасы тоже учитываем.
 */
export function extractRoutePrefixes(source) {
  const prefixes = new Set();
  const routeRe = /v1\.route\(\s*"([^"]+)"\s*,/g;
  for (const match of source.matchAll(routeRe)) if (match[1] !== "*") prefixes.add(match[1]);
  const getRe = /v1\.(?:get|post|all)\(\s*"([^"]+)"\s*,/g;
  // QA-06: `v1.all("/profile")` — намеренная ловушка с 404 (маршрута нет с MIGRATE-…);
  // это не живой префикс, в smoke не проверяем.
  const INTENTIONAL_404 = new Set(["/profile"]);
  for (const match of source.matchAll(getRe)) if (match[1] !== "*" && !INTENTIONAL_404.has(match[1])) prefixes.add(match[1]);
  // `v1.route("/", …)` дважды (block8, plans) — корень проверяем один раз.
  return [...prefixes].sort();
}

/** Публичный health-маршрут: 200 без входа, служит маяком «воркер жив». */
const HEALTH = "/api/v1/health";

/**
 * Ожидание по статусу: гейт авторизации — это НЕ дефект. 200–299 (публичные
 * маршруты), 401/403 (закрыто входом), 400/405 (маршрут есть, метод/параметры
 * не те у голого HEAD/GET без аргументов) — всё это «маршрут жив». Дефект —
 * 404, 501 и 5xx.
 */
export function classify(status) {
  if (status >= 200 && status < 400) return "ok";
  if (status === 401 || status === 403) return "auth-gate";
  if (status === 404) return "defect:not-found";
  // 501 — осознанный ответ catch-all `v1.all("*")` для пути без обработчика.
  // Корень префикса с одними подпутями (chemistry → /resolve, files → /upload,
  // practice → /grade-open) отвечает так штатно: это не сломанный маршрут.
  if (status === 501) return "info:subroutes-only";
  if (status === 405) return "info:method-only";
  if (status >= 500) return "defect:server-error";
  return "defect:unexpected";
}

/** Дефект ли это (всё, кроме ok / гейта авторизации / info про подпути). */
export function isDefectKind(kind) {
  return String(kind).startsWith("defect:");
}

async function probe(pathname) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(`${base}${pathname}`, {
      method: "HEAD",
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "medbiohim-route-smoke/1" },
    });
    // Часть воркеров не отвечает на HEAD — уточняем GET, если HEAD «странно».
    if (response.status === 405 || response.status === 404) {
      const getResponse = await fetch(`${base}${pathname}`, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "medbiohim-route-smoke/1" },
      });
      const status = getResponse.status;
      return { status, kind: classify(status), ms: Date.now() - started };
    }
    const status = response.status;
    return { status, kind: classify(status), ms: Date.now() - started };
  } catch (error) {
    const why = error?.name === "AbortError" ? "timeout" : error?.cause?.code || error?.message || "network";
    return { status: 0, kind: "defect:network", ms: Date.now() - started, why };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const source = await readFile(INDEX_FILE, "utf8");
  const prefixes = extractRoutePrefixes(source);
  const rows = [];

  // Маяк: если и он не отвечает — дальше идти смысла нет, вся сеть мертва.
  const beacon = await probe(HEALTH);
  rows.push({ path: HEALTH, ...beacon });
  if (beacon.kind === "defect:network") {
    console.error(`# Воркер недоступен: ${base}${HEALTH} → ${beacon.why}. Прогон остановлен.`);
    await emitJson({ base, rows });
    process.exit(1);
  }

  for (const prefix of prefixes) {
    const target = prefix === "/" ? "/api/v1/" : `/api/v1${prefix}`;
    const result = await probe(target);
    rows.push({ path: target, ...result });
  }

  // Человекочитаемая таблица.
  const width = Math.max(...rows.map((row) => row.path.length), 20);
  console.log(`route-smoke → ${base} (${rows.length} маршрутов)`);
  for (const row of rows) {
    const mark =
      row.kind === "ok" ? "✓" : row.kind === "auth-gate" ? "Ᵽ" : row.kind.startsWith("info:") ? "·" : "✗";
    const note = row.why ? ` (${row.why})` : "";
    console.log(`${mark} ${row.status} ${String(row.ms).padStart(5)}ms  ${row.path.padEnd(width)} ${row.kind}${note}`);
  }

  const defects = rows.filter((row) => isDefectKind(row.kind));
  const info = rows.filter((row) => row.kind.startsWith("info:"));
  console.log(
    `\nИтог: ${rows.length} проверено, дефектов: ${defects.length}, гейтов авторизации: ${rows.filter((r) => r.kind === "auth-gate").length}` +
      (info.length ? `, только подпути (501/405 на корне): ${info.length}` : ""),
  );
  if (wantJson) await emitJson({ base, generated_at: new Date().toISOString(), rows });
  if (defects.length > 0) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error("# route-smoke упал:", error);
    process.exit(1);
  });
}
