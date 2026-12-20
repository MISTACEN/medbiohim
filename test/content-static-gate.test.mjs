/**
 * pack-187 / TEST-GATE: node:test-тест для гейта `scripts/content-static-gate.mjs`
 * (MIGRATE-15, pack-114/180).
 *
 * Гейт статически ищет литералы `/content/…` в `src`, `workers/api/src` и
 * `next.config.ts` и падает с exit 1, если находка не покрыта ALLOWLIST.
 * Тест гоняет настоящий CLI через `node:child_process` (логика скрипта не
 * меняется) и фиксирует контракт:
 *   - `--self-test` → exit 0 и строка «self-test OK» (не зависит от cwd);
 *   - обычный запуск на репозитории → exit 0, все находки в allowlist;
 *   - `--verbose` печатает сводку «всего N, в allowlist N, вне allowlist 0»;
 *   - `--dry` — совместимость с CI: вывод и exit-код те же, что без него;
 *   - блокирующая находка во временной фикстуре → exit 1 и «вне allowlist 1»
 *     (и с `--dry` тоже — флаг не маскирует провал);
 *   - ключевые правила allowlist реально покрывают свои строки в репозитории.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const SCRIPT = path.join(ROOT, "scripts", "content-static-gate.mjs");
/** Строка сводки гейта (stderr). */
const SUMMARY_RE = /# content-static-gate: всего (\d+), в allowlist (\d+), вне allowlist (\d+)/;

function run(args, opts = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: opts.cwd ?? ROOT,
    encoding: "utf8",
  });
}

/** Временный каталог-скоуп с одним файлом; возвращает путь и убирает за собой. */
function fixtureDir(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "content-static-gate-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, body] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body, "utf8");
  }
  return dir;
}

function parseSummary(stderr) {
  const m = SUMMARY_RE.exec(stderr);
  assert.ok(m, `нет строки сводки гейта в stderr: ${JSON.stringify(stderr)}`);
  return { total: Number(m[1]), allowed: Number(m[2]), blocking: Number(m[3]) };
}

test("content-static-gate: --self-test → exit 0 и строка «self-test OK»", () => {
  const result = run(["--self-test"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^self-test OK: /m, "нет строки «self-test OK»");
  assert.equal(result.stderr, "", "self-test не должен ничего писать в stderr");
});

test("content-static-gate: --self-test не зависит от cwd (корень берётся из пути скрипта)", (t) => {
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "content-static-gate-cwd-"));
  t.after(() => fs.rmSync(elsewhere, { recursive: true, force: true }));
  const result = run(["--self-test"], { cwd: elsewhere });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^self-test OK: /m);
});

test("content-static-gate: запуск на репозитории → exit 0, все находки в allowlist", () => {
  const result = run([]);
  assert.equal(result.status, 0, `гейт нашёл находки вне allowlist:\n${result.stdout}\n${result.stderr}`);
  const lines = result.stdout.split(/\r?\n/).filter((l) => l.trim() !== "");
  assert.ok(lines.length >= 1, "ожидалась хотя бы одна находка-в-allowlist (иначе гейт слеп)");
  for (const line of lines) {
    assert.match(line, /^allowed: \S+:\d+ — .+/, `находка вне allowlist в выводе: ${line}`);
  }
});

test("content-static-gate: --verbose печатает сводку «в allowlist N, вне allowlist 0»", () => {
  const result = run(["--verbose"]);
  assert.equal(result.status, 0, result.stderr);
  const summary = parseSummary(result.stderr);
  assert.ok(summary.total >= 1, "всего находок должно быть >= 1");
  assert.equal(summary.blocking, 0, "вне allowlist должно быть 0");
  assert.equal(summary.allowed, summary.total, "всего = в allowlist при нуле блокирующих");
  const allowedLines = result.stdout.split(/\r?\n/).filter((l) => l.startsWith("allowed: "));
  assert.equal(allowedLines.length, summary.total, "число строк allowed: совпадает со сводкой");
});

test("content-static-gate: --dry выдаёт тот же вывод и exit-код, что и обычный запуск", () => {
  const plain = run(["--verbose"]);
  const dry = run(["--dry", "--verbose"]);
  assert.equal(dry.status, plain.status);
  assert.equal(dry.stdout, plain.stdout);
  assert.equal(dry.stderr, plain.stderr);
  const summary = parseSummary(dry.stderr);
  assert.equal(summary.blocking, 0);
});

test("content-static-gate: allowlist покрывает ключевые правила (контрактные тесты, комментарии, маршруты Hono)", () => {
  const result = run([]);
  assert.equal(result.status, 0, result.stderr);
  const out = result.stdout;
  const expectations = [
    [/^allowed: src\/lib\/__tests__\/media-url\.test\.ts:\d+ — контрактные тесты media-url/m, "контрактные тесты media-url"],
    [/^allowed: src\/lib\/__tests__\/explanation-media\.test\.ts:\d+ — контрактные тесты explanation-media/m, "контрактные тесты explanation-media"],
    [/^allowed: src\/lib\/__tests__\/portal-mc-content\.test\.ts:\d+ — контрактные тесты portal-mc-content/m, "контрактные тесты portal-mc-content"],
    [/^allowed: src\/lib\/explanation-media\.ts:\d+ — JSDoc-пример/m, "JSDoc-комментарий explanation-media.ts (lineIncludes)"],
    [/^allowed: src\/lib\/media-url\.ts:\d+ — комментарий о прежнем формате путей/m, "комментарий media-url.ts (lineIncludes)"],
    [/^allowed: workers\/api\/src\/routes\/.+:\d+ — URL HTTP-маршрутов Hono/m, "glob workers/api/src/routes/**"],
  ];
  for (const [re, label] of expectations) {
    assert.match(out, re, `в выводе гейта нет разрешённой находки для правила: ${label}`);
  }
});

test("content-static-gate: блокирующий литерал /content/ → exit 1, находка без «allowed:», «вне allowlist 1»", (t) => {
  const dir = fixtureDir(t, {
    "lib/real.ts": 'export const u = "/content/real.json";\n',
  });
  const result = run(["--verbose", dir]);
  assert.equal(result.status, 1, `ожидался exit 1:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /lib\/real\.ts:1\s*$/m, "блокирующая находка не напечатана как file:line");
  assert.doesNotMatch(result.stdout, /^allowed: .*real\.ts/m, "блокирующая находка не должна попасть в allowed:");
  const summary = parseSummary(result.stderr);
  assert.equal(summary.total, 1);
  assert.equal(summary.allowed, 0);
  assert.equal(summary.blocking, 1);
});

test("content-static-gate: --dry не маскирует блокирующую находку (exit 1)", (t) => {
  const dir = fixtureDir(t, {
    "lib/real.ts": "const u = '/content/other.json';\n",
  });
  const result = run(["--dry", "--verbose", dir]);
  assert.equal(result.status, 1, `--dry обязан вернуть exit 1:\n${result.stdout}\n${result.stderr}`);
  assert.equal(parseSummary(result.stderr).blocking, 1);
  assert.doesNotMatch(result.stdout, /^allowed:/m);
});

test("content-static-gate: строки-комментарии и нелитералы не считаются находками", (t) => {
  const dir = fixtureDir(t, {
    "lib/safe.ts": [
      "// см. docs: путь /content/foo.json описан в тексте",
      "const p = base + \"/content\" + name;",
      "const r = \"/static/content/x.json\";",
      "",
    ].join("\n"),
  });
  const result = run(["--verbose", dir]);
  assert.equal(result.status, 0, `ложное срабатывание:\n${result.stdout}\n${result.stderr}`);
  assert.equal(result.stdout.trim(), "", "не должно быть находок");
  assert.equal(parseSummary(result.stderr).total, 0);
});

test("content-static-gate: несуществующий scope не падает (exit 0, находок 0)", () => {
  const result = run(["--verbose", "no-such-scope-dir-xyz"]);
  assert.equal(result.status, 0, result.stderr);
  const summary = parseSummary(result.stderr);
  assert.equal(summary.total, 0);
  assert.equal(summary.blocking, 0);
});
