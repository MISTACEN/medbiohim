/**
 * Волна 6, целостность диагностикума. Код отдаёт восемь режимов, включая
 * `labels` («Подписи (выбор)» виден в интерфейсе), а check-ограничения
 * `diagnosticum_attempts`/`diagnosticum_sessions` перечисляют режимы вручную.
 * Пропущенный режим = 23514 при вставке и 503 вместо задания. Тест держит
 * список режимов в коде подмножеством списка в миграции.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const model = await readFile(
  new URL("../workers/api/src/routes/diagnosticum/model.ts", import.meta.url),
  "utf8",
);
const migration = await readFile(
  new URL("../database/migrations/20261205_diagnosticum_labels_mode.sql", import.meta.url),
  "utf8",
);

function codeModes() {
  const block = model.match(/DIAGNOSTICUM_MODES[^=]*=\s*\[([\s\S]*?)\];/);
  assert.ok(block, "не найден список DIAGNOSTICUM_MODES");
  return [...block[1].matchAll(/"([a-z]+)"/g)].map((match) => match[1]);
}

function attemptsConstraintModes() {
  const block = migration.match(
    /add constraint diagnosticum_attempts_mode_check\s+check \(mode = any \(array\[([\s\S]*?)\]\)\);/,
  );
  assert.ok(block, "в миграции нет нового ограничения diagnosticum_attempts_mode_check");
  return [...block[1].matchAll(/'([a-z]+)'::text/g)].map((match) => match[1]);
}

function sessionsConstraintModes() {
  const block = migration.match(
    /add constraint diagnosticum_sessions_mode_check\s+check \(mode in \(([\s\S]*?)\)\)/,
  );
  assert.ok(block, "в миграции нет нового ограничения diagnosticum_sessions_mode_check");
  return [...block[1].matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
}

test("все режимы кода разрешены ограничением попыток", () => {
  const allowed = new Set(attemptsConstraintModes());
  const missing = codeModes().filter((mode) => !allowed.has(mode));
  assert.deepEqual(missing, [], `режимы без ограничения: ${missing.join(", ")}`);
  assert.ok(allowed.has("labels"), "labels снова выпал из ограничения");
});

test("все режимы кода разрешены ограничением серий", () => {
  const allowed = new Set(sessionsConstraintModes());
  const missing = codeModes().filter((mode) => !allowed.has(mode));
  assert.deepEqual(missing, [], `режимы без ограничения серий: ${missing.join(", ")}`);
});

test("миграция идемпотентна и не удаляет данные", () => {
  assert.match(migration, /drop constraint if exists diagnosticum_attempts_mode_check/i);
  assert.match(migration, /to_regclass\('public\.diagnosticum_sessions'\) is null/i);
  assert.doesNotMatch(migration, /\b(delete|truncate|drop table)\b/i);
});
