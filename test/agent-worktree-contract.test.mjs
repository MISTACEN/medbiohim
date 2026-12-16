/**
 * У-644. Контракт помощника отдельных worktree для параллельных агентов.
 *
 * Проверяет, что правило про отдельные рабочие копии остаётся в AGENTS.md,
 * что есть 문서 и скрипт-помощник `tools/ops/agent-worktree.mjs`, что каталог
 * `.agents/worktrees` закрыт от git и что скрипт отвергает плохое имя агента.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

import { ROOT } from "./lib/inventory.mjs";

const DOC = path.join(ROOT, "docs", "AGENT-WORKTREES.md");
const SCRIPT = path.join(ROOT, "tools", "ops", "agent-worktree.mjs");
const AGENTS = path.join(ROOT, "AGENTS.md");
const IGNORE = path.join(ROOT, ".agents", "worktrees", ".gitignore");

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
}

test("У-644: AGENTS.md требует отдельные рабочие копии для параллельных агентов", async () => {
  const text = await readFile(AGENTS, "utf8");
  assert.match(text, /Верхнеуровневые агенты работают в отдельных рабочих копиях\/worktree/);
});

test("У-644: документ описывает .agents/worktrees/<имя> и ветку agent/<имя>", async () => {
  const text = await readFile(DOC, "utf8");
  assert.match(text, /\.agents\/worktrees\/<имя-агента>/);
  assert.match(text, /agent\/<имя-агента>/);
  assert.match(text, /agent-worktree\.mjs create/);
  assert.match(text, /agent-worktree\.mjs remove/);
});

test("У-644: каталог .agents/worktrees закрыт от git", async () => {
  const text = await readFile(IGNORE, "utf8");
  assert.match(text, /^\*/m, ".agents/worktrees/.gitignore должен содержать *");
});

test("У-644: помощник печатает справку со всеми командами", () => {
  const result = run(["--help"]);
  assert.equal(result.status, 0, result.stderr);
  for (const command of ["list", "create", "status", "path", "remove"]) {
    assert.match(result.stdout, new RegExp(`agent-worktree\\.mjs ${command}`));
  }
});

test("У-644: помощник отказывает в плохом имени агента и не создаёт worktree", () => {
  const before = run(["list"]);
  const result = run(["create", "Bad Name!"]);
  assert.notEqual(result.status, 0, "плохое имя должно отвергаться");
  assert.match(result.stderr, /не подходит/);
  const after = run(["list"]);
  assert.equal(after.stdout, before.stdout, "список worktree не должен измениться");
});

test("У-644: список worktree печатает основную копию и счётчик агентов", () => {
  const result = run(["list"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Основная копия:/);
  assert.match(result.stdout, /Worktree агентов: \d+/);
  assert.ok(existsSync(SCRIPT) && existsSync(DOC));
});
