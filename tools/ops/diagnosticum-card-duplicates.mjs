#!/usr/bin/env node
/**
 * П. 33 кампании «99 задач» — аудит дублей карточек препаратов (только чтение).
 *
 *   node tools/ops/diagnosticum-card-duplicates.mjs [--json] [--sql]
 *
 * Что делает:
 *   1. читает `trainer_feed_cards` + `trainer_card_images` через PostgREST
 *      сервисным ключом из `.env.local` (никаких записей в БД);
 *   2. ищет группы карточек с одним и тем же файлом снимка (правило —
 *      `src/shared/diagnosticum/card-duplicates.ts`, оно же проверено тестами);
 *   3. ищет дополнительные снимки, повторяющие основной (карточка показывает
 *      один кадр дважды);
 *   4. отдельно печатает группы с одинаковым вопросом и разными снимками —
 *      это не дубли снимка, но их полезно видеть;
 *   5. кладёт отчёт в `data/diagnosticum/card-duplicates-2026-12-16.json` и
 *      черновик SQL в `data/diagnosticum/drafts/` (черновик НЕ применяется).
 *
 * Код выхода 1 — если найдены дубли снимков или само-дубли; 0 — чисто.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  findDuplicateCards,
  findSameQuestionGroups,
  normalizeImageKey,
  shortImageKey,
} from "../../src/shared/diagnosticum/card-duplicates.ts";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = new Set(process.argv.slice(2));
const REPORT_DATE = "2026-12-16";
const PUBLIC_ORIGIN = "https://medbiohim.vercel.app";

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
  const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) throw new Error("SUPABASE_URL / service key нет в .env.local");
  const rows = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `${base}/rest/v1/${table}?select=${encodeURIComponent(select)}&order=id.asc&limit=1000&offset=${offset}`;
    const response = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (!response.ok) throw new Error(`${table}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

function mainImageKey(preparation) {
  const prep = preparation || {};
  return normalizeImageKey(prep.imageStatic || prep.imageUrl || prep.imagePath || prep.imageCleanUrl || "");
}

function extraRows(card) {
  return Array.isArray(card.trainer_card_images) ? card.trainer_card_images : [];
}

function extraImageKey(row) {
  return normalizeImageKey(row.external_url || row.object_key || "");
}

function sqlText(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

loadEnv();
const cards = await fetchAll(
  "trainer_feed_cards",
  "id,preparation,mode_set,is_archived,is_published,source_key,question,created_at,trainer_card_images(id,caption,sort_order,object_key,external_url)",
);

const shaped = cards.map((card) => ({
  id: String(card.id),
  name: String(card.preparation?.name ?? ""),
  image: mainImageKey(card.preparation),
  extraImages: extraRows(card).map(extraImageKey),
  question: card.question,
  createdAt: card.created_at,
}));

const duplicateGroups = findDuplicateCards(shaped);
const sameQuestionGroups = findSameQuestionGroups(shaped);

/** Строки trainer_card_images, повторяющие основной снимок своей карточки. */
const selfDuplicates = [];
const duplicateImageRowIds = [];
for (const card of cards) {
  const main = mainImageKey(card.preparation);
  if (!main) continue;
  for (const row of extraRows(card)) {
    if (extraImageKey(row) === main) {
      selfDuplicates.push({
        card_id: String(card.id),
        card_name: String(card.preparation?.name ?? ""),
        image_row_id: String(row.id),
        image: main,
        caption: String(row.caption ?? ""),
      });
      duplicateImageRowIds.push(String(row.id));
    }
  }
}

const cardsById = new Map(cards.map((card) => [String(card.id), card]));
const report = {
  generated_at: new Date().toISOString(),
  source: "trainer_feed_cards + trainer_card_images (PostgREST, read-only)",
  totals: {
    cards: cards.length,
    archived: cards.filter((card) => card.is_archived === true).length,
    extra_image_rows: cards.reduce((sum, card) => sum + extraRows(card).length, 0),
  },
  duplicate_image_groups: duplicateGroups.map((group) => ({
    image: group.image,
    short_image: shortImageKey(group.image),
    canonical_id: group.canonicalId,
    canonical_name: String(cardsById.get(group.canonicalId)?.preparation?.name ?? ""),
    duplicate_ids: group.duplicateIds,
    duplicate_names: group.duplicateIds.map((id) => String(cardsById.get(id)?.preparation?.name ?? "")),
  })),
  self_duplicate_image_rows: selfDuplicates,
  same_question_groups: sameQuestionGroups.map((group) => ({
    card_ids: group.cardIds,
    names: group.cardIds.map((id) => String(cardsById.get(id)?.preparation?.name ?? "")),
    images: group.images.map(shortImageKey),
    same_image: group.sameImage,
  })),
};

fs.mkdirSync(path.join(repo, "data/diagnosticum/drafts"), { recursive: true });
fs.writeFileSync(
  path.join(repo, `data/diagnosticum/card-duplicates-${REPORT_DATE}.json`),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);

// ---------------------------------------------------------------- отчёт в терминал
console.log(`Карточек: ${report.totals.cards} (архивных ${report.totals.archived}), строк доп. снимков: ${report.totals.extra_image_rows}`);
console.log(`\nГрупп дублей снимка: ${duplicateGroups.length}`);
for (const group of report.duplicate_image_groups) {
  console.log(`  ${group.short_image}`);
  console.log(`    канон: ${group.canonical_id} «${group.canonical_name}»`);
  for (const id of group.duplicate_ids) {
    console.log(`    дубль: ${id} «${cardsById.get(id)?.preparation?.name ?? ""}»`);
  }
}
console.log(`\nДоп. снимков-дублей основного кадра: ${selfDuplicates.length}`);
for (const row of selfDuplicates) console.log(`  ${row.card_id} ${row.image_row_id} ${shortImageKey(row.image)}`);
console.log(`\nОдинаковый вопрос с разными снимками: ${sameQuestionGroups.length} групп`);
for (const group of report.same_question_groups) {
  console.log(`  ${group.card_ids.join(", ")} → ${group.names.join(" | ")} · снимки: ${group.images.join(", ")} · один снимок: ${group.same_image ? "да" : "нет"}`);
}

// ---------------------------------------------------------------- черновик SQL
const archiveIds = [...new Set(duplicateGroups.flatMap((group) => group.duplicateIds))];
const sqlLines = [
  `-- ЧЕРНОВИК (п. 33 «Устранить дубли карточек»). НЕ ПРИМЕНЯТЬ без явного разрешения!`,
  `-- Источник: tools/ops/diagnosticum-card-duplicates.mjs, прод-база на ${REPORT_DATE}.`,
  `-- Что делает: снимает с публикации карточки-дубли (тот же файл снимка, что у канона)`,
  `-- и удаляет строки trainer_card_images, повторяющие основной снимок своей карточки.`,
  `-- Ничего не удаляется из карточек: дубль уходит в архив, история попыток цела.`,
  `-- Канон выбран правилом pickCanonical: обычная карточка важнее feed-admin-*, затем ранняя.`,
  ``,
  `begin;`,
  ``,
  `-- 1. Карточки-дубли → архив (снимаем с публикации, не удаляем).`,
  `update public.trainer_feed_cards`,
  `   set is_archived = true, is_published = false, archived_at = now(), updated_at = now()`,
  ` where id in (`,
  ...archiveIds.map((id, index) => `   ${sqlText(id)}${index === archiveIds.length - 1 ? "" : ","}`),
  ` )`,
  `   and is_archived = false;`,
  ``,
  `-- 2. Строки доп. снимков, которые дублируют основной кадр своей же карточки.`,
  `delete from public.trainer_card_images`,
  ` where id in (`,
  ...duplicateImageRowIds.map((id, index) => `   ${sqlText(id)}::uuid${index === duplicateImageRowIds.length - 1 ? "" : ","}`),
  ` );`,
  ``,
  `-- 3. Проверка после применения: 0 строк в выборках ниже.`,
  `-- select card_id, id from public.trainer_card_images i`,
  `--  where card_id in (${archiveIds.map((id) => sqlText(id)).join(", ")});`,
  `-- select id from public.trainer_feed_cards where is_archived and id in (${archiveIds.map((id) => sqlText(id)).join(", ")});`,
  ``,
  `commit;`,
  ``,
  `-- Откат: update public.trainer_feed_cards set is_archived = false, is_published = true,`,
  `--   archived_at = null where id in (${archiveIds.map((id) => sqlText(id)).join(", ")});`,
  `-- Удалённые строки trainer_card_images восстанавливаются из JSON-отчёта`,
  `--   data/diagnosticum/card-duplicates-${REPORT_DATE}.json (image_row_id, card_id).`,
];

fs.writeFileSync(
  path.join(repo, "data/diagnosticum/drafts/20261216_diagnosticum_card_duplicates.draft.sql"),
  `${sqlLines.join("\n")}\n`,
  "utf8",
);
console.log(`\nЧерновик SQL: data/diagnosticum/drafts/20261216_diagnosticum_card_duplicates.draft.sql (не применён)`);

if (args.has("--json")) console.log(JSON.stringify(report, null, 2));
process.exitCode = duplicateGroups.length || selfDuplicates.length ? 1 : 0;
