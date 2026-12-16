/**
 * У-028 — опись недостающих файлов гистологии: атласные иллюстрации и электронограммы.
 * Скрипт-отчёт: чтение public/ и data/ + SELECT из прод-БД (через .env.local).
 * Ничего не пишет в БД и не качает файлы из сети.
 *
 * Запуск из корня репо:
 *   node tools/ops/histology-atlas-gaps.mjs
 *   node tools/ops/histology-atlas-gaps.mjs --json tools/ops/out/histology-atlas-gaps.json
 */
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { connectDb, norm, parseArgs, ROOT } from "./lib/db.mjs";

const args = parseArgs();
const LECTURES = path.join(ROOT, "public/content/lectures/histology");
const ATLAS_DIR = path.join(ROOT, "public/library/lectures/gistologiya/atlas");
const EM_DIR = path.join(ROOT, "public/library/lectures/gistologiya/elektronogrammy");
const IMG_FENCE = /```image\s*\n([\s\S]*?)\n```/g;

async function listFiles(dir) {
  try {
    return (await readdir(dir)).filter((name) => !name.startsWith("."));
  } catch {
    return [];
  }
}

async function main() {
  const files = (await listFiles(LECTURES)).filter((name) => name.endsWith(".md")).sort();
  const atlasFiles = await listFiles(ATLAS_DIR);
  const emFiles = await listFiles(EM_DIR);

  const atlasRefs = new Set();
  const emRefs = new Set();
  const brokenLocal = [];
  const lectures = [];
  for (const name of files) {
    const text = await readFile(path.join(LECTURES, name), "utf8");
    let atlasCount = 0;
    let emCount = 0;
    let trainerCount = 0;
    for (const match of text.matchAll(IMG_FENCE)) {
      let data;
      try {
        data = JSON.parse(match[1]);
      } catch {
        brokenLocal.push({ lecture: name, url: "(bad json)" });
        continue;
      }
      const url = String(data.url || "");
      if (!url) {
        trainerCount += 1;
        continue;
      }
      if (url.startsWith("http")) continue;
      const localPath = path.join(ROOT, "public", url.replace(/^\//, ""));
      const exists = await stat(localPath).then(() => true).catch(() => false);
      if (!exists) brokenLocal.push({ lecture: name, url });
      if (url.includes("/gistologiya/atlas/")) {
        atlasCount += 1;
        atlasRefs.add(path.basename(url));
      } else if (url.includes("/gistologiya/elektronogrammy/")) {
        emCount += 1;
        emRefs.add(path.basename(url));
      }
    }
    const atlasPages = [...text.matchAll(/Атлас,\s*с\.\s*(\d+)/g)].map((m) => Number(m[1])).filter(Boolean);
    lectures.push({ lecture: name, atlasImages: atlasCount, emImages: emCount, trainerImages: trainerCount, atlasPages });
  }

  const emManifest = JSON.parse(await readFile(path.join(ROOT, "data/em-captions-2026-11.json"), "utf8"));
  const emExpected = (emManifest.files ?? []).map((entry) => ({ file: entry.file, title: entry.title }));
  const emExpectedByKey = new Map(emExpected.map((entry) => [norm(entry.title), entry]));

  const client = await connectDb();
  try {
    const emCards = (
      await client.query(
        `select id, source_key, preparation,
                jsonb_array_length(coalesce(preparation->'captions', '[]'::jsonb)) as captions,
                coalesce(preparation->>'imageCleanUrl', '') as clean_url
           from trainer_feed_cards
          where subject_slug = 'histology' and mode_set = 'electronogram'
          order by source_key`,
      )
    ).rows;
    const prepCardsNoImage = (
      await client.query(
        `select count(*)::int as n
           from trainer_feed_cards
          where subject_slug = 'histology' and mode_set <> 'electronogram'
            and coalesce(preparation->>'imageUrl', '') = ''
            and coalesce(preparation->>'imageStatic', '') = ''
            and coalesce(preparation->>'imagePath', '') = ''`,
      )
    ).rows[0].n;
    const emAssets = (
      await client.query(
        `select count(*)::int as n from histology_assets where kind = 'electronogram'`,
      )
    ).rows[0].n;

    const emCardNames = emCards.map((card) => ({ card, key: norm(card.preparation?.name), bkey: norm(card.preparation?.name).replace(/\s*\([^)]*\)\s*$/, "") }));
    const matchEm = (title) => {
      const key = norm(title);
      const bkey = key.replace(/\s*\([^)]*\)\s*$/, "");
      const exact = emCardNames.find((entry) => entry.key === key || entry.bkey === bkey);
      if (exact) return exact.card;
      const loose = emCardNames.find((entry) => entry.bkey.includes(bkey) || bkey.includes(entry.bkey));
      return loose ? loose.card : null;
    };
    const emExpectedMissingInDb = emExpected
      .map((entry) => ({ ...entry, card: matchEm(entry.title) }))
      .filter((entry) => !entry.card)
      .map(({ file, title }) => ({ file, title }));
    const matchedIds = new Set(emExpected.map((entry) => matchEm(entry.title)?.id).filter(Boolean));
    const emDbNotInExpected = emCards.filter((card) => !matchedIds.has(card.id));

    const report = {
      generatedAt: new Date().toISOString(),
      atlas: {
        files: atlasFiles.length,
        referenced: atlasRefs.size,
        unreferenced: atlasFiles.filter((name) => !atlasRefs.has(name)),
        missingFiles: [...atlasRefs].filter((name) => !atlasFiles.includes(name)),
        lecturesWithoutAtlasImages: lectures.filter((l) => l.atlasImages === 0).map((l) => l.lecture),
        lecturesWithAtlas: lectures.filter((l) => l.atlasImages > 0).map((l) => ({ lecture: l.lecture, n: l.atlasImages })),
        pagesCovered: [...new Set(lectures.flatMap((l) => l.atlasPages))].sort((a, b) => a - b).length,
      },
      electronograms: {
        expectedFromDepartment: emExpected.length,
        filesInPublicFolder: emFiles.length,
        dbCards: emCards.length,
        dbAssets: emAssets,
        expectedMissingInDb: emExpectedMissingInDb,
        dbCardsNotInExpected: emDbNotInExpected.map((card) => ({ source_key: card.source_key, name: card.preparation?.name })),
        cardsWithoutCleanUrl: emCards.filter((card) => !card.clean_url).map((card) => card.preparation?.name),
        cardsWithoutCaptions: emCards.filter((card) => card.captions === 0).map((card) => ({ source_key: card.source_key, name: card.preparation?.name })),
        filesUnreferencedInLectures: emFiles.filter((name) => !emRefs.has(name)),
      },
      lectures,
      brokenLocalLinks: brokenLocal,
      prepCardsNoImage,
    };

    const lines = [];
    lines.push("ГИСТОЛОГИЯ — опись недостающего: атлас и электронограммы");
    lines.push(`Атлас: файлов ${report.atlas.files}, ссылок из лекций на ${report.atlas.referenced}, битых ссылок ${brokenLocal.length}, неиспользуемых файлов ${report.atlas.unreferenced.length}`);
    lines.push(`  Лекции без атласных картинок (${report.atlas.lecturesWithoutAtlasImages.length}): ${report.atlas.lecturesWithoutAtlasImages.join(", ") || "—"}`);
    if (report.atlas.missingFiles.length) lines.push(`  Ссылки на отсутствующие файлы: ${report.atlas.missingFiles.join(", ")}`);
    lines.push(`Электронограммы: по списку кафедры ${report.electronograms.expectedFromDepartment}, файлов в public ${report.electronograms.filesInPublicFolder}, карточек в БД ${report.electronograms.dbCards}, assets ${report.electronograms.dbAssets}`);
    lines.push(`  из списка кафедры нет в БД: ${emExpectedMissingInDb.length}; в БД сверх списка: ${emDbNotInExpected.length}; без clean-URL: ${report.electronograms.cardsWithoutCleanUrl.length}; без подписей: ${report.electronograms.cardsWithoutCaptions.length}; файлов, не упомянутых в лекциях: ${report.electronograms.filesUnreferencedInLectures.length}`);
    lines.push(`Карточек препаратов без картинки: ${prepCardsNoImage}`);
    const text = lines.join("\n");
    console.log(text);
    if (args.json) {
      await mkdir(path.dirname(path.join(ROOT, args.json)), { recursive: true });
      await writeFile(path.join(ROOT, args.json), JSON.stringify(report, null, 2), "utf8");
      console.log(`\nJSON: ${args.json}`);
    }
  } finally {
    await client.end();
  }
}

await main();
