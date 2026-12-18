import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(ROOT, "tools", "chem", "seed_attestations.mjs");

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
}

const PHYSIOLOGY_KEYS = ["kr-1", "kr-2", "kr-3", "kr-4", "zachet"].map((slug) => `attestation:physiology:${slug}`);
const CHEMISTRY_KEYS = ["kr-1", "kr-2", "kr-3", "kr-4", "zachet"].map((slug) => `attestation:organic_chemistry:${slug}`);

test("seed attestations: physiology --dry validates 5 payloads and plans physiology keys", () => {
  const result = run(["--dry", "--subject=physiology"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /payload-файлов: 5 · предмет: physiology/);
  for (const key of PHYSIOLOGY_KEYS) assert.ok(result.stdout.includes(key), `missing key ${key}`);
  assert.doesNotMatch(result.stdout, /записано:/);
  assert.match(result.stdout, /в базу ничего не записано/);
});

test("seed attestations: --subject physiology (space form) behaves the same", () => {
  const result = run(["--dry", "--subject", "physiology"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /предмет: physiology/);
  assert.ok(result.stdout.includes("attestation:physiology:zachet"));
});

test("seed attestations: default --dry keeps organic_chemistry regression", () => {
  const result = run(["--dry"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /payload-файлов: 5 · предмет: organic_chemistry/);
  for (const key of CHEMISTRY_KEYS) assert.ok(result.stdout.includes(key), `missing key ${key}`);
  assert.match(result.stdout, /в базу ничего не записано/);
});

test("seed attestations: unknown subject fails without touching the database", () => {
  const result = run(["--dry", "--subject=nosuch"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Неизвестный предмет/);
});
