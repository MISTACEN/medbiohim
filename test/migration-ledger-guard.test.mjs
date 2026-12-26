import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const ROOT = new URL("..", import.meta.url);

test("DATA-001: ledger-guard offline проходит и manifest на месте", () => {
  const out = execFileSync(process.execPath, ["scripts/migration-ledger-guard.mjs"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const report = JSON.parse(out);
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  assert.ok(report.counts.versions >= 300, `versions=${report.counts.versions}`);
  assert.equal(report.counts.known_pending, 2);
  assert.ok(fs.existsSync(new URL("database/migrations/ledger-manifest.json", ROOT)));
});

test("DATA-001: manifest покрывает версии и хранит sha256", () => {
  const manifest = JSON.parse(fs.readFileSync(new URL("database/migrations/ledger-manifest.json", ROOT), "utf8"));
  assert.equal(manifest.schema, 1);
  const versions = Object.keys(manifest.versions);
  assert.ok(versions.length >= 300);
  for (const version of ["20261209130000", "20261226130100", "20261207180000"]) {
    assert.ok(manifest.versions[version], `нет версии ${version}`);
    const hashes = manifest.versions[version].map((f) => f.sha256);
    assert.ok(hashes.every((h) => /^[0-9a-f]{64}$/.test(h)));
  }
});
