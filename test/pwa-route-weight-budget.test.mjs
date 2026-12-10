/**
 * Бюджет веса PWA-маршрута: сколько JS маршрут обязан скачать после `npm run build`.
 *
 * Зачем отдельно от `page-request-budget.test.mjs`: тот считает *поверхность*
 * запросов по исходникам (сколько разных групп endpoints дёргает страница), а
 * этот — *вес* собранного кода. Один тяжёлый импорт не добавляет ни одного
 * endpoint, но удваивает первый экран.
 *
 * Что меряется. Список чанков берётся из `.next/app-build-manifest.json` —
 * манифеста App Router: обязательные чанки маршрута (корневой layout + layout
 * маршрута + page). `.next/build-manifest.json` для этого не годится: в
 * проекте с одним App Router в нём лежат только legacy-страницы `/_app` и
 * `/_error`, и маршрутов там нет вовсе.
 *
 * ВАЖНО про единицы. «КБ по сети» — это сжатый размер, а не размер файлов на
 * диске (сырые чанки весят ~2.5–3× больше). Здесь берётся gzip — он у
 * Vercel/Layero верхняя граница для brotli, поэтому «gzip ≤ бюджет» строго
 * покрывает реальную передачу. Живой замер (CDP `Network.setCacheDisabled`)
 * даёт больше по двум причинам, и обе вне статики: 1) браузер ещё тянет
 * предзагрузку соседних маршрутов из меню — их в манифесте нет; 2) итог
 * включает заголовки. Поэтому бюджет здесь — про обязательный набор, а не про
 * полный сетевой тик одного захода.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NEXT_DIR = path.join(ROOT, ".next");
const APP_MANIFEST = path.join(NEXT_DIR, "app-build-manifest.json");

// Замер на проде (Network.setCacheDisabled, 10.12.2026): /tests — 43 JS-файла /
// 489 КБ по сети с предзагрузкой; обязательный набор из манифеста укладывается
// в ~24 чанка / ~232 КБ gzip. Бюджет оставлен с запасом на рост, но так, чтобы
// случайный тяжёлый импорт его пробил.
const BUDGETS = {
  "/": { maxGzipBytes: 500 * 1024, maxChunks: 65 },
  "/tests": { maxGzipBytes: 500 * 1024, maxChunks: 65 },
};

async function fileExists(file) {
  return stat(file).then(() => true, () => false);
}

/** Обязательные JS-чанки маршрута из манифеста App Router (layout + page). */
async function routeChunkFiles(manifest, route) {
  const pages = manifest.pages ?? {};
  // Корень проекта в манифесте — "/layout" и "/page", не "//page".
  const base = route === "/" ? "" : route;
  const pageKey = `${base}/page`;
  const keys = ["/layout", `${base}/layout`, pageKey];
  const present = keys.filter((key) => Array.isArray(pages[key]));
  assert.ok(present.includes(pageKey), `в манифесте нет ${pageKey} — маршрут переименован?`);
  const files = [];
  for (const key of present) {
    for (const file of pages[key]) {
      if (file.endsWith(".js") && !files.includes(file)) files.push(file);
    }
  }
  return files;
}

async function routeWeight(manifest, route) {
  const files = await routeChunkFiles(manifest, route);
  let rawBytes = 0;
  let gzipBytes = 0;
  const missing = [];
  for (const file of files) {
    const absolute = path.join(NEXT_DIR, file);
    if (!(await fileExists(absolute))) {
      missing.push(file);
      continue;
    }
    const buffer = await readFile(absolute);
    rawBytes += buffer.byteLength;
    gzipBytes += gzipSync(buffer, { level: 9 }).byteLength;
  }
  return { files, rawBytes, gzipBytes, missing };
}

// Неполная сборка (идёт `next build` или он упал) пишет обрезанный манифест:
// маршруты появляются в конце. Такой манифест не про бюджет — пропускаем, а не
// падаем красным «маршрут переименован», иначе гейт врёт во время сборки.
const MIN_ROUTES_IN_COMPLETE_MANIFEST = 20;

async function skipWithoutBuild(t) {
  if (!(await fileExists(APP_MANIFEST))) {
    t.skip("нет .next/app-build-manifest.json — сначала `npm run build`");
    return null;
  }
  const manifest = JSON.parse(await readFile(APP_MANIFEST, "utf8"));
  if (Object.keys(manifest.pages ?? {}).length < MIN_ROUTES_IN_COMPLETE_MANIFEST) {
    t.skip("манифест неполный: сборка не завершена — запустите `npm run build` до конца");
    return null;
  }
  return manifest;
}

test("список чанков маршрута не пуст и все файлы есть на диске", async (t) => {
  const manifest = await skipWithoutBuild(t);
  if (!manifest) return;
  for (const route of Object.keys(BUDGETS)) {
    const { files, missing } = await routeWeight(manifest, route);
    assert.ok(files.length > 0, `${route}: манифест вернул пустой список чанков`);
    assert.deepEqual(missing, [], `${route}: чанки из манифеста отсутствуют на диске: ${missing.join(", ")}`);
  }
});

for (const [route, budget] of Object.entries(BUDGETS)) {
  test(`${route}: JS ≤ ${Math.round(budget.maxGzipBytes / 1024)} КБ (gzip) и ≤ ${budget.maxChunks} чанков`, async (t) => {
    const manifest = await skipWithoutBuild(t);
    if (!manifest) return;
    const { files, rawBytes, gzipBytes } = await routeWeight(manifest, route);
    const kb = (bytes) => `${Math.round((bytes / 1024) * 10) / 10} КБ`;
    assert.ok(
      files.length <= budget.maxChunks,
      `${route}: ${files.length} чанков > ${budget.maxChunks}. Новый импорт на верхнем уровне утяжеляет первый экран — перенесите его в lazy/dynamic.`,
    );
    assert.ok(
      gzipBytes <= budget.maxGzipBytes,
      `${route}: JS ${kb(gzipBytes)} gzip (${kb(rawBytes)} на диске) > ${kb(budget.maxGzipBytes)}. Проверьте, не попала ли тяжёлая библиотека в общий чанк.`,
    );
  });
}
