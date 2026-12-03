// Гейт против старения стандарта страницы предмета: если появился новый
// раздел страницы (GroupId), он обязан быть описан в эталоне, иначе агент,
// доводящий предмет «по документу», пропустит вкладку.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

test("эталон страницы предмета описывает все разделы", async () => {
  const tabs = read("../src/components/subjects/tabs-config.ts");
  const doc = read("../docs/SUBJECT-READINESS.md");
  // Берём именно тип GroupId: GROUP_OF содержит и точные режимы (trainers,
  // labs, chem), которые живут внутри разделов и отдельной строки не требуют.
  const union = /export type GroupId =([^;]+);/.exec(tabs)?.[1] ?? "";
  const unique = [...union.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.ok(unique.length >= 8, "в tabs-config должны быть все разделы страницы");
  for (const group of unique) {
    assert.ok(doc.includes(`| ${group}`) || doc.includes(group), `раздел «${group}» не описан в эталоне`);
  }
});

test("эталон задаёт порядок трёх предметов-образцов", async () => {
  const doc = read("../docs/SUBJECT-READINESS.md");
  const order = ["физиология", "гистология", "химия"].map((name) => doc.toLowerCase().indexOf(name));
  assert.ok(order.every((index) => index > 0), "все три предмета должны быть названы");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "порядок: физиология → гистология → химия");
});
