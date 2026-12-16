#!/usr/bin/env node
/**
 * П. 32 кампании «99 задач» — покрытие препаратов снимками (только чтение).
 *
 *   node tools/ops/diagnosticum-image-coverage.mjs [--json]
 *
 * Что делает:
 *   1. читает `trainer_feed_cards` + `trainer_card_images` через PostgREST
 *      сервисным ключом из `.env.local` (никаких записей в БД);
 *   2. считает по каждому препарату (нормализованное название) карточки и
 *      разные снимки (правило — `src/shared/diagnosticum/image-coverage.ts`);
 *   3. строит черновик дополнительных снимков: карточка-канон получает снимки
 *      одноимённых карточек — галерея препарата становится шире, ничего не
 *      удаляется и не переименовывается;
 *   4. кладёт отчёт в `data/diagnosticum/image-coverage-2026-12-16.json`, а
 *      черновик SQL — в `data/diagnosticum/drafts/` (черновик НЕ применяется).
 *
 * Источник строки-кандидата повторяет то, как снимок уже отдаётся
 * карточке-владельцу:
 *   - `/library/...` (статик сайта, бонус-набор) → external_url с доменом —
 *     проверено: 200 на проде;
 *   - `/content/histology/...` (архив кафедры) → object_key `histology/...`:
 *     тот же ключ, что перебирает `/feed/:id/image` в публичном Blob-боре
 *     (см. `withHistologyPrefixes`), потому что статика этого пути сегодня
 *     отдаёт 404 (п. 6 кампании);
 *   - `https://...` как есть → external_url.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { normalizeImageKey } from "../../src/shared/diagnosticum/card-duplicates.ts";
import { buildImageCoverage } from "../../src/shared/diagnosticum/image-coverage.ts";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = new Set(process.argv.slice(2));
const REPORT_DATE = "2026-12-16";
const PUBLIC_ORIGIN = "https://medbiohim.vercel.app";
const ARCHIVE_PREFIX = "/content/histology/";

function loadEnv() {
  const file = path.join(repo, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    if (!process.env[match[1]]) process.env[match[1]] = value;
  }
}

async function fetchAll(table, select) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const token = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!base || !token) throw new Error("SUPABASE_URL / service key нет в .env.local");
  const rows = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `${base}/rest/v1/${table}?select=${encodeURIComponent(select)}&order=id.asc&limit=1000&offset=${offset}`;
    const response = await fetch(url, { headers: { apikey: token, Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`${table}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

/** Ссылка на основной снимок карточки как она лежит в preparation. */
function mainImageRef(preparation) {
  const prep = preparation || {};
  return String(prep.imageStatic || prep.imageUrl || prep.imagePath || prep.imageCleanUrl || "").trim();
}

function extraImageRefs(card) {
  const rows = Array.isArray(card.trainer_card_images) ? card.trainer_card_images : [];
  return rows.map((row) => String(row.external_url || row.object_key || "").trim()).filter(Boolean);
}

/**
 * Куда вставлять снимок: external_url или object_key. null — ссылка непонятного
 * вида, такую строку в черновик не кладём.
 */
function sourceFor(ref) {
  if (/^https?:\/\//i.test(ref)) return { column: "external_url", value: ref };
  if (ref.startsWith("/library/")) return { column: "external_url", value: `${PUBLIC_ORIGIN}${encodeURI(ref)}` };
  if (ref.startsWith(ARCHIVE_PREFIX)) {
    const relative = ref.slice(ARCHIVE_PREFIX.length).replace(/^\/+/, "");
    return { column: "object_key", value: `histology/${relative}` };
  }
  return null;
}

function sqlText(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

loadEnv();
const cards = await fetchAll(
  "trainer_feed_cards",
  "id,preparation,mode_set,is_archived,source_key,created_at,trainer_card_images(id,caption,sort_order,object_key,external_url)",
);

const preparationCards = cards.filter((card) => String(card.mode_set || "preparation") !== "electronogram");

/** Нормализованный ключ → исходная ссылка (для URL в черновике). */
const rawByKey = new Map();
for (const card of preparationCards) {
  for (const ref of [mainImageRef(card.preparation), ...extraImageRefs(card)]) {
    const key = normalizeImageKey(ref);
    if (key && !rawByKey.has(key)) rawByKey.set(key, ref);
  }
}

const shaped = preparationCards.map((card) => ({
  id: String(card.id),
  name: String(card.preparation?.name ?? ""),
  image: normalizeImageKey(mainImageRef(card.preparation)),
  extraImages: extraImageRefs(card).map(normalizeImageKey).filter(Boolean),
  createdAt: card.created_at,
}));

const coverage = buildImageCoverage(shaped);
const draftRows = coverage.preparations.flatMap((item) =>
  item.draft.map((row) => {
    const ref = rawByKey.get(row.image) || "";
    const source = sourceFor(ref);
    return {
      ...row,
      preparation_key: item.key,
      source_ref: ref,
      source_column: source?.column ?? "",
      source_value: source?.value ?? "",
    };
  }),
);
const usable = draftRows.filter((row) => row.source_column && row.source_value);
const skipped = draftRows.filter((row) => !row.source_column);

const report = {
  generated_at: new Date().toISOString(),
  source: "trainer_feed_cards + trainer_card_images (PostgREST, read-only)",
  scope: "только препараты (mode_set <> 'electronogram')",
  summary: {
    ...coverage.summary,
    cards_all: cards.length,
    electronograms: cards.length - preparationCards.length,
    draft_usable: usable.length,
    draft_skipped: skipped.length,
  },
  top: coverage.preparations
    .slice()
    .sort((a, b) => b.cardIds.length - a.cardIds.length)
    .slice(0, 15)
    .map((item) => ({
      key: item.key,
      name: item.name,
      cards: item.cardIds.length,
      images: item.images.length,
      draft_rows: item.draft.length,
      canonical_id: item.canonicalId,
    })),
  draft_rows: draftRows.length,
  extra_images: draftRows.map((row) => ({
    card_id: row.card_id,
    preparation_key: row.preparation_key,
    caption: row.caption,
    sort_order: row.sort_order,
    from_card_id: row.from_card_id,
    image_key: row.image,
    source_column: row.source_column,
    source_value: row.source_value,
  })),
};

fs.mkdirSync(path.join(repo, "data/diagnosticum/drafts"), { recursive: true });
fs.writeFileSync(
  path.join(repo, `data/diagnosticum/image-coverage-${REPORT_DATE}.json`),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);

console.log(`Карточек всего: ${cards.length}, из них препаратов: ${shaped.length} (электронограмм ${cards.length - shaped.length})`);
console.log(`Названий препаратов: ${coverage.summary.preparations}, разных снимков по группам: ${coverage.summary.distinctImages}`);
console.log(`Карточек с доп. снимками: ${coverage.summary.cardsWithExtra}; без доп. снимков: ${coverage.summary.singleImageCards}`);
console.log(
  `Групп, где канону есть что добавить: ${coverage.summary.groupsWithDraft}; строк-кандидатов: ${coverage.summary.draftRows} (с готовым источником ${usable.length}, без источника ${skipped.length})`,
);
console.log("\nТоп препаратов по числу карточек:");
for (const item of report.top) {
  console.log(`  ${String(item.cards).padStart(2)} карт. / ${String(item.images).padStart(2)} снимк. (+${item.draft_rows})  ${item.name}  → канон ${item.canonical_id}`);
}

// ---------------------------------------------------------------- черновик SQL
const externalRows = usable.filter((row) => row.source_column === "external_url");
const objectRows = usable.filter((row) => row.source_column === "object_key");
const sqlLines = [
  `-- ЧЕРНОВИК (п. 32 «Увеличить количество разных изображений каждого препарата»).`,
  `-- НЕ ПРИМЕНЯТЬ без явного разрешения!`,
  `-- Источник: tools/ops/diagnosticum-image-coverage.mjs, прод-база на ${REPORT_DATE}.`,
  `-- Что делает: карточке-канону препарата добавляются снимки одноимённых карточек`,
  `-- (другие кадры того же препарата). Это новые строки trainer_card_images;`,
  `-- основные снимки карточек и вопросы не меняются.`,
  `-- Повторный запуск безопасен: вставка идёт только при отсутствии такого источника у карточки.`,
  `--`,
  `-- ВНИМАНИЕ: object_key-строки (архив кафедры) отдаются тем же путём, что и основной`,
  `-- снимок карточки; пока п. 6 кампании (404 на части снимков) не закрыт, часть из них`,
  `-- может не открыться. external_url-строки (бонус-набор /library/...) проверены: 200.`,
  ``,
  `begin;`,
  ``,
];

if (externalRows.length) {
  sqlLines.push(
    `-- 1. Статик сайта и готовые https-ссылки: ${externalRows.length} строк.`,
    `insert into public.trainer_card_images (card_id, external_url, caption, sort_order, hotspots)`,
    `select v.card_id, v.external_url, v.caption, v.sort_order, '[]'::jsonb`,
    `  from (values`,
    ...externalRows.map(
      (row, index) =>
        `   (${sqlText(row.card_id)}, ${sqlText(row.source_value)}, ${sqlText(row.caption)}, ${row.sort_order})${index === externalRows.length - 1 ? "" : ","}`,
    ),
    `  ) as v(card_id, external_url, caption, sort_order)`,
    ` where not exists (`,
    `   select 1 from public.trainer_card_images i`,
    `    where i.card_id = v.card_id and i.external_url = v.external_url`,
    ` )`,
    `   and (select count(*) from public.trainer_card_images i where i.card_id = v.card_id) < 8;`,
    ``,
  );
}
if (objectRows.length) {
  sqlLines.push(
    `-- 2. Архив кафедры: ключи хранилища histology/... — ${objectRows.length} строк.`,
    `insert into public.trainer_card_images (card_id, object_key, caption, sort_order, hotspots)`,
    `select v.card_id, v.object_key, v.caption, v.sort_order, '[]'::jsonb`,
    `  from (values`,
    ...objectRows.map(
      (row, index) =>
        `   (${sqlText(row.card_id)}, ${sqlText(row.source_value)}, ${sqlText(row.caption)}, ${row.sort_order})${index === objectRows.length - 1 ? "" : ","}`,
    ),
    `  ) as v(card_id, object_key, caption, sort_order)`,
    ` where not exists (`,
    `   select 1 from public.trainer_card_images i`,
    `    where i.card_id = v.card_id and i.object_key = v.object_key`,
    ` )`,
    `   and (select count(*) from public.trainer_card_images i where i.card_id = v.card_id) < 8;`,
    ``,
  );
}
sqlLines.push(
  `-- Проверка после применения: trainer_card_images выросло на ${usable.length} или меньше`,
  `-- (если у карточки уже был этот снимок или она упёрлась в лимит 8).`,
  `-- select count(*) from public.trainer_card_images;`,
  `-- Откат: удалить строки, добавленные этим файлом (card_id + источник совпадают с values выше).`,
  ``,
  `commit;`,
);
fs.writeFileSync(
  path.join(repo, "data/diagnosticum/drafts/20261216_diagnosticum_extra_images.draft.sql"),
  `${sqlLines.join("\n")}\n`,
  "utf8",
);
console.log(`\nЧерновик SQL: data/diagnosticum/drafts/20261216_diagnosticum_extra_images.draft.sql (не применён)`);
if (args.has("--json")) console.log(JSON.stringify(report.summary, null, 2));
