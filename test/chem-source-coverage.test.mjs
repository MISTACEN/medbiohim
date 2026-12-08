// Химия: у каждого банка должен быть источник, а схема — совпадать с сайтом.
//
// Зачем гейт: 57 вопросов в четырёх банках `part2` оказались взяты не из сборника
// (аудит 08.12), и заметил это только ручной разбор. Тест ловит класс проблемы:
// банк без `source`, расхождение `count`, повтор id и «самопроверку» с ответом.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateBank } from "../tools/chem/promote_bank.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORTALS = path.join(REPO, "public", "content", "portals");

function chemBanks() {
  return fs
    .readdirSync(PORTALS)
    .filter((name) => name.startsWith("mc-chem") && name.endsWith(".json") && name !== "mc-index.json")
    .map((name) => ({ name, bank: JSON.parse(fs.readFileSync(path.join(PORTALS, name), "utf8")) }));
}

test("каждый банк химии объявляет источник", () => {
  const missing = chemBanks()
    .filter(({ bank }) => !String(bank.source ?? "").trim())
    .map(({ name }) => name);
  assert.deepEqual(missing, [], `без source: ${missing.join(", ")}`);
});

test("схема банков химии проходит проверку публикатора", () => {
  for (const { name, bank } of chemBanks()) {
    const errors = validateBank(bank).filter(
      // `count` и схему вопросов уже проверяет portal-content.test.mjs; здесь — источник и id.
      (error) => !error.startsWith("count")
    );
    assert.deepEqual(errors, [], `${name}: ${errors.join("; ")}`);
  }
});

test("идентификаторы банков латинские: кириллица ломает ключи хранилища", () => {
  for (const { name, bank } of chemBanks()) {
    assert.match(String(bank.id), /^[a-z0-9][a-z0-9-]{2,60}$/, `${name}: id «${bank.id}»`);
  }
});

test("записи индекса ссылаются на существующие файлы банков", () => {
  const index = JSON.parse(fs.readFileSync(path.join(PORTALS, "mc-index.json"), "utf8"));
  // Архивные банки кафедры в индексе не живут (их вывели из каталога), но открываются
  // по прямой ссылке через LegacyMCTests — это проверяет компонентный тест.
  const missing = [...(index.tests ?? []), ...(index.archivedTests ?? [])]
    .filter((entry) => !fs.existsSync(path.join(PORTALS, `mc-${entry.id}.json`)))
    .map((entry) => entry.id);
  assert.deepEqual(missing, [], `в индексе есть записи без файла: ${missing.join(", ")}`);
});

test("публикатор отвергает банк без источника и с повтором id", () => {
  const base = {
    id: "chem-test-bank",
    title: "Тестовый банк",
    subject: "Химия",
    subjectId: "chemistry",
    topic: "Тест",
    count: 2,
    source: "источник",
    questions: [
      { id: "T-1", text: "Достаточно длинный текст вопроса", kind: "choice", options: ["а", "б"], correct: 0 },
      { id: "T-2", text: "Второй достаточно длинный вопрос", kind: "choice", options: ["а", "б"], correct: 1 },
    ],
  };
  assert.deepEqual(validateBank(base), []);

  const noSource = { ...base, source: "" };
  assert.ok(validateBank(noSource).some((error) => error.includes("source")), "банк без источника пропущен");

  const duplicate = { ...base, questions: [base.questions[0], base.questions[0]] };
  assert.ok(validateBank(duplicate).some((error) => error.includes("повтор id")), "повтор id пропущен");

  const cyrillic = { ...base, id: "банк-тест" };
  assert.ok(validateBank(cyrillic).some((error) => error.includes("латиница")), "кириллица в id пропущена");

  const selfCheckWithAnswer = {
    ...base,
    questions: [{ id: "T-1", text: "Вопрос для самопроверки без эталона", selfCheck: true, answer: "ответ" }],
  };
  assert.ok(
    validateBank(selfCheckWithAnswer).some((error) => error.includes("selfCheck с ответом")),
    "самопроверка с эталоном пропущена"
  );
});
