/**
 * У-027 — опись данных препаратов гистологии: что есть и чего нет.
 * Скрипт-отчёт: чтение JSON репо + SELECT из прод-БД (через .env.local).
 * Ничего не пишет в БД.
 *
 * Запуск из корня репо:
 *   node tools/ops/histology-preparations-inventory.mjs
 *   node tools/ops/histology-preparations-inventory.mjs --json tools/ops/out/histology-preparations-inventory.json
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { connectDb, parseArgs, ROOT } from "./lib/db.mjs";

const args = parseArgs();
const readJson = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), "utf8"));
const hasImage = (card) =>
  Boolean(
    String(card?.preparation?.imagePath || "").trim() ||
      String(card?.preparation?.imageUrl || "").trim() ||
      String(card?.preparation?.imageStatic || "").trim(),
  );

async function main() {
  const { MIN_MATCH_LENGTH, preparationContains, preparationKey, preparationNames } = await import(
    pathToFileURL(path.join(ROOT, "src/shared/histology/preparation-match.ts")).href
  );

  const dataFile = await readJson("src/data/histology-preparations.json");
  const client = await connectDb();
  try {
    const sets = (await client.query(`select id, title, items from diagnosticum_sets order by id`)).rows;
    const guides = (await client.query(`select key, name, array_length(structures, 1) as structures from preparation_guides`)).rows;
    const cards = (
      await client.query(
        `select id, source_key, mode_set, preparation, hotspots,
                jsonb_array_length(coalesce(hotspots, '[]'::jsonb)) as hotspots_count
           from trainer_feed_cards
          where subject_slug = 'histology'
          order by source_key`,
      )
    ).rows;
    const cardImages = (await client.query(`select card_id, caption from trainer_card_images`)).rows;
    const atlasPrep = (
      await client.query(
        `select count(*)::int as total,
                count(distinct title)::int as distinct_titles,
                count(*) filter (where nullif(btrim(media_url), '') is null)::int as no_media_url,
                count(*) filter (where not is_published)::int as unpublished
           from histology_preparations`,
      )
    ).rows[0];
    const assets = (
      await client.query(`select kind, count(*)::int as n from histology_assets group by 1 order by 2 desc`)
    ).rows;

    const guideByKey = new Map(guides.map((g) => [g.key, g]));
    const prepCards = cards.filter((card) => card.mode_set !== "electronogram");
    const emCards = cards.filter((card) => card.mode_set === "electronogram");
    const imageCards = prepCards.filter(hasImage);

    const pickCard = (guide) => {
      const names = preparationNames(guide);
      const exact = imageCards.find((card) => names.includes(preparationKey(card?.preparation?.name)));
      if (exact) return { card: exact, how: "exact" };
      const usable = names.filter((name) => name.length >= MIN_MATCH_LENGTH);
      if (!usable.length) return { card: null, how: "" };
      const contains = imageCards.find((card) =>
        usable.some((name) => preparationContains(name, card?.preparation?.name)),
      );
      return contains ? { card: contains, how: "contains" } : { card: null, how: "" };
    };

    const first = sets.find((s) => s.id === "first");
    const items = (first?.items ?? []).map((item) => {
      const guide = guideByKey.get(item.key) ?? null;
      const data = dataFile.find((entry) => entry.id === item.key) ?? null;
      const { card, how } = guide ? pickCard(guide) : { card: null, how: "" };
      const extraImages = card ? cardImages.filter((img) => img.card_id === card.id) : [];
      return {
        key: item.key,
        exam: item.exam,
        name: guide?.name ?? data?.name ?? null,
        dataFile: Boolean(data),
        guide: Boolean(guide),
        guideStructures: guide?.structures ?? 0,
        card: card ? { id: card.id, source_key: card.source_key, how, name: card.preparation?.name ?? null } : null,
        image: Boolean(card && hasImage(card)),
        captions: card && Array.isArray(card.preparation?.captions) ? card.preparation.captions.length : 0,
        hotspots: card ? card.hotspots_count : 0,
        extraImages: extraImages.length,
        gaps: [
          !data && "нет записи в src/data/histology-preparations.json",
          !guide && "нет методички preparation_guides",
          !card && "нет карточки с картинкой в trainer_feed_cards",
          card && !hasImage(card) && "карточка без изображения",
          card && card.hotspots_count === 0 && "0 hotspots",
          card && extraImages.length === 0 && "нет доп. снимков (trainer_card_images)",
        ].filter(Boolean),
      };
    });

    const second = sets.find((s) => s.id === "second");
    const summary = {
      dataFile: dataFile.length,
      diagnosticumFirst: first?.items?.length ?? 0,
      diagnosticumSecond: second?.items?.length ?? 0,
      guides: guides.length,
      cards: cards.length,
      prepCards: prepCards.length,
      prepCardsWithImage: imageCards.length,
      emCards: emCards.length,
      hotspotsTotal: cards.reduce((sum, card) => sum + card.hotspots_count, 0),
      cardImages: cardImages.length,
      atlasPreparations: atlasPrep,
      assets,
    };

    const gapCounts = items.reduce((acc, item) => {
      for (const gap of item.gaps) acc[gap] = (acc[gap] || 0) + 1;
      return acc;
    }, {});

    const report = { generatedAt: new Date().toISOString(), summary, gapCounts, items };
    const lines = [];
    lines.push("ГИСТОЛОГИЯ — данные препаратов первой диагностики (опись)");
    lines.push(JSON.stringify(summary));
    lines.push(`Позиций в наборе first: ${summary.diagnosticumFirst}; из них: методичка ${items.filter((i) => i.guide).length}, запись в data-файле ${items.filter((i) => i.dataFile).length}, карточка с картинкой ${items.filter((i) => i.card).length}, hotspots>0 ${items.filter((i) => i.hotspots > 0).length}, доп. снимки ${items.filter((i) => i.extraImages > 0).length}`);
    lines.push("");
    lines.push("Чего нет (по позициям):");
    for (const item of items) lines.push(`  ${String(item.exam).padStart(2)}. ${item.key.padEnd(34)} ${item.name ?? "—"} → ${item.gaps.join("; ") || "ок"}`);
    lines.push("");
    lines.push("Сводка пробелов: " + JSON.stringify(gapCounts));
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
