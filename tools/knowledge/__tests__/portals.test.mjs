/**
 * Портал: вопросы с ответами, шпаргалка, билеты и HTML-конспекты попадают в
 * индекс как знание, а не как «не markdown — пропускаем».
 *
 * Главная проверка — эталон для тьютора: студент ищет по формулировке вопроса
 * и рядом с вопросом лежит верный ответ.
 */
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildIndex } from "../build_index.mjs";
import { PORTALS_DIR } from "../lib/portals.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const { files, manifest, sources } = buildIndex();

const allChunks = () => {
  const out = [];
  for (const [rel, text] of files) {
    if (!rel.endsWith(".json") || rel === "manifest.json") continue;
    out.push(...JSON.parse(text).chunks);
  }
  return out;
};

const chunks = allChunks();
const byKind = (kind) => chunks.filter((chunk) => chunk.source.kind === kind);
const find = (needle) => chunks.find((chunk) => chunk.text.toLowerCase().includes(needle.toLowerCase()));

test("вопрос с ответом находится по ключевому слову", () => {
  const chunk = find("Норма гемоглобина у женщин");
  assert.ok(chunk, "вопрос «Норма гемоглобина у женщин» не попал в индекс");
  assert.match(chunk.text, /120–140 г\/л/, "рядом с вопросом нет верного ответа");
  assert.equal(chunk.source.kind, "portal-question");
  assert.equal(chunk.subject, "physiology");
  assert.equal(chunk.section, "krov-endokrin");
  // У физиологии вкладка «Портал» не рисует LegacyMCTests (`mcSubjectIds` нет),
  // поэтому ссылка — на страницу портала предмета, без фиктивного `&mc=`.
  assert.equal(chunk.source.url, "/subjects/physiology?tab=portal");
});

test("тест со пояснением (sdf) индексируется вместе с разбором", () => {
  const chunk = find("Для фосфора возможны степени окисления");
  assert.ok(chunk, "вопрос sdf не попал в индекс");
  assert.match(chunk.text, /Ответ:/);
  assert.match(chunk.text, /Пояснение:/, "пояснение потеряно — это главная ценность банка");
  assert.ok(chunk.source.url.startsWith("/subjects/inorganic_chemistry?tab=portal"));
});

test("каждый вопрос MC-банка лежит чанком с ответом", () => {
  const questions = byKind("portal-question").filter((chunk) => /\/mc-[^/]+\.json$/.test(chunk.source.file));
  assert.ok(questions.length > 1000, `ожидалось больше 1000 вопросов, получено ${questions.length}`);
  // Продолжение длинного вопроса (`#2`) начинается с «Пояснение:/Ответ.» —
  // требование «вопрос + ответ» относится к первому чанку вопроса.
  const heads = questions.filter((chunk) => !/#\d+$/.test(chunk.id));
  for (const chunk of heads) {
    assert.match(chunk.text, /^Вопрос: /, chunk.id);
    assert.match(chunk.text, /\nОтвет: /, `${chunk.id}: у вопроса нет ответа`);
  }
  assert.ok(heads.length > 900, `вопросов с ответом слишком мало: ${heads.length}`);
});

test("шпаргалка проиндексирована текстом, без тегов", () => {
  const cheat = byKind("portal-cheat");
  assert.ok(cheat.length >= 3, `шпаргалка не проиндексирована: ${cheat.length} чанков`);
  for (const chunk of cheat) {
    assert.doesNotMatch(chunk.text, /<[a-z/][^>]*>/i, `${chunk.id}: в тексте осталась HTML-разметка`);
    assert.doesNotMatch(chunk.text, /cheat-sheet/, `${chunk.id}: остался CSS-класс`);
  }
  assert.ok(cheat.some((chunk) => chunk.text.includes("Эквивалент")), "текст шпаргалки не найден");
});

test("архивные HTML-конспекты дают чанки, а не пропускаются", () => {
  const lectures = byKind("portal-lecture");
  assert.ok(lectures.length > 500, `конспектов слишком мало: ${lectures.length}`);
  for (const chunk of lectures.slice(0, 200)) {
    assert.doesNotMatch(chunk.text, /<[a-z/][^>]*>/i, `${chunk.id}: в тексте осталась разметка`);
    assert.ok(chunk.text.length >= 100, `${chunk.id}: пустой конспект`);
  }
});

test("билеты кафедры индексируются со ссылкой на экзамен", () => {
  const tickets = byKind("portal-ticket");
  assert.ok(tickets.length > 1000, `билетов слишком мало: ${tickets.length}`);
  const biology = tickets.find((chunk) => chunk.text.includes("Уровни организации живого"));
  assert.ok(biology, "вопрос билетного банка биологии не найден");
  assert.ok(biology.source.url.includes("tab=attestations&kind=exam"), biology.source.url);
  assert.ok(chunks.some((chunk) => chunk.id.startsWith("tkt:") && chunk.subject === "biology"));
});

test("каждый JSON портала либо проиндексирован, либо назван в отчёте", () => {
  const dir = path.join(REPO, PORTALS_DIR);
  let counted = 0;
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name !== "figures") walk(path.join(abs, entry.name));
        continue;
      }
      if (!entry.name.endsWith(".json")) continue;
      const rel = `${PORTALS_DIR}/${path.relative(dir, path.join(abs, entry.name)).replace(/\\/g, "/")}`;
      if (rel.endsWith("mc-index.json") || rel.endsWith("ticket-banks/index.json")) continue;
      counted += 1;
    }
  };
  if (existsSync(dir)) walk(dir);
  assert.equal(manifest.stats.portalFiles, counted, "число файлов портала в манифесте не сходится с диском");

  const indexed = new Set(sources.filter((source) => String(source.kind).startsWith("portal-")).map((source) => source.file));
  for (const source of sources) {
    if (source.file.startsWith(`${PORTALS_DIR}/`)) indexed.add(source.file);
  }
  assert.equal(indexed.size, counted, "не все файлы портала дали источники");
  assert.equal(manifest.stats.portalQuestions > 0 && manifest.stats.portalTickets > 0, true);
});
