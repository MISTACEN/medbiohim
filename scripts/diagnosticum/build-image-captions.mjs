#!/usr/bin/env node
/**
 * Ф3-02: собрать подписи к снимкам препаратов из учебного архива.
 *
 * Источник — кафедральный архив `01_Гистология/Фотографии препаратов`: имя файла
 * содержит препарат, увеличение и иногда окраску. Скрипт ничего не выдумывает:
 * название берётся из имени файла, окраска без обозначения — из методички
 * (`src/data/histology-preparations.json`), сомнительные имена помечаются
 * `needs_review` с причинами.
 *
 * Что пишет (всё в репозитории, БД не трогается):
 *   data/diagnosticum/image-captions.json            — фикстура (idempotent upsert)
 *   database/migrations/20261206_diagnosticum_image_captions.sql — те же данные SQL-ом
 *
 * Запись в БД — отдельное решение: миграция только ставит подпись, если её ещё
 * нет, и ничего не удаляет.
 *
 *   node scripts/diagnosticum/build-image-captions.mjs --archive "C:/Users/.../01_Гистология"
 *   node scripts/diagnosticum/build-image-captions.mjs --archive ... --check   # только отчёт
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import {
  buildCaption,
  captionUpdateSql,
  guideForPhoto,
  looksTruncated,
  parsePhotoName,
  withGuideStain,
} from "../../src/shared/diagnosticum/image-caption.ts";

const PHOTO_DIRS = ["цитология-эмбриология", "частная", "стоматологическая"];
const IMAGE_EXT = /\.(jpe?g|png|webp|tiff?)$/iu;
const FIXTURE = "data/diagnosticum/image-captions.json";
const MIGRATION = "database/migrations/20261206_diagnosticum_image_captions.sql";
const checkOnly = process.argv.includes("--check");

const archiveArg = process.argv.find((value) => value.startsWith("--archive="));
const archive = archiveArg
  ? archiveArg.slice("--archive=".length)
  : process.env.MBH_HISTOLOGY_ARCHIVE || "C:/Users/MISTACEN/Desktop/вуз/01_Гистология";

function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries.sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (IMAGE_EXT.test(entry)) out.push(full);
  }
  return out;
}

const photosRoot = join(archive, "Фотографии препаратов");
// Сид кафедры: `id` — ключ препарата, `name`/`stain`/`structures` — то, что
// можно взять без домыслов. Приводим `id` к `key`, чтобы работали алиасы.
const guideSeed = JSON.parse(readFileSync("src/data/histology-preparations.json", "utf8"));
const guides = (Array.isArray(guideSeed) ? guideSeed : guideSeed.items).map((guide) => ({
  ...guide,
  key: guide.key ?? guide.id,
}));
const files = [];
for (const folder of PHOTO_DIRS) files.push(...walk(join(photosRoot, folder)));
if (!files.length) {
  console.error(`В архиве нет снимков препаратов: ${photosRoot}`);
  process.exit(1);
}

const photos = [];
for (const full of files) {
  const fileName = basename(full);
  const folder = relative(photosRoot, full).split(/[\\/]/)[0];
  const parsed = parsePhotoName(fileName, folder);
  const guide = guideForPhoto(parsed, guides);
  const photo = withGuideStain({ ...parsed, caption: buildCaption(parsed) }, guide);
  photos.push({ ...photo, guideKey: guide?.key ?? guide?.id ?? null, hotspottable: null });
}

// Обрезанные в самом архиве имена («…мозговое в», «…желу») не выдаём за
// проверенные: подпись дословная, статус — «требует сверки».
const corpus = photos.map((photo) => photo.name);
for (const photo of photos) {
  if (!looksTruncated(photo, corpus)) continue;
  photo.status = "needs_review";
  if (!photo.reasons.includes("имя файла обрезано")) photo.reasons.push("имя файла обрезано");
}

// Где указатели возможны: у препарата есть методичка с названными структурами.
// Координаты не выдумываются — в фикстуре только отметка «разметка возможна».
const guidesByKey = new Map(guides.map((guide) => [guide.key, guide]));
for (const photo of photos) {
  const guide = photo.guideKey ? guidesByKey.get(photo.guideKey) : null;
  const structures = Array.isArray(guide?.structures) ? guide.structures : [];
  photo.hotspottable = structures.length
    ? { structures: structures.length, note: "структуры названы в методичке, координаты не размечены" }
    : null;
}

const verified = photos.filter((photo) => photo.status === "verified");
const needsReview = photos.filter((photo) => photo.status === "needs_review");
const withStain = photos.filter((photo) => photo.stain);
const withMagnification = photos.filter((photo) => photo.magnification);
const hotspotCandidates = photos.filter((photo) => photo.hotspottable);

const fixture = {
  task: "Ф3-02",
  generated_at: new Date().toISOString(),
  source: {
    archive: "01_Гистология/Фотографии препаратов",
    folders: PHOTO_DIRS,
    // Окраска без обозначения в имени берётся отсюда, а не из догадки.
    guides: "src/data/histology-preparations.json",
  },
  counts: {
    photos: photos.length,
    verified: verified.length,
    needs_review: needsReview.length,
    with_stain: withStain.length,
    with_magnification: withMagnification.length,
    hotspottable: hotspotCandidates.length,
  },
  photos: photos.map((photo) => ({
    file: photo.file,
    folder: photo.folder,
    name: photo.name,
    caption: photo.caption,
    magnification: photo.magnification,
    stain: photo.stain,
    source_path: photo.sourcePath,
    status: photo.status,
    reasons: photo.reasons,
    guide_key: photo.guideKey,
    hotspottable: photo.hotspottable,
  })),
};

const lines = [
  "-- Ф3-02: подписи к снимкам препаратов из учебного архива.",
  "--",
  "-- Сгенерировано: node scripts/diagnosticum/build-image-captions.mjs",
  `-- Источник: ${fixture.source.archive} (${photos.length} снимков), методички — ${fixture.source.guides}.`,
  "--",
  "-- Миграция аддитивная и идемпотентная: подпись ставится только туда, где её",
  "-- ещё нет (`imageCaption` пуст), ручная правка не перетирается, ничего не",
  "-- удаляется. Совпадение — по `preparation->>'imagePath'` (полный путь или",
  "-- хвост вида «папка/файл»); `right(...)` вместо LIKE, потому что в именах",
  "-- файлов есть `_` и `%`, а LIKE считал бы их шаблоном.",
  "--",
  `-- Снимков: ${photos.length}; проверенных имён: ${verified.length};`,
  `-- требуют сверки: ${needsReview.length}; с окраской: ${withStain.length};`,
  `-- с увеличением: ${withMagnification.length}.`,
  "--",
  "-- \u00abТребуют сверки\u00bb — имена файлов с сокращениями, склейками, обрезанным",
  "-- хвостом или копией: подпись повторяет имя файла дословно и не считается",
  "-- эталоном. Список — в docs/DIAGNOSTICUM-CAPTIONS-2026-12-06.md.",
  "BEGIN;",
  "",
];
for (const photo of photos) lines.push(captionUpdateSql(photo), "");
lines.push("COMMIT;", "");

const report = [
  `снимков: ${photos.length}`,
  `проверенных: ${verified.length}`,
  `требуют сверки: ${needsReview.length}`,
  `с окраской: ${withStain.length}`,
  `с увеличением: ${withMagnification.length}`,
  `методичка с структурами (разметка возможна): ${hotspotCandidates.length}`,
  `без методички: ${photos.filter((photo) => !photo.guideKey).length}`,
].join("\n");

if (checkOnly) {
  console.log(report);
  console.log("\nПримеры подписей:");
  for (const photo of photos.slice(0, 12)) console.log(`  ${photo.caption}`);
  process.exit(0);
}

mkdirSync(dirname(FIXTURE), { recursive: true });
writeFileSync(FIXTURE, JSON.stringify(fixture, null, 2) + "\n", "utf8");
writeFileSync(MIGRATION, lines.join("\n"), "utf8");
console.log(report);
console.log(`\nфикстура: ${FIXTURE}\nмиграция: ${MIGRATION}`);
