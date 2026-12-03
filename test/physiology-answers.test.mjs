// Гейт содержания коллоквиумов физиологии: ответ должен быть разбором, а не
// простынёй, и задачи раздела не должны исчезать при пересборке.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const FILES = [
  "physiology-colloquium.json",
  "physiology-colloquium-cns.json",
  "physiology-colloquium-krov-endokrin.json",
  "physiology-colloquium-dyhanie.json",
  "physiology-colloquium-pishchevarenie.json",
  "physiology-colloquium-serdce.json",
  "physiology-colloquium-sensornye.json",
];

const load = (file) =>
  JSON.parse(fs.readFileSync(new URL(`../src/data/${file}`, import.meta.url), "utf8"));

test("эталоны коллоквиумов структурированы и подробны", () => {
  for (const file of FILES) {
    const data = load(file);
    for (const question of data.questions ?? []) {
      const answer = String(question.answer ?? "");
      assert.ok(answer.startsWith("## "), `${file} №${question.id}: ответ без блоков разбора`);
      assert.ok(answer.length >= 900, `${file} №${question.id}: ответ короче 900 знаков`);
      assert.ok(answer.length <= 2400, `${file} №${question.id}: ответ длиннее 2400 знаков`);
      for (const block of ["## Коротко", "## Что это", "## Механизм"]) {
        assert.ok(answer.includes(block), `${file} №${question.id}: нет блока «${block}»`);
      }
    }
  }
});

test("в каждом разделе есть ситуационные задачи с эталоном", () => {
  for (const file of FILES) {
    const data = load(file);
    const tasks = data.tasks ?? [];
    assert.ok(tasks.length > 0, `${file}: пустой tasks[]`);
    for (const task of tasks) {
      assert.ok(String(task.answer ?? "").length > 100, `${file}: задача ${task.id} без эталона`);
      assert.ok((task.keyPoints ?? []).length >= 4, `${file}: задача ${task.id} без тезисов`);
    }
  }
});
