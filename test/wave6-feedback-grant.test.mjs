/**
 * P-132 (волна 6): код перестал писать разбор экзамена в `feedback`, но колонка
 * оставалась в грантах `authenticated`, а старые строки хранили `parts`/`guide_key`.
 * Миграция должна: сохранить копию, вычистить разбор из экзаменационных строк и
 * выдать клиенту только разрешённые колонки без `feedback`.
 *
 * SQL в прод не применяется этим тестом — он держит содержимое файла, чтобы
 * правка не потерялась и не «похудела» до одного `revoke`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../database/migrations/20261205_diagnosticum_feedback_grant.sql", import.meta.url),
  "utf8",
);

function grantColumns(text) {
  const match = text.match(/grant select \(([\s\S]*?)\)\s+on public\.diagnosticum_attempts\s+to authenticated;/i);
  assert.ok(match, "нет grant select (...) для authenticated");
  return match[1]
    .split(",")
    .map((column) => column.trim())
    .filter(Boolean);
}

test("feedback не входит в колонки SELECT для authenticated", () => {
  const columns = grantColumns(sql);
  assert.ok(columns.length >= 10, `подозрительно короткий список: ${columns.join(",")}`);
  assert.ok(!columns.includes("feedback"), "feedback снова выдан клиенту");
  assert.ok(columns.includes("score"), "score нужен истории и статистике");
  assert.ok(columns.includes("session_id"), "session_id нужен восстановлению серии");
});

test("табличный SELECT отозван у обеих клиентских ролей", () => {
  assert.match(sql, /revoke select on public\.diagnosticum_attempts from authenticated;/i);
  assert.match(sql, /revoke select on public\.diagnosticum_attempts from anon;/i);
  // В откате (комментарий) табличный грант упомянут — смотрим только исполняемый SQL.
  const statements = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
  assert.doesNotMatch(statements, /grant select on public\.diagnosticum_attempts/i);
});

test("старые строки сохраняются перед чисткой и чистятся только у экзамена", () => {
  assert.match(sql, /create table if not exists public\.diagnosticum_feedback_backup_20261205/i);
  assert.match(sql, /where mode = 'exam'/i);
  assert.match(sql, /feedback - 'parts' - 'guide_key' - 'text'/i);
  assert.match(sql, /-- Откат/i);
});

test("запись попытки не сужается", () => {
  assert.match(sql, /grant insert on public\.diagnosticum_attempts to authenticated;/i);
});
